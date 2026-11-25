import { Cart } from "../models/Cart.js";
import { Product } from "../models/Product.js";
import { AppError } from "../utils/AppError.js";
import { toPaise } from "../utils/money.js";

/** Cart as the UI needs it: prices, titles and stock always come from the Product collection. */
export async function getCartView(userId) {
  const cart = await Cart.findOne({ userId });
  const items = cart?.items ?? [];
  const ids = items.map((i) => i.productId);
  const products = ids.length ? await Product.find({ _id: { $in: ids } }) : [];
  const byId = new Map(products.map((p) => [String(p._id), p]));

  const lines = items.map((i) => {
    const p = byId.get(String(i.productId));
    const live = !!p && p.isActive !== false;
    const stock = live ? p.qty : 0;
    const price = live ? p.price : 0;
    return {
      productId: String(i.productId),
      title: p?.title ?? "No longer available",
      imgSrc: p?.imgSrc ?? "",
      price,
      qty: i.qty,
      lineTotal: (toPaise(price) * i.qty) / 100,
      stock,
      available: live && stock >= i.qty,
    };
  });

  const payable = lines.filter((l) => l.available);
  return {
    items: lines,
    totalQty: lines.reduce((s, l) => s + l.qty, 0),
    totalPrice: payable.reduce((s, l) => s + toPaise(l.price) * l.qty, 0) / 100,
    hasIssues: lines.some((l) => !l.available),
  };
}

/** Server-side price quote used by checkout. Throws if the cart cannot be fulfilled. */
export async function buildQuote(userId) {
  const view = await getCartView(userId);
  if (view.items.length === 0) throw new AppError(400, "Your cart is empty");
  const problems = view.items.filter((l) => !l.available);
  if (problems.length) {
    throw new AppError(409, "Some items are unavailable or exceed available stock", {
      code: "CART_UNAVAILABLE",
      details: problems.map((p) => ({ productId: p.productId, title: p.title, requested: p.qty, inStock: p.stock })),
    });
  }
  const amountPaise = view.items.reduce((s, l) => s + toPaise(l.price) * l.qty, 0);
  return { lines: view.items, amountPaise };
}
