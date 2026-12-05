import { z } from "zod";
import { Product } from "../../models/Product.js";
import { getCartView } from "../../services/cart.service.js";
import { clean } from "../format.js";

export default {
  name: "getCart",
  description: "Get the logged-in customer's current cart with live prices, stock and totals.",
  parameters: { type: "OBJECT", properties: {} },
  schema: z.object({}).strict(),
  async run(ctx) {
    const view = await getCartView(ctx.userId);
    const imgs = view.items.length ? await Product.find({ _id: { $in: view.items.map((i) => i.productId) } }) : [];
    const img = new Map(imgs.map((p) => [String(p._id), p.imgSrc]));
    const items = view.items.map((i) => ({
      productId: i.productId, title: clean(i.title, 120), price: i.price, qty: i.qty, lineTotal: i.lineTotal, stock: i.stock, available: i.available,
    }));
    return {
      data: { currency: "INR", items, totalQty: view.totalQty, totalPrice: view.totalPrice, hasIssues: view.hasIssues, empty: items.length === 0 },
      ui: { cart: { items: items.map((i) => ({ ...i, imgSrc: img.get(i.productId) ?? "" })), totalQty: view.totalQty, totalPrice: view.totalPrice, hasIssues: view.hasIssues } },
      refs: items.map((i) => ({ id: i.productId, title: i.title, price: i.price })),
    };
  },
};
