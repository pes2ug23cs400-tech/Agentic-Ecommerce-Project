import { Product } from "../../../models/Product.js";
import { productBody } from "../../../validators/product.js";

/**
 * Explicit field mapping: only these fields are ever copied from external data into a Product.
 * The result goes through the same zod rules admins use (productBody) before it touches MongoDB.
 */
export function mapToProduct(c, enriched, v, jobId) {
  const specs = (c.specs ?? []).map((s) => ({ key: s.key.slice(0, 40), value: String(s.value).slice(0, 200) })).slice(0, 20);
  const body = productBody.parse({
    title: enriched.title,
    description: enriched.description,
    price: v.price,
    category: enriched.category,
    qty: v.qty,
    imgSrc: v.imgSrc,
    ...(specs.length ? { specs } : {}),
  });
  return {
    ...body,
    ...(c.brand ? { brand: c.brand.slice(0, 60) } : {}),
    ...(enriched.tags?.length ? { tags: enriched.tags } : {}),
    ...(c.sku ? { sku: c.sku } : {}),
    ...(c.gtin ? { gtin: c.gtin } : {}),
    importKey: `${c.source}:${c.sourceId}`,
    importMeta: {
      source: c.source, sourceId: c.sourceId, jobId: String(jobId ?? ""), importedAt: new Date(),
      sourcePrice: c.price, extraImages: v.extraImages, reviewStatus: "pending",
    },
    isActive: false, // nothing goes live without admin approval
  };
}

/** Atomic insert: a unique partial index on importKey + upsert means parallel runs can never create two copies. */
export async function importProduct(doc) {
  try {
    const r = await Product.updateOne({ importKey: doc.importKey }, { $setOnInsert: doc }, { upsert: true });
    const created = (r.upsertedCount ?? 0) > 0;
    const product = await Product.findOne({ importKey: doc.importKey });
    return { created, product };
  } catch (e) {
    if (e?.code === 11000) return { created: false, product: await Product.findOne({ importKey: doc.importKey }) };
    throw e;
  }
}

/** Refreshes only price and stock of an already-imported product. Never overwrites admin-edited text. */
export async function refreshPriceStock(product, v) {
  if (product.price === v.price && product.qty === v.qty) return false;
  await Product.updateOne({ _id: product._id, importKey: product.importKey }, { $set: { price: v.price, qty: v.qty } });
  return true;
}
