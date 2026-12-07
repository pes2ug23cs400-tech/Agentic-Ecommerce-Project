/** Shaping helpers: what the model may see (`data`) and what the UI may show (`ui`). */

/** Free text from the database or users is untrusted: flatten whitespace/control chars and cap length. */
// Control characters and the Unicode line/paragraph separators (written as escapes on purpose).
const CONTROL_CHARS = new RegExp("[\\x00-\\x1f\\x7f\\u2028\\u2029]+", "g");

export const clean = (s, max = 200) =>
  String(s ?? "")
    .replace(CONTROL_CHARS, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

export const STATUS_LABEL = {
  created: "Awaiting payment",
  processing: "Processing payment",
  paid: "Paid, being prepared",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  failed: "Failed",
  refund_pending: "Refund pending",
  refunded: "Refunded",
};

export function stockInfo(qty) {
  const q = Number(qty) || 0;
  return { stockStatus: q <= 0 ? "out_of_stock" : q <= 5 ? "low_stock" : "in_stock", stockLeft: q <= 10 ? q : null };
}

export const specsOf = (p) => (p.specs ?? []).map((s) => ({ key: clean(s.key, 40), value: clean(s.value, 120) }));

/** Product facts for the model. No image URLs, no internal fields. */
export function productData(p, { description = 160, withSpecs = true } = {}) {
  return {
    id: String(p._id),
    title: clean(p.title, 120),
    category: clean(p.category, 40),
    ...(p.brand ? { brand: clean(p.brand, 60) } : {}),
    price: p.price,
    currency: "INR",
    ...stockInfo(p.qty),
    description: clean(p.description, description),
    ...(withSpecs && p.specs?.length ? { specs: specsOf(p) } : {}),
  };
}

/** Product card for the UI. */
export const card = (p) => ({
  id: String(p._id),
  title: clean(p.title, 120),
  category: clean(p.category, 40),
  price: p.price,
  imgSrc: p.imgSrc,
  ...stockInfo(p.qty),
});

export const ref = (p) => ({ id: String(p._id ?? p.id), title: clean(p.title, 80), price: p.price });
