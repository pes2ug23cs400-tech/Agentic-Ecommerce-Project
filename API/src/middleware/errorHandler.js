import { ZodError } from "zod";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

export const notFoundHandler = (req, res) =>
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.path}` });

export function errorHandler(err, req, res, _next) {
  let status = err.status || err.statusCode || 500;
  let message = err.message;
  let details = err.details;
  let code = err.code && typeof err.code === "string" ? err.code : undefined;

  if (err instanceof ZodError) {
    status = 400;
    message = "Validation failed";
    details = err.issues.map((i) => ({ field: i.path.join("."), message: i.message }));
  } else if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    message = "Validation failed";
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    message = `Invalid ${err.path}`;
  } else if (err?.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyPattern || err.keyValue || {})[0] || "value";
    message = `${field === "email" ? "Email" : field} already exists`;
  } else if (err instanceof mongoose.Error.VersionError) {
    status = 409;
    message = "The record was changed by another request. Please retry.";
  } else if (err?.type === "entity.parse.failed") {
    status = 400;
    message = "Malformed JSON body";
  } else if (err?.type === "entity.too.large") {
    status = 413;
    message = "Request body too large";
  } else if (err?.message === "Not allowed by CORS") {
    status = 403;
  }

  if (status >= 500 && err.expose === true) {
    // Operational, user-safe errors (e.g. the AI service is down): keep message + code, log as a warning.
    logger.warn({ code, reqId: req.id, path: req.path, cause: err.cause?.message }, message);
  } else if (status >= 500) {
    logger.error({ err, reqId: req.id, path: req.path }, "Unhandled error");
    if (env.isProd) message = "Something went wrong";
    code = undefined;
  }

  res.status(status).json({
    success: false,
    message,
    ...(code ? { code } : {}),
    ...(details ? { details } : {}),
    requestId: req.id,
  });
}
