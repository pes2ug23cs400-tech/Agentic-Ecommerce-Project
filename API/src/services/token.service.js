import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { JWT_ISSUER } from "../middleware/auth.js";
import { RefreshToken } from "../models/RefreshToken.js";
import { User } from "../models/User.js";
import { AppError, forbidden, unauthorized } from "../utils/AppError.js";

export const REFRESH_COOKIE = "rt";
const REFRESH_PATH = "/api/user";
const REUSE_GRACE_MS = 10_000;

export const hashToken = (t) => crypto.createHash("sha256").update(t).digest("hex");
const newOpaqueToken = () => crypto.randomBytes(48).toString("base64url");

export const signAccessToken = (user) =>
  jwt.sign({}, env.JWT_ACCESS_SECRET, {
    subject: String(user._id),
    issuer: JWT_ISSUER,
    algorithm: "HS256",
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  });

const cookieOptions = () => ({
  httpOnly: true,
  secure: env.cookie.secure,
  sameSite: env.cookie.sameSite,
  path: REFRESH_PATH,
  maxAge: env.REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
});

export const clearRefreshCookie = (res) => res.clearCookie(REFRESH_COOKIE, { ...cookieOptions(), maxAge: undefined });

/** Blocks cross-site form posts: if a browser sends an Origin it must be one we trust. */
export function assertTrustedOrigin(req) {
  const origin = req.headers.origin;
  if (origin && !env.corsOrigins.includes(origin)) throw forbidden("Untrusted origin");
}

async function issueRefreshToken(req, res, userId) {
  const raw = newOpaqueToken();
  const tokenHash = hashToken(raw);
  await RefreshToken.create({
    user: userId,
    tokenHash,
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000),
    userAgent: (req.headers["user-agent"] || "").slice(0, 300),
  });
  res.cookie(REFRESH_COOKIE, raw, cookieOptions());
  return tokenHash;
}

export async function startSession(req, res, user) {
  await issueRefreshToken(req, res, user._id);
  return signAccessToken(user);
}

/** Rotates the refresh token and returns a fresh access token. Detects token reuse. */
export async function rotateSession(req, res) {
  assertTrustedOrigin(req);
  const raw = req.cookies?.[REFRESH_COOKIE];
  if (!raw) throw unauthorized("No active session", { code: "NO_SESSION" });

  const doc = await RefreshToken.findOne({ tokenHash: hashToken(raw) });
  const fail = (msg, code) => {
    clearRefreshCookie(res);
    return new AppError(401, msg, { code });
  };
  if (!doc) throw fail("Session not found", "NO_SESSION");

  if (doc.revokedAt) {
    const recent = Date.now() - doc.revokedAt.getTime() < REUSE_GRACE_MS && doc.replacedByHash;
    if (!recent) {
      // A rotated token was presented again: assume theft and kill every session of this user.
      await RefreshToken.updateMany({ user: doc.user, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
    }
    throw fail("Session revoked", "SESSION_REVOKED");
  }
  if (doc.expiresAt.getTime() <= Date.now()) throw fail("Session expired", "SESSION_EXPIRED");

  const user = await User.findById(doc.user);
  if (!user) throw fail("User no longer exists", "NO_SESSION");

  const newHash = await issueRefreshToken(req, res, user._id);
  doc.revokedAt = new Date();
  doc.replacedByHash = newHash;
  await doc.save();
  return { user, accessToken: signAccessToken(user) };
}

export async function endSession(req, res) {
  const raw = req.cookies?.[REFRESH_COOKIE];
  if (raw) {
    await RefreshToken.updateOne({ tokenHash: hashToken(raw), revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
  }
  clearRefreshCookie(res);
}

export const revokeAllSessions = (userId) =>
  RefreshToken.updateMany({ user: userId, revokedAt: { $exists: false } }, { $set: { revokedAt: new Date() } });
