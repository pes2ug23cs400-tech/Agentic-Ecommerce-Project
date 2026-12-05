import { logger } from "../config/logger.js";
import { AiUnavailableError, isAssistantEnabled } from "../services/gemini.service.js";
import { runAgent } from "../services/agent.service.js";
import * as conv from "../services/conversation.service.js";
import { getTool } from "../ai/tools/index.js";
import { AppError, notFound } from "../utils/AppError.js";

/** Lets the React widget hide itself when the feature is switched off. Never exposes model or key details. */
export const status = (_req, res) => res.json({ success: true, enabled: isAssistantEnabled() });

const view = (c) => ({
  id: c._id,
  title: c.title,
  messages: c.messages.map((m) => ({ role: m.role, text: m.text, ui: m.ui, createdAt: m.createdAt })),
  pendingAction: conv.publicPending(c.pendingAction),
  updatedAt: c.updatedAt,
});

export const chat = async (req, res) => {
  if (!isAssistantEnabled()) throw new AiUnavailableError({ code: "AI_DISABLED", message: "The shopping assistant is currently turned off." });
  const { message, conversationId } = req.body;
  const userId = req.user._id;
  await conv.assertUnderDailyLimit(userId);
  const existing = conversationId ? await conv.getOwned(userId, conversationId) : null;

  const result = await runAgent({ ctx: { userId }, history: existing?.messages ?? [], message, userName: (req.user.name || "").split(" ")[0] });
  await conv.recordUsage(userId, result.usage.promptTokens + result.usage.outputTokens);
  const saved = await conv.saveTurn({
    userId, conversation: existing, userText: message,
    reply: { text: result.text, refs: result.refs, ui: Object.keys(result.ui).length ? result.ui : undefined },
    pending: result.pending, usage: result.usage,
  });
  logger.info({ user: String(userId), tools: result.toolsUsed, ms: result.ms, ...result.usage, limited: result.limited }, "assistant chat");
  res.json({
    success: true,
    conversationId: saved._id,
    reply: { text: result.text, ui: result.ui },
    pendingAction: conv.publicPending(saved.pendingAction),
  });
};

/** The ONLY place a sensitive tool executes: an authenticated user's explicit click. */
export const confirm = async (req, res) => {
  const { conversationId, actionId, decision } = req.body;
  const userId = req.user._id;
  const c = await conv.getOwned(userId, conversationId);
  const pa = c.pendingAction;
  if (!pa || pa.id !== actionId) throw notFound("Action not found");
  if (pa.status !== "open") throw new AppError(409, "This request was already handled or replaced.", { code: "AI_ACTION_USED" });
  if (new Date(pa.expiresAt) <= new Date()) {
    await conv.markPending(userId, conversationId, actionId, "expired");
    throw new AppError(409, "This request expired. Please ask me again.", { code: "AI_ACTION_EXPIRED" });
  }
  if (decision === "cancel") {
    const won = await conv.claimPending(userId, conversationId, actionId, "cancelled");
    if (!won) throw new AppError(409, "This request was already handled.", { code: "AI_ACTION_USED" });
    await conv.appendAssistantMessage(userId, conversationId, { text: "Okay, I cancelled that. Nothing was changed." });
    return res.json({ success: true, status: "cancelled", message: "Cancelled." });
  }
  const tool = getTool(pa.tool);
  if (!tool?.sensitive || typeof tool.execute !== "function") throw notFound("Action not found");
  const won = await conv.claimPending(userId, conversationId, actionId, "confirmed"); // atomic: one winner
  if (!won) throw new AppError(409, "This request was already handled.", { code: "AI_ACTION_USED" });
  try {
    const args = tool.schema.parse(pa.args);
    const r = await tool.execute({ userId }, args);
    await conv.appendAssistantMessage(userId, conversationId, { text: r.message });
    logger.info({ user: String(userId), tool: tool.name }, "assistant action confirmed");
    return res.json({ success: true, status: "confirmed", message: r.message });
  } catch (e) {
    await conv.markPending(userId, conversationId, actionId, "failed", String(e?.message || "").slice(0, 200));
    const msg = e instanceof AppError ? e.message : "Could not complete that action.";
    await conv.appendAssistantMessage(userId, conversationId, { text: `I couldn't do that: ${msg}` });
    throw e;
  }
};

export const listConversations = async (req, res) => {
  res.json({ success: true, ...(await conv.listConversations(req.user._id, req.valid.query)) });
};
export const getConversation = async (req, res) => {
  res.json({ success: true, conversation: view(await conv.getOwned(req.user._id, req.params.id)) });
};
export const removeConversation = async (req, res) => {
  await conv.deleteConversation(req.user._id, req.params.id);
  res.json({ success: true });
};
