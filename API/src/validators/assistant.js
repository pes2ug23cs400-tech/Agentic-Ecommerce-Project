import { z } from "zod";
import { objectId } from "./common.js";

export const chatBody = z.object({
  message: z.string().trim().min(1, "Message is required").max(500, "Message is too long (max 500 characters)"),
  conversationId: objectId.optional(),
});
export const confirmBody = z.object({
  conversationId: objectId,
  actionId: z.string().uuid(),
  decision: z.enum(["confirm", "cancel"]),
});
export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
