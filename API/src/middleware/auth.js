import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { AppError, forbidden, unauthorized } from "../utils/AppError.js";

export const JWT_ISSUER = "ecommerce-api";

/** Verifies the Bearer access token and loads the user from MongoDB on every request. */
export const authenticate = async (req, _res, next) => {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) throw unauthorized();

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"], issuer: JWT_ISSUER });
  } catch (err) {
    throw new AppError(401, err.name === "TokenExpiredError" ? "Session expired" : "Invalid token", {
      code: err.name === "TokenExpiredError" ? "TOKEN_EXPIRED" : "TOKEN_INVALID",
    });
  }

  const user = await User.findById(payload.sub);
  if (!user) throw unauthorized("User no longer exists");
  req.user = user; // role is read from the DB, never from the token
  next();
};

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) throw forbidden("Admin access required");
  next();
};
export const adminOnly = requireRole("admin");
