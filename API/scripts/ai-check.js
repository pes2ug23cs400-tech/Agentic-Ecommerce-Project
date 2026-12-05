// Verifies your Gemini key, model name and network access, and runs a basic conversation.
//   npm run ai:check
import dotenv from "dotenv";
dotenv.config({ quiet: true });
// The shared config validator needs these; they are irrelevant for this check.
process.env.MONGODB_URI ||= "mongodb://unused/unused";
process.env.JWT_ACCESS_SECRET ||= "x".repeat(40);
process.env.RAZORPAY_KEY_ID ||= "unused";
process.env.RAZORPAY_KEY_SECRET ||= "unused";
process.env.AI_ASSISTANT_ENABLED = "true";
process.env.LOG_LEVEL = "silent";

if (!process.env.GEMINI_API_KEY) {
  console.error("GEMINI_API_KEY is not set. Add it to API/.env (never to the React client).");
  process.exit(1);
}
const { env } = await import("../src/config/env.js");
const { generate, listModels, ping } = await import("../src/services/gemini.service.js");

console.log(`Model configured: ${env.ai.model}`);
try {
  const models = await listModels();
  const ok = models.includes(env.ai.model);
  console.log(`Models available to your key (${models.length}): ${models.filter((m) => /gemini/i.test(m)).slice(0, 12).join(", ")}${models.length > 12 ? ", ..." : ""}`);
  console.log(ok ? "OK  configured model is available." : `WARN configured model "${env.ai.model}" was not in the list. Set GEMINI_MODEL to one of the names above.`);
} catch (e) {
  console.log("WARN could not list models (continuing):", e.cause?.message ?? e.message);
}
try {
  const p = await ping();
  console.log(`OK  ping -> "${p.text}" in ${p.ms} ms (tokens: ${p.usage.totalTokens})`);
  const r = await generate({
    systemInstruction: "You are a concise shopping assistant for an online store. Answer in one short sentence.",
    contents: [{ role: "user", parts: [{ text: "What should I look for when buying a budget smartphone?" }] }],
  });
  console.log(`OK  basic conversation -> ${r.text}`);
  console.log("Gemini integration works.");
} catch (e) {
  console.error(`FAIL ${e.code ?? e.name}: ${e.cause?.message ?? e.message}`);
  process.exit(1);
}
