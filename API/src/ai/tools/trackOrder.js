import { z } from "zod";
import { findUserOrder, listUserOrders } from "../../services/order.service.js";
import { objectId } from "../../validators/common.js";
import { clean, STATUS_LABEL } from "../format.js";

/** Minimal, privacy-safe view of an order: no payment ids, no phone, no street address. */
export const orderData = (o) => ({
  orderId: String(o._id),
  status: o.status,
  statusLabel: STATUS_LABEL[o.status] ?? o.status,
  placedAt: o.createdAt ? new Date(o.createdAt).toISOString().slice(0, 10) : null,
  amount: o.amountPaise / 100,
  currency: "INR",
  items: (o.items ?? []).map((i) => ({ title: clean(i.title, 120), qty: i.qty, unitPrice: i.unitPrice })),
  shipsToCity: clean(o.shippingAddress?.city, 60),
  ...(o.statusNote ? { note: clean(o.statusNote, 160) } : {}),
});

export default {
  name: "trackOrder",
  description:
    "Look up the logged-in customer's own orders and their status. Pass orderId for one order, or omit it for the most recent orders. " +
    "Only the customer's own orders are ever returned.",
  parameters: {
    type: "OBJECT",
    properties: {
      orderId: { type: "STRING", description: "Order id (24 hex characters), optional" },
      limit: { type: "INTEGER", description: "How many recent orders (1-5, default 3)" },
    },
  },
  schema: z.object({ orderId: objectId.optional(), limit: z.number().int().min(1).max(5).default(3) }).strict(),
  async run(ctx, a) {
    let orders;
    if (a.orderId) {
      const o = await findUserOrder(ctx.userId, a.orderId);
      orders = o && o.status !== "created" ? [o] : [];
    } else {
      orders = (await listUserOrders(ctx.userId, { limit: a.limit, maxLimit: 5 })).orders;
    }
    const list = orders.map(orderData);
    return {
      data: {
        found: list.length > 0,
        orders: list,
        ...(list.length === 0 ? { hint: a.orderId ? "No placed order with that id was found on this account." : "This account has no orders yet." } : {}),
      },
      ui: { orders: list },
    };
  },
};
