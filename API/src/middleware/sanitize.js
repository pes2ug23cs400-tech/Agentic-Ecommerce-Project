import { AppError } from "../utils/AppError.js";

const bad = (obj, depth = 0) => {
  if (!obj || typeof obj !== "object" || depth > 8) return false;
  for (const [k, v] of Object.entries(obj)) {
    if (k.startsWith("$") || k.includes("[$") || k.includes(".")) return true;
    if (bad(v, depth + 1)) return true;
  }
  return false;
};

/** Rejects NoSQL operator injection ({"email": {"$gt": ""}}) before it reaches any query. */
export const rejectMongoOperators = (req, _res, next) => {
  if (bad(req.body) || bad(req.query) || bad(req.params)) {
    return next(new AppError(400, "Invalid characters in request"));
  }
  next();
};
