import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { getTool, toolDeclarations } from "../ai/tools/index.js";
import { systemPrompt } from "../ai/prompt.js";
import { clean } from "../ai/format.js";
import { generate } from "./gemini.service.js";
import { listCategories } from "./product.service.js";
import { newPendingAction } from "./conversation.service.js";

const RESULT_CAP = 6000;
const HISTORY_TURNS = 12;

const fnResponse = (name, response) => ({ role: "user", parts: [{ functionResponse: { name, response } }] });
const cap = (obj) => {
  const s = JSON.stringify(obj);
  return s.length <= RESULT_CAP ? obj : { error: "Result too large; ask for fewer items.", truncatedPreview: s.slice(0, 1500) };
};

/** Past messages as plain text (+ compact product refs). Tool output is never replayed, only what the assistant said. */
export function historyContents(messages = []) {
  return messages.slice(-HISTORY_TURNS * 2).map((m) => {
    let text = m.text;
    if (m.role === "assistant" && m.refs?.length) {
      text += `\n[products shown: ${m.refs.map((r) => `${clean(r.title, 60)} (id ${r.id}, Rs ${r.price})`).join("; ")}]`;
    }
    return { role: m.role === "user" ? "user" : "model", parts: [{ text }] };
  });
}

/**
 * Runs one user message through the model with the tool allowlist.
 * Identity (`ctx.userId`) comes from the verified JWT, never from model output.
 * Sensitive tools are only PREPARED here; execution needs a separate user confirmation.
 */
export async function runAgent({ ctx, history, message, userName }) {
  const started = Date.now();
  const deadline = started + env.ai.totalTimeoutMs;
  const categories = await listCategories().catch(() => []);
  const system = systemPrompt({ categories, userName });
  const contents = [...historyContents(history), { role: "user", parts: [{ text: message }] }];

  const out = { text: "", ui: {}, refs: [], pending: null, toolsUsed: [], usage: { promptTokens: 0, outputTokens: 0 }, limited: false };
  const seen = new Map();
  let toolCalls = 0;

  for (let step = 0; step < env.ai.maxSteps; step += 1) {
    const remaining = deadline - Date.now();
    if (remaining < 1500) break;
    const r = await generate({ systemInstruction: system, contents, tools: toolDeclarations(), timeoutMs: Math.min(remaining, env.ai.timeoutMs) });
    out.usage.promptTokens += r.usage?.promptTokens ?? 0;
    out.usage.outputTokens += r.usage?.outputTokens ?? 0;

    if (r.blocked) {
      out.text = "Sorry, I can't help with that request. I can help you find, compare and buy products from our store.";
      return finish(out, started);
    }
    if (!r.functionCalls.length) {
      out.text = r.text || "Sorry, I couldn't come up with an answer. Could you rephrase?";
      if (r.truncated) out.text += " …";
      return finish(out, started);
    }

    contents.push(r.modelContent);
    const responses = [];
    for (const fc of r.functionCalls) {
      toolCalls += 1;
      if (toolCalls > env.ai.maxToolCalls) {
        out.limited = true;
        responses.push({ functionResponse: { name: fc.name, response: { error: "Tool call limit reached. Answer with what you have." } } });
        continue;
      }
      const tool = getTool(fc.name);
      if (!tool) {
        logger.warn({ tool: String(fc.name).slice(0, 40), user: String(ctx.userId) }, "assistant: unknown tool requested");
        responses.push({ functionResponse: { name: String(fc.name).slice(0, 60), response: { error: "Unknown tool. Use only the declared tools." } } });
        continue;
      }
      const parsed = tool.schema.safeParse(fc.args ?? {});
      if (!parsed.success) {
        responses.push({ functionResponse: { name: tool.name, response: { error: "Invalid arguments: " + parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 300) } } });
        continue;
      }
      const key = tool.name + JSON.stringify(parsed.data);
      if (seen.has(key)) {
        responses.push({ functionResponse: { name: tool.name, response: seen.get(key) } });
        continue;
      }
      let response;
      try {
        if (tool.sensitive) {
          const p = await tool.prepare(ctx, parsed.data);
          if (!p.ok) response = { ok: false, error: p.reason };
          else if (out.pending) response = { ok: false, error: "Only one confirmation can be requested per message." };
          else {
            out.pending = newPendingAction({ tool: tool.name, args: p.args, summary: p.summary, details: p.details });
            response = { ok: true, status: "awaiting_customer_confirmation", summary: p.summary, note: "Nothing has been added yet. Tell the customer to press Confirm." };
          }
        } else {
          const res = await Promise.race([
            tool.run(ctx, parsed.data),
            new Promise((_, rej) => { const t = setTimeout(() => rej(new Error("tool timeout")), 20000); t.unref?.(); }),
          ]);
          Object.assign(out.ui, res.ui ?? {});
          if (res.refs?.length) out.refs = res.refs;
          response = cap(res.data);
        }
      } catch (e) {
        logger.error({ err: e?.message, tool: tool.name }, "assistant: tool failed");
        response = { error: "The tool failed. Apologise briefly and suggest trying again." };
      }
      out.toolsUsed.push(tool.name);
      seen.set(key, response);
      responses.push({ functionResponse: { name: tool.name, response } });
    }
    contents.push({ role: "user", parts: responses });
  }

  out.limited = true;
  out.text = "I'm sorry, that took more steps than I can handle in one go. Could you narrow it down or ask in smaller pieces?";
  return finish(out, started);
}

function finish(out, started) {
  out.ms = Date.now() - started;
  return out;
}
