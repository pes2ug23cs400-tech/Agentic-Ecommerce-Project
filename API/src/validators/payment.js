import { z } from "zod";
import { objectId, paginationQuery } from "./common.js";

export const checkoutBody = z.object({ addressId: objectId });
export const verifyBody = z.object({
  razorpay_order_id: z.string().min(1).max(100),
  razorpay_payment_id: z.string().min(1).max(100),
  razorpay_signature: z.string().min(1).max(256),
});
export const ordersQuery = z.object({ ...paginationQuery, limit: z.coerce.number().int().min(1).max(50).default(10) });
export const adminOrdersQuery = z.object({
  ...paginationQuery,
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z
    .enum(["created", "processing", "paid", "shipped", "delivered", "cancelled", "failed", "refund_pending", "refunded"])
    .optional(),
});
export const adminOrderUpdateBody = z.object({ status: z.enum(["shipped", "delivered", "cancelled", "refunded"]) });
