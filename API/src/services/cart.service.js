import mongoose from "mongoose";
import { Cart } from "../models/Cart.js";
import { Product } from "../models/Product.js";
import { AppError, notFound } from "../utils/AppError.js";
import { toPaise } from "../utils/money.js";
import { MAX_QTY_PER_ITEM } from "../validators/cart.js";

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

function assertAddable(product, currentQty, qty) {
  const next = currentQty + qty;
  if (next > MAX_QTY_PER_ITEM) throw new AppError(400, `You can buy at most ${MAX_QTY_PER_ITEM} of one product`);
  if (next > product.qty) {
    throw new AppError(409, product.qty === 0 ? "This product is out of stock" : `Only ${product.qty} left in stock`, {
      code: "INSUFFICIENT_STOCK",
    });
  }
}

const isWriteConflict = (e) =>
  e instanceof mongoose.Error.VersionError || e instanceof mongoose.Error.DocumentNotFoundError || e?.code === 11000;

/**
 * Read-only check used before asking the customer to confirm an "add to cart" (nothing is written).
 * Applies exactly the same rules as addItem.
 */
export async function checkAddable(userId, productId, qty) {
  const product = await Product.findById(productId);
  if (!product || product.isActive === false) throw notFound("Product not found");
  const cart = await Cart.findOne({ userId });
  const currentQty = cart?.items.find((i) => String(i.productId) === String(productId))?.qty ?? 0;
  assertAddable(product, currentQty, qty);
  return { product, currentQty };
}

/**
 * Adds qty of a product to the customer's cart, enforcing stock and the per-item maximum.
 * Safe under concurrent requests: every save is version-checked (cart.increment()) and a unique index guards
 * cart creation, so conflicting writers retry instead of losing updates or duplicating lines.
 * Shared by POST /cart/add and the AI assistant's confirmed addToCart.
 */
export async function addItem(userId, productId, qty) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const product = await Product.findById(productId);
    if (!product || product.isActive === false) throw notFound("Product not found");

    let cart = await Cart.findOne({ userId });
    const line = cart?.items.find((i) => String(i.productId) === String(productId));
    assertAddable(product, line?.qty ?? 0, qty);

    if (!cart) cart = new Cart({ userId, items: [] });
    else cart.increment(); // forces `__v` into the update filter: a concurrent writer makes this save fail
    if (line) line.qty += qty;
    else cart.items.push({ productId, qty });

    try {
      await cart.save();
      return { created: !line, cart: await getCartView(userId) };
    } catch (e) {
      if (!isWriteConflict(e)) throw e;
      await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 15)));
    }
  }
  throw new AppError(409, "Your cart is busy. Please try again.", { code: "CART_CONFLICT" });
}
