import mongoose from "mongoose";
import { env } from "../config/env.js";

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["user", "assistant"], required: true },
    text: { type: String, required: true, maxlength: 4000 },
    // Products mentioned in this turn, so follow-ups like "add the second one" keep working.
    refs: { type: [{ _id: false, id: String, title: String, price: Number }], default: undefined },
    // Structured cards/comparison/cart/orders built from tool results (display only).
    ui: { type: mongoose.Schema.Types.Mixed },
  },
  { _id: false, timestamps: { createdAt: true, updatedAt: false } }
);

const pendingSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    tool: { type: String, required: true },
    args: { type: mongoose.Schema.Types.Mixed, required: true },
    summary: { type: String, required: true },
    details: { type: mongoose.Schema.Types.Mixed },
    status: { type: String, enum: ["open", "confirmed", "cancelled", "expired", "superseded", "failed"], default: "open" },
    expiresAt: { type: Date, required: true },
    note: String,
  },
  { _id: false, timestamps: { createdAt: true, updatedAt: false } }
);

const conversationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, default: "New chat", maxlength: 80 },
    messages: { type: [messageSchema], default: [] },
    pendingAction: { type: pendingSchema, default: undefined },
    usage: {
      requests: { type: Number, default: 0 },
      promptTokens: { type: Number, default: 0 },
      outputTokens: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);
conversationSchema.index({ user: 1, updatedAt: -1 });
// Conversations are deleted automatically after a period of inactivity (privacy + storage).
conversationSchema.index({ updatedAt: 1 }, { expireAfterSeconds: env.ai.conversationDays * 24 * 3600 });

export const Conversation = mongoose.models.Conversation || mongoose.model("Conversation", conversationSchema);

const usageSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    day: { type: String, required: true }, // YYYY-MM-DD (UTC)
    requests: { type: Number, default: 0 },
    tokens: { type: Number, default: 0 },
  },
  { timestamps: true }
);
usageSchema.index({ user: 1, day: 1 }, { unique: true });
usageSchema.index({ createdAt: 1 }, { expireAfterSeconds: 3 * 24 * 3600 });

export const AiUsage = mongoose.models.AiUsage || mongoose.model("AiUsage", usageSchema);
