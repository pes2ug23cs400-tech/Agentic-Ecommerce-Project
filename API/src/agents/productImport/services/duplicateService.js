import { Product } from "../../../models/Product.js";
import { escapeRegex } from "../../../utils/escapeRegex.js";

const tokens = (s) => new Set(String(s ?? "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((t) => t.length > 1));
export function similarity(a, b) {
  const A = tokens(a);
  const B = tokens(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const t of A) if (B.has(t)) inter += 1;
  return inter / (A.size + B.size - inter); // Jaccard
}

/**
 * Looks for an existing product that is the same item. Order: source id, SKU, GTIN, title+brand similarity.
 * @returns {Promise<{type:string, product:object}|null>}
 */
export async function findDuplicate(c, { title = c.title, brand = c.brand } = {}) {
  const byKey = await Product.findOne({ importKey: `${c.source}:${c.sourceId}` });
  if (byKey) return { type: "source_id", product: byKey };
  if (c.sku) {
    const p = await Product.findOne({ sku: c.sku });
    if (p) return { type: "sku", product: p };
  }
  if (c.gtin) {
    const p = await Product.findOne({ gtin: c.gtin });
    if (p) return { type: "gtin", product: p };
  }
  const words = [...tokens(title)].filter((t) => t.length > 2).slice(0, 3);
  if (!words.length) return null;
  const pool = await Product.find({ $or: words.map((w) => ({ title: { $regex: escapeRegex(w), $options: "i" } })) }).limit(60);
  let best = null;
  for (const p of pool) {
    const s = similarity(title, p.title);
    const bothBrands = brand && p.brand;
    if (bothBrands && brand.toLowerCase() !== p.brand.toLowerCase()) continue;
    const threshold = bothBrands ? 0.8 : 0.9;
    if (s >= threshold && (!best || s > best.s)) best = { s, product: p };
  }
  return best ? { type: "similar_title", product: best.product } : null;
}
