import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";

const make = (windowMs, limit, message, extra = {}) =>
  rateLimit({
    windowMs,
    limit: env.isTest ? 10_000 : limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { success: false, message },
    ...extra,
  });

/** Per-user limiter (for routes behind authenticate). Not relaxed in tests, so the mechanism itself is testable. */
export const userRateLimiter = (windowMs, limit, message) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { success: false, message, code: "RATE_LIMITED" },
    keyGenerator: (req) => `u:${req.user?._id}`,
  });

const MIN = 60 * 1000;
export const globalLimiter = make(15 * MIN, 600, "Too many requests, please try again later.", {
  skip: (req) => req.path === "/health" || req.path === "/ready" || req.path === "/api/payment/webhook",
});
export const loginLimiter = make(15 * MIN, 10, "Too many login attempts. Try again in 15 minutes.", {
  skipSuccessfulRequests: true,
});
export const registerLimiter = make(60 * MIN, 20, "Too many accounts created from this address.");
export const refreshLimiter = make(15 * MIN, 120, "Too many refresh attempts.");
export const checkoutLimiter = make(15 * MIN, 30, "Too many checkout attempts. Please wait a moment.");
export const assistantLimiter = userRateLimiter(10 * MIN, env.ai.ratePer10Min, "You are sending messages too quickly. Please wait a few minutes.");
