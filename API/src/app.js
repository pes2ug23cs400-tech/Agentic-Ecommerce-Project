import compression from "compression";
import cookieParser from "cookie-parser";
import cors from "cors";
import crypto from "node:crypto";
import express from "express";
import helmet from "helmet";
import mongoose from "mongoose";
import pinoHttp from "pino-http";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { globalLimiter } from "./middleware/rateLimit.js";
import { rejectMongoOperators } from "./middleware/sanitize.js";
import * as payment from "./controllers/payment.controller.js";
import apiRoutes from "./routes/index.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", env.TRUST_PROXY); // correct client IPs behind Render/Vercel proxies for rate limiting
  app.disable("x-powered-by");

  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const id = req.headers["x-request-id"] || crypto.randomUUID();
        res.setHeader("x-request-id", id);
        return id;
      },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info"),
      autoLogging: { ignore: (req) => req.url === "/health" || req.url === "/ready" },
    })
  );
  app.use(helmet());
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || env.corsOrigins.includes(origin)) return cb(null, true); // no Origin = curl / server-to-server
        cb(new Error("Not allowed by CORS"));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
      maxAge: 600,
    })
  );
  app.use(compression());

  // Health probes (before rate limiting)
  app.get("/health", (_req, res) => res.json({ status: "ok", uptime: process.uptime() }));
  app.get("/ready", (_req, res) =>
    mongoose.connection.readyState === 1 ? res.json({ status: "ready" }) : res.status(503).json({ status: "db-unavailable" })
  );
  app.get("/", (_req, res) => res.json({ name: "ecommerce-api", version: "2.0.0", docs: "/api" }));

  // Razorpay webhook needs the RAW body to verify its HMAC, so it is mounted before express.json().
  app.post("/api/payment/webhook", express.raw({ type: "*/*", limit: "100kb" }), payment.webhook);

  app.use(globalLimiter);
  app.use(express.json({ limit: "20kb" }));
  app.use(cookieParser());
  app.use(rejectMongoOperators);

  app.use("/api", apiRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
