import mongoose from "mongoose";
import { env } from "./env.js";
import { logger } from "./logger.js";

mongoose.set("strictQuery", true);

export async function connectDB() {
  mongoose.connection.on("disconnected", () => logger.warn("MongoDB disconnected"));
  mongoose.connection.on("reconnected", () => logger.info("MongoDB reconnected"));
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: 10_000,
    maxPoolSize: 10,
  });
  logger.info("Connected to MongoDB");
}

export async function disconnectDB() {
  await mongoose.disconnect();
}

/**
 * Runs `fn(session)` atomically when transactions are enabled (replica set / Atlas),
 * otherwise runs it directly with `session = undefined`.
 */
export async function withTransaction(fn) {
  if (!env.useTransactions) return fn(undefined);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
