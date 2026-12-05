import { z } from "zod";
import { addItem, checkAddable } from "../../services/cart.service.js";
import { MAX_QTY_PER_ITEM } from "../../validators/cart.js";
import { objectId } from "../../validators/common.js";
import { AppError } from "../../utils/AppError.js";
import { clean } from "../format.js";

/**
 * SENSITIVE tool. The agent loop never calls `execute`. It calls `prepare` (read-only dry run) and
 * parks the request as a pendingAction; `execute` runs only from POST /assistant/confirm after the
 * customer clicks Confirm in the UI.
 */
export default {
  name: "addToCart",
  sensitive: true,
  description:
    "Request adding a product to the customer's cart. This does NOT add it immediately: the customer must press a " +
    "Confirm button in the chat. After calling it, tell the customer to confirm; never say the item was added.",
  parameters: {
    type: "OBJECT",
    properties: {
      productId: { type: "STRING", description: "Product id (24 hex characters)" },
      quantity: { type: "INTEGER", description: "Units to add (1-10, default 1)" },
    },
    required: ["productId"],
  },
  schema: z.object({ productId: objectId, quantity: z.number().int().min(1).max(MAX_QTY_PER_ITEM).default(1) }).strict(),

  /** Dry run with the real cart rules. Never writes. */
  async prepare(ctx, a) {
    try {
      const { product, currentQty } = await checkAddable(ctx.userId, a.productId, a.quantity);
      const total = Math.round(product.price * a.quantity * 100) / 100;
      return {
        ok: true,
        args: { productId: a.productId, quantity: a.quantity },
        summary: `Add ${a.quantity} x ${clean(product.title, 80)} (Rs ${product.price} each, Rs ${total} total) to your cart`,
        details: { title: clean(product.title, 120), unitPrice: product.price, quantity: a.quantity, total, alreadyInCart: currentQty },
      };
    } catch (e) {
      if (e instanceof AppError) return { ok: false, reason: e.message };
      throw e;
    }
  },

  /** Real write, re-validated at confirm time (stock may have changed). */
  async execute(ctx, a) {
    const { created, cart } = await addItem(ctx.userId, a.productId, a.quantity);
    return { message: created ? "Added to your cart." : "Updated the quantity in your cart.", cart };
  },
};
