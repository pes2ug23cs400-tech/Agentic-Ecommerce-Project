import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ quiet: true });

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(5000),
    MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),

    // Auth
    JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
    JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
    REFRESH_TOKEN_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

    // HTTP
    CORS_ORIGINS: z.string().default("http://localhost:5173"),
    COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).optional(),
    TRUST_PROXY: z.coerce.number().int().min(0).default(1),
    LOG_LEVEL: z.string().default("info"),

    // Razorpay
    RAZORPAY_KEY_ID: z.string().min(1, "RAZORPAY_KEY_ID is required"),
    RAZORPAY_KEY_SECRET: z.string().min(1, "RAZORPAY_KEY_SECRET is required"),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),

    // Transactions need a replica set (MongoDB Atlas always is one).
    USE_TRANSACTIONS: z.enum(["true", "false"]).optional(),

    // AI shopping assistant (Gemini). The key stays on the server; the feature is off unless enabled.
    AI_ASSISTANT_ENABLED: z.enum(["true", "false"]).default("false"),
    GEMINI_API_KEY: z.string().min(1).optional(),
    GEMINI_MODEL: z.string().min(1).default("gemini-2.5-flash"),
    GEMINI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(20000),
    GEMINI_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
    GEMINI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(8192).default(1024),
    GEMINI_TEMPERATURE: z.coerce.number().min(0).max(1).default(0.2),
    AI_MAX_INPUT_CHARS: z.coerce.number().int().min(1000).max(100000).default(12000),
    AI_MAX_STEPS: z.coerce.number().int().min(1).max(10).default(6),
    AI_MAX_TOOL_CALLS: z.coerce.number().int().min(1).max(20).default(8),
    AI_TOTAL_TIMEOUT_MS: z.coerce.number().int().min(2000).max(120000).default(30000),
    AI_RATE_PER_10_MIN: z.coerce.number().int().min(1).max(1000).default(20),
    AI_DAILY_MESSAGE_LIMIT: z.coerce.number().int().min(1).max(10000).default(60),
    AI_ACTION_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(5),
    AI_CONVERSATION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  })
  .superRefine((v, ctx) => {
    if (v.AI_ASSISTANT_ENABLED === "true" && !v.GEMINI_API_KEY)
      ctx.addIssue({ code: "custom", path: ["GEMINI_API_KEY"], message: "required when AI_ASSISTANT_ENABLED=true" });
    if (v.NODE_ENV === "production") {
      if (!v.RAZORPAY_WEBHOOK_SECRET)
        ctx.addIssue({ code: "custom", path: ["RAZORPAY_WEBHOOK_SECRET"], message: "required in production" });
      if (v.CORS_ORIGINS.includes("*"))
        ctx.addIssue({ code: "custom", path: ["CORS_ORIGINS"], message: "wildcard origins are not allowed in production" });
      if (v.RAZORPAY_KEY_ID.startsWith("rzp_test_"))
        // Not fatal (demo deployments use test keys) but visible in logs at startup.
        process.emitWarning("Running in production with Razorpay TEST keys", "ConfigWarning");
    }
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`);
  console.error(`\nInvalid environment configuration:\n${lines.join("\n")}\n`);
  process.exit(1);
}

const e = parsed.data;
const isProd = e.NODE_ENV === "production";

export const env = Object.freeze({
  ...e,
  isProd,
  isTest: e.NODE_ENV === "test",
  corsOrigins: e.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean),
  useTransactions: e.USE_TRANSACTIONS ? e.USE_TRANSACTIONS === "true" : isProd,
  ai: {
    enabled: e.AI_ASSISTANT_ENABLED === "true",
    apiKey: e.GEMINI_API_KEY,
    model: e.GEMINI_MODEL,
    timeoutMs: e.GEMINI_TIMEOUT_MS,
    maxRetries: e.GEMINI_MAX_RETRIES,
    maxOutputTokens: e.GEMINI_MAX_OUTPUT_TOKENS,
    temperature: e.GEMINI_TEMPERATURE,
    maxInputChars: e.AI_MAX_INPUT_CHARS,
    maxSteps: e.AI_MAX_STEPS,
    maxToolCalls: e.AI_MAX_TOOL_CALLS,
    totalTimeoutMs: e.AI_TOTAL_TIMEOUT_MS,
    ratePer10Min: e.AI_RATE_PER_10_MIN,
    dailyLimit: e.AI_DAILY_MESSAGE_LIMIT,
    actionTtlMinutes: e.AI_ACTION_TTL_MINUTES,
    conversationDays: e.AI_CONVERSATION_DAYS,
  },
  cookie: {
    secure: isProd,
    // Frontend and API are on different sites in production (Vercel + Render) => SameSite=None; Secure.
    sameSite: e.COOKIE_SAMESITE ?? (isProd ? "none" : "lax"),
  },
});
