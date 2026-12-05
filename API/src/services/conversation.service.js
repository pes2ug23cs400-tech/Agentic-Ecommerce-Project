import { randomUUID } from "node:crypto";
import { env } from "../config/env.js";
import { AiUsage, Conversation } from "../models/Conversation.js";
import { AppError, notFound } from "../utils/AppError.js";
import { pageMeta, pageParams } from "../utils/pagination.js";
import { clean } from "../ai/format.js";

const MAX_MESSAGES = 50;
const today = () => new Date().toISOString().slice(0, 10);

/** Every read and write is scoped by owner: another user's id is indistinguishable from a missing one (404). */
export async function getOwned(userId, id) {
  const c = await Conversation.findOne({ _id: id, user: userId });
  if (!c) throw notFound("Conversation not found");
  return c;
}

export async function listConversations(userId, { page = 1, limit = 20 } = {}) {
  const { page: p, limit: l, skip } = pageParams({ page, limit }, 50);
  const [items, total] = await Promise.all([
    Conversation.find({ user: userId }).select("title updatedAt createdAt").sort({ updatedAt: -1 }).skip(skip).limit(l),
    Conversation.countDocuments({ user: userId }),
  ]);
  return { conversations: items, ...pageMeta(p, l, total) };
}

export async function deleteConversation(userId, id) {
  const r = await Conversation.deleteOne({ _id: id, user: userId });
  if (!r.deletedCount) throw notFound("Conversation not found");
}

export const newPendingAction = ({ tool, args, summary, details }) => ({
  id: randomUUID(),
  tool,
  args,
  summary,
  details,
  status: "open",
  expiresAt: new Date(Date.now() + env.ai.actionTtlMinutes * 60 * 1000),
});

/** What the client may see of a pending action (never the raw args). */
export const publicPending = (pa) =>
  pa && pa.status === "open" && new Date(pa.expiresAt) > new Date()
    ? { id: pa.id, summary: pa.summary, details: pa.details, expiresAt: pa.expiresAt }
    : null;

/** Persists one finished turn (user message + assistant reply) and any new pending action. */
export async function saveTurn({ userId, conversation, userText, reply, pending, usage }) {
  const now = new Date();
  const msgs = [
    { role: "user", text: userText.slice(0, 4000), createdAt: now },
    { role: "assistant", text: reply.text.slice(0, 4000), refs: reply.refs?.length ? reply.refs : undefined, ui: reply.ui, createdAt: now },
  ];
  // A new request supersedes any still-open confirmation: only an explicit button click on the latest one can act.
  let pendingAction = conversation?.pendingAction ? conversation.pendingAction.toObject?.() ?? conversation.pendingAction : undefined;
  if (pendingAction?.status === "open") pendingAction = { ...pendingAction, status: "superseded" };
  if (pending) pendingAction = pending;

  const inc = {
    "usage.requests": 1,
    "usage.promptTokens": usage?.promptTokens ?? 0,
    "usage.outputTokens": usage?.outputTokens ?? 0,
  };
  if (!conversation) {
    const c = await Conversation.create({
      user: userId,
      title: clean(userText, 60) || "New chat",
      messages: msgs,
      ...(pendingAction ? { pendingAction } : {}),
      usage: { requests: 1, promptTokens: inc["usage.promptTokens"], outputTokens: inc["usage.outputTokens"] },
    });
    return c;
  }
  return Conversation.findOneAndUpdate(
    { _id: conversation._id, user: userId },
    { $push: { messages: { $each: msgs, $slice: -MAX_MESSAGES } }, $inc: inc, ...(pendingAction ? { $set: { pendingAction } } : {}) },
    { new: true }
  );
}

/** Adds an assistant message (e.g. the result of a confirmation) without a model call. */
export async function appendAssistantMessage(userId, conversationId, { text, ui, refs }) {
  return Conversation.findOneAndUpdate(
    { _id: conversationId, user: userId },
    { $push: { messages: { $each: [{ role: "assistant", text: text.slice(0, 4000), ...(ui ? { ui } : {}), ...(refs?.length ? { refs } : {}), createdAt: new Date() }], $slice: -MAX_MESSAGES } } },
    { new: true }
  );
}

/**
 * Atomically moves an OPEN, unexpired pending action to `status`. Returns the updated conversation or null.
 * Two simultaneous confirms: exactly one wins.
 */
export const claimPending = (userId, conversationId, actionId, status) =>
  Conversation.findOneAndUpdate(
    { _id: conversationId, user: userId, "pendingAction.id": actionId, "pendingAction.status": "open", "pendingAction.expiresAt": { $gt: new Date() } },
    { $set: { "pendingAction.status": status } },
    { new: true }
  );

export const markPending = (userId, conversationId, actionId, status, note) =>
  Conversation.updateOne(
    { _id: conversationId, user: userId, "pendingAction.id": actionId },
    { $set: { "pendingAction.status": status, ...(note ? { "pendingAction.note": note } : {}) } }
  );

// ---------------------------------------------------------------- usage / cost caps
export async function assertUnderDailyLimit(userId) {
  const u = await AiUsage.findOne({ user: userId, day: today() });
  if ((u?.requests ?? 0) >= env.ai.dailyLimit) {
    throw new AppError(429, "You have reached today's limit for the shopping assistant. Please try again tomorrow, or browse the store directly.", {
      code: "AI_DAILY_LIMIT",
    });
  }
}

export async function recordUsage(userId, tokens = 0) {
  const op = () => AiUsage.updateOne({ user: userId, day: today() }, { $inc: { requests: 1, tokens } }, { upsert: true });
  try {
    await op();
  } catch (e) {
    if (e?.code === 11000) await op(); // two first-of-the-day requests raced on the unique index
    else throw e;
  }
}
