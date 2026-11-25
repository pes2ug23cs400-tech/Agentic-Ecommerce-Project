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
  })
  .superRefine((v, ctx) => {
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
  cookie: {
    secure: isProd,
    // Frontend and API are on different sites in production (Vercel + Render) => SameSite=None; Secure.
    sameSite: e.COOKIE_SAMESITE ?? (isProd ? "none" : "lax"),
  },
});
