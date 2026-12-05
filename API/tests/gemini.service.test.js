import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { app, auth, login, makeUser, request, resetDb, startDb, stopDb } from "./helpers/harness.js";
import { errorHandler } from "../src/middleware/errorHandler.js";
import { AppError } from "../src/utils/AppError.js";
import {
  AiUnavailableError, generate, isAssistantEnabled, limitContents, setAssistantEnabled, setGeminiClient,
} from "../src/services/gemini.service.js";

const KEY = process.env.GEMINI_API_KEY;
const ask = (text = "hi") => [{ role: "user", parts: [{ text }] }];
const reply = (text, extra = {}) => ({
  candidates: [{ content: { role: "model", parts: [{ text }] }, finishReason: "STOP" }],
  usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, totalTokenCount: 15 },
  ...extra,
});
const httpErr = (status, message = "boom") => Object.assign(new Error(message), { status });

/** Installs a fake Gemini client; returns the recorded requests. */
function fake(handler) {
  const calls = [];
  setGeminiClient({
    models: {
      generateContent: async (req) => {
        calls.push(req);
        return handler(req, calls.length);
      },
    },
  });
  return calls;
}

describe("gemini.service", () => {
  beforeEach(() => setAssistantEnabled(null));

  describe("generate()", () => {
    it("returns text and token usage, and sends safe, bounded settings", async () => {
      const calls = fake(() => reply("Hello shopper"));
      const out = await generate({ systemInstruction: "Be brief", contents: ask() });
      assert.equal(out.text, "Hello shopper");
      assert.deepEqual(out.usage, { promptTokens: 10, outputTokens: 5, totalTokens: 15 });
      assert.equal(out.attempts, 1);
      const cfg = calls[0].config;
      assert.equal(calls[0].model, "gemini-test-model");
      assert.equal(cfg.systemInstruction, "Be brief");
      assert.equal(cfg.automaticFunctionCalling.disable, true, "SDK must never auto-run tools");
      assert.ok(cfg.abortSignal instanceof AbortSignal, "every call has a timeout");
      assert.ok(cfg.maxOutputTokens > 0 && cfg.maxOutputTokens <= 8192);
      assert.equal(cfg.tools, undefined, "no tools unless provided");
    });

    it("declares tools in AUTO mode and normalises function calls (no text required)", async () => {
      const tools = [{ name: "searchProducts", description: "d", parameters: { type: "OBJECT", properties: {} } }];
      const calls = fake(() => ({
        candidates: [{ content: { role: "model", parts: [{ functionCall: { name: "searchProducts", args: { maxPrice: 20000 } } }] }, finishReason: "STOP" }],
      }));
      const out = await generate({ contents: ask(), tools });
      assert.deepEqual(calls[0].config.tools, [{ functionDeclarations: tools }]);
      assert.equal(calls[0].config.toolConfig.functionCallingConfig.mode, "AUTO");
      assert.deepEqual(out.functionCalls, [{ id: null, name: "searchProducts", args: { maxPrice: 20000 } }]);
      assert.equal(out.text, "");
      assert.equal(out.modelContent.parts[0].functionCall.name, "searchProducts", "raw model turn is kept for the next request");
    });

    it("ignores thought parts and joins text parts", async () => {
      fake(() => ({ candidates: [{ content: { parts: [{ text: "secret reasoning", thought: true }, { text: "Hel" }, { text: "lo" }] }, finishReason: "STOP" }] }));
      assert.equal((await generate({ contents: ask() })).text, "Hello");
    });

    it("retries once on 429, 5xx and network errors, then succeeds", async () => {
      for (const err of [httpErr(429), httpErr(503), new TypeError("fetch failed")]) {
        const calls = fake((_r, n) => {
          if (n === 1) throw err;
          return reply("ok");
        });
        const out = await generate({ contents: ask() });
        assert.equal(out.text, "ok");
        assert.equal(calls.length, 2);
        assert.equal(out.attempts, 2);
      }
    });

    it("does NOT retry client/config errors (400, 401, 403, 404) and hides provider details", async () => {
      for (const status of [400, 401, 403, 404]) {
        const calls = fake(() => {
          throw httpErr(status, `provider says key ${KEY} is invalid`);
        });
        await assert.rejects(generate({ contents: ask() }), (e) => {
          assert.ok(e instanceof AiUnavailableError);
          assert.equal(e.status, 503);
          assert.equal(e.code, "AI_UNAVAILABLE");
          assert.equal(e.message.includes(KEY), false, "API key never appears in the user-facing message");
          return true;
        });
        assert.equal(calls.length, 1, `status ${status} must not be retried`);
      }
    });

    it("gives up after the retry budget on persistent 5xx", async () => {
      const calls = fake(() => {
        throw httpErr(500);
      });
      await assert.rejects(generate({ contents: ask() }), (e) => e.code === "AI_UNAVAILABLE" && e.retryable === true);
      assert.equal(calls.length, 2, "1 try + GEMINI_MAX_RETRIES (1)");
    });

    it("times out a hung provider call and retries within budget", async () => {
      const calls = fake(
        (req) =>
          new Promise((_resolve, reject) => {
            req.config.abortSignal.addEventListener("abort", () => reject(req.config.abortSignal.reason));
          })
      );
      const started = Date.now();
      await assert.rejects(generate({ contents: ask(), timeoutMs: 30 }), (e) => e.code === "AI_UNAVAILABLE" && e.retryable === true);
      assert.equal(calls.length, 2);
      assert.ok(Date.now() - started < 2000, "does not hang");
    });

    it("returns blocked=true (no throw, no retry) when the prompt or reply is safety-blocked", async () => {
      let calls = fake(() => ({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] }));
      let out = await generate({ contents: ask() });
      assert.equal(out.blocked, true);
      assert.equal(out.text, "");
      assert.equal(calls.length, 1);

      calls = fake(() => ({ candidates: [{ content: { parts: [] }, finishReason: "SAFETY" }] }));
      out = await generate({ contents: ask() });
      assert.equal(out.blocked, true);
      assert.equal(calls.length, 1);
    });

    it("flags truncated replies (MAX_TOKENS)", async () => {
      fake(() => ({ candidates: [{ content: { parts: [{ text: "partial" }] }, finishReason: "MAX_TOKENS" }] }));
      const out = await generate({ contents: ask() });
      assert.equal(out.truncated, true);
      assert.equal(out.text, "partial");
    });

    it("treats an empty reply as a failure (retried, then 503)", async () => {
      const calls = fake(() => ({ candidates: [{ content: { parts: [] }, finishReason: "STOP" }] }));
      await assert.rejects(generate({ contents: ask() }), (e) => e.code === "AI_UNAVAILABLE");
      assert.equal(calls.length, 2);
    });

    it("is off when disabled: 503 AI_DISABLED and the provider is never called", async () => {
      const calls = fake(() => reply("should not happen"));
      setAssistantEnabled(false);
      assert.equal(isAssistantEnabled(), false);
      await assert.rejects(generate({ contents: ask() }), (e) => e.status === 503 && e.code === "AI_DISABLED");
      assert.equal(calls.length, 0);
    });

    it("validates its own inputs", async () => {
      fake(() => reply("x"));
      await assert.rejects(generate({ contents: [] }), TypeError);
      await assert.rejects(generate({}), TypeError);
    });

    it("trims long history before sending (cost control)", async () => {
      const calls = fake(() => reply("ok"));
      const history = [];
      for (let i = 0; i < 30; i++) {
        history.push({ role: "user", parts: [{ text: `question ${i} ${"x".repeat(300)}` }] });
        history.push({ role: "model", parts: [{ text: `answer ${i} ${"y".repeat(300)}` }] });
      }
      history.push({ role: "user", parts: [{ text: "latest question" }] });
      await generate({ contents: history });
      const sent = calls[0].contents;
      assert.ok(sent.length < history.length, "older turns dropped");
      assert.equal(sent.at(-1).parts[0].text, "latest question", "newest message always kept");
      assert.ok(JSON.stringify(sent).length <= 3000 + 200);
      assert.equal(sent[0].role, "user");
    });
  });

  describe("limitContents()", () => {
    it("never starts with a tool response or a model turn", () => {
      const c = [
        { role: "user", parts: [{ text: "a".repeat(200) }] },
        { role: "model", parts: [{ functionCall: { name: "searchProducts", args: {} } }] },
        { role: "user", parts: [{ functionResponse: { name: "searchProducts", response: { items: ["x".repeat(100)] } } }] },
        { role: "model", parts: [{ text: "b".repeat(100) }] },
        { role: "user", parts: [{ text: "c".repeat(50) }] },
      ];
      const out = limitContents(c, 400);
      assert.equal(out.length, 1);
      assert.equal(out[0].parts[0].text, "c".repeat(50));
    });

    it("keeps everything when under budget and clips an oversized single message", () => {
      const small = ask("hello");
      assert.deepEqual(limitContents(small, 3000), small);
      const out = limitContents(ask("z".repeat(5000)), 3000);
      assert.ok(out[0].parts[0].text.length < 1600);
      assert.match(out[0].parts[0].text, /\[truncated\]$/);
    });
  });

  describe("error exposure", () => {
    const run = (err) => {
      const res = { code: 0, body: null, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
      errorHandler(err, { id: "req-1", path: "/x" }, res, () => {});
      return res;
    };
    it("AI errors keep a safe message and code; ordinary 5xx errors stay opaque", () => {
      const ai = run(new AiUnavailableError({ cause: new Error(`secret ${KEY}`) }));
      assert.equal(ai.code, 503);
      assert.equal(ai.body.code, "AI_UNAVAILABLE");
      assert.match(ai.body.message, /temporarily unavailable/);
      assert.equal(JSON.stringify(ai.body).includes(KEY), false, "cause is never serialised");

      const plain = run(new AppError(500, "db exploded", { code: "X" }));
      assert.equal(plain.body.code, undefined);
    });
  });

  describe("GET /api/assistant/status", () => {
    before(startDb);
    after(stopDb);
    beforeEach(resetDb);

    it("requires login", async () => {
      assert.equal((await request(app).get("/api/assistant/status")).status, 401);
    });
    it("reports whether the feature is on, without leaking model or key", async () => {
      await makeUser();
      const { token } = await login();
      let res = await request(app).get("/api/assistant/status").set(auth(token));
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { success: true, enabled: true });
      setAssistantEnabled(false);
      res = await request(app).get("/api/assistant/status").set(auth(token));
      assert.equal(res.body.enabled, false);
      assert.equal(JSON.stringify(res.body).includes("gemini"), false);
    });
  });
});
