import { FunctionCallingConfigMode, GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { AppError } from "../utils/AppError.js";

/**
 * The ONLY module that talks to Google Gemini. Everything else (agent loop, controllers) goes through here.
 * Responsibilities: key handling, timeouts, bounded retries, input-size limits, error mapping, usage logging.
 * It never executes tools and never sees user identity: it is a thin, safe transport.
 */

const BLOCK_FINISH = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"]);
const SAFE_MESSAGE = "The shopping assistant is temporarily unavailable. You can still browse and search the store.";

/** 503 that is safe to show to customers (the handler keeps its message and code). */
export class AiUnavailableError extends AppError {
  constructor({ code = "AI_UNAVAILABLE", message = SAFE_MESSAGE, cause, retryable = false } = {}) {
    super(503, message, { code });
    this.name = "AiUnavailableError";
    this.expose = true;
    this.retryable = retryable;
    if (cause) this.cause = cause; // logged server-side only, never serialised to clients
  }
}

let client = null;
let enabledOverride = null;

/** Runtime kill switch (also used by tests). Pass null to fall back to the environment. */
export const setAssistantEnabled = (v) => {
  enabledOverride = v;
};
export const isAssistantEnabled = () => (enabledOverride ?? env.ai.enabled) === true;

/** Test seam: inject a fake client shaped like `{ models: { generateContent, list } }`. */
export const setGeminiClient = (fake) => {
  client = fake;
};

function getClient() {
  if (!client) {
    if (!env.ai.apiKey) throw new AiUnavailableError({ code: "AI_NOT_CONFIGURED" });
    client = new GoogleGenAI({ apiKey: env.ai.apiKey });
  }
  return client;
}

// ---------------------------------------------------------------- input limits
const sizeOf = (content) => JSON.stringify(content).length;
const isPlainUserText = (c) =>
  c?.role === "user" && Array.isArray(c.parts) && c.parts.length > 0 && c.parts.every((p) => typeof p.text === "string");

function clipText(content, max) {
  return {
    ...content,
    parts: (content.parts ?? []).map((p) =>
      typeof p.text === "string" && p.text.length > max ? { ...p, text: `${p.text.slice(0, max)}\n[truncated]` } : p
    ),
  };
}

/**
 * Keeps the conversation inside a character budget (cost control).
 * Drops the oldest turns first, always keeps the newest, and never leaves the history starting with
 * a tool response or a model turn (Gemini rejects that). Oversized single text parts are clipped.
 */
export function limitContents(contents, maxChars = env.ai.maxInputChars) {
  const list = (contents ?? []).map((c) => clipText(c, Math.max(500, Math.floor(maxChars / 2))));
  let total = list.reduce((s, c) => s + sizeOf(c), 0);
  while (list.length > 1 && total > maxChars) total -= sizeOf(list.shift());
  while (list.length > 1 && !isPlainUserText(list[0])) list.shift();
  return list;
}

// ---------------------------------------------------------------- error classification
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const backoff = (attempt) => (env.isTest ? 1 : Math.min(2000, 300 * 2 ** attempt) + Math.floor(Math.random() * 150));

function classify(err) {
  const status = Number(err?.status ?? err?.statusCode ?? err?.code) || null;
  const name = err?.name ?? "";
  const timeout = name === "AbortError" || name === "TimeoutError" || /timed?\s?out|aborted/i.test(err?.message ?? "");
  const network = !status && !timeout && /fetch failed|ECONN|ENOTFOUND|EAI_AGAIN|socket|network/i.test(`${err?.message} ${err?.cause?.code ?? ""}`);
  const retryable = timeout || network || status === 429 || (status !== null && status >= 500) || err?.empty === true;
  const config = status === 401 || status === 403 || status === 404; // bad key / model: an operator problem
  return { status, timeout, network, retryable, config };
}

// ---------------------------------------------------------------- response normalisation
function normalise(res) {
  const cand = res?.candidates?.[0];
  const parts = cand?.content?.parts ?? [];
  const finishReason = cand?.finishReason ?? null;
  const functionCalls = parts
    .filter((p) => p.functionCall?.name)
    .map((p) => ({ id: p.functionCall.id ?? null, name: p.functionCall.name, args: p.functionCall.args ?? {} }));
  const text = parts
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();
  const u = res?.usageMetadata ?? {};
  return {
    text,
    functionCalls,
    finishReason,
    blocked: !!res?.promptFeedback?.blockReason || BLOCK_FINISH.has(finishReason),
    truncated: finishReason === "MAX_TOKENS",
    // Raw model turn: must be echoed back unchanged in the next request when tools are in play.
    modelContent: cand?.content ?? null,
    usage: {
      promptTokens: u.promptTokenCount ?? 0,
      outputTokens: u.candidatesTokenCount ?? 0,
      totalTokens: u.totalTokenCount ?? 0,
    },
  };
}

// ---------------------------------------------------------------- public API
/**
 * One model call.
 * @param {object} p
 * @param {string} [p.systemInstruction]
 * @param {Array}  p.contents      Gemini `Content[]` ({role:'user'|'model', parts:[...]})
 * @param {Array}  [p.tools]       Function declarations: [{name, description, parameters}]
 * @param {number} [p.timeoutMs]   Per-attempt timeout override
 * @returns {Promise<{text, functionCalls, finishReason, blocked, truncated, modelContent, usage, ms, attempts}>}
 * @throws {AiUnavailableError} (HTTP 503) for any provider failure. Callers never see provider errors.
 */
export async function generate({ systemInstruction, contents, tools, timeoutMs = env.ai.timeoutMs, maxOutputTokens, temperature } = {}) {
  if (!isAssistantEnabled()) throw new AiUnavailableError({ code: "AI_DISABLED", message: "The shopping assistant is turned off." });
  if (!Array.isArray(contents) || contents.length === 0) throw new TypeError("generate(): contents must be a non-empty array");

  const ai = getClient();
  const limited = limitContents(contents);
  const maxAttempts = 1 + env.ai.maxRetries;
  let last;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const started = Date.now();
    // Explicit, ref'd timer (AbortSignal.timeout() is unref'd and can let a hung call end silently).
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(new Error(`Gemini request timed out after ${timeoutMs} ms`)), timeoutMs);
    try {
      const res = await ai.models.generateContent({
        model: env.ai.model,
        contents: limited,
        config: {
          systemInstruction,
          temperature: temperature ?? env.ai.temperature,
          maxOutputTokens: maxOutputTokens ?? env.ai.maxOutputTokens,
          abortSignal: ac.signal,
          httpOptions: { timeout: timeoutMs, retryOptions: { attempts: 1 } }, // we own retries
          // We run our own validated agent loop, so the SDK must not auto-execute anything.
          automaticFunctionCalling: { disable: true },
          ...(tools?.length
            ? {
                tools: [{ functionDeclarations: tools }],
                toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.AUTO } },
              }
            : {}),
        },
      });
      const out = normalise(res);
      if (!out.text && out.functionCalls.length === 0 && !out.blocked) {
        throw Object.assign(new Error("Gemini returned an empty response"), { empty: true });
      }
      const ms = Date.now() - started;
      logger.info({ ai: { model: env.ai.model, ms, attempt: attempt + 1, finish: out.finishReason, ...out.usage } }, "gemini call");
      return { ...out, ms, attempts: attempt + 1 };
    } catch (err) {
      last = err;
      const c = classify(err);
      logger.warn({ ai: { status: c.status, timeout: c.timeout, retryable: c.retryable, attempt: attempt + 1 } }, "gemini call failed");
      if (c.config) logger.error({ status: c.status, model: env.ai.model }, "Gemini rejected the API key or model name. Check GEMINI_API_KEY / GEMINI_MODEL.");
      if (!c.retryable || attempt === maxAttempts - 1) break;
      await sleep(backoff(attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  throw new AiUnavailableError({ cause: last, retryable: classify(last).retryable });
}

/** Lists model ids that support generateContent for the configured key (used by `npm run ai:check`). */
export async function listModels() {
  const ai = getClient();
  const names = [];
  const pager = await ai.models.list({ config: { pageSize: 100 } });
  for await (const m of pager) {
    if (!m.supportedActions || m.supportedActions.includes("generateContent")) names.push(String(m.name).replace(/^models\//, ""));
  }
  return names;
}

/** Cheapest possible end-to-end check of key + model + network. */
export async function ping() {
  const r = await generate({
    contents: [{ role: "user", parts: [{ text: "Reply with exactly one word: ready" }] }],
    maxOutputTokens: 32,
  });
  return { text: r.text, model: env.ai.model, ms: r.ms, usage: r.usage };
}
