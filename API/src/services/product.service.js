import { Product } from "../models/Product.js";
import { notFound } from "../utils/AppError.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { pageMeta, pageParams } from "../utils/pagination.js";

export const SORTS = {
  newest: { createdAt: -1, _id: -1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: 1 },
};
const ci = (s) => new RegExp(`^${escapeRegex(s)}$`, "i");

/**
 * Catalog query shared by the REST API and the AI tools (single source of truth).
 * `words: true` matches every word independently across title, description and category
 * (what a shopper means by "gaming laptop"); the default keeps the original phrase match.
 */
export async function searchProducts({
  search, words = false, category, minPrice, maxPrice, inStock, sort = "newest", page = 1, limit = 12, maxLimit = 60,
} = {}) {
  const { page: p, limit: l, skip } = pageParams({ page, limit }, maxLimit);
  const filter = { isActive: { $ne: false } };
  if (category) filter.category = ci(category);
  if (search) {
    if (words) {
      const terms = search.split(/\s+/).filter(Boolean).slice(0, 6);
      filter.$and = terms.map((t) => {
        const rx = new RegExp(escapeRegex(t), "i");
        return { $or: [{ title: rx }, { description: rx }, { category: rx }] };
      });
    } else {
      const rx = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ title: rx }, { description: rx }];
    }
  }
  if (minPrice != null || maxPrice != null) {
    filter.price = {};
    if (minPrice != null) filter.price.$gte = minPrice;
    if (maxPrice != null) filter.price.$lte = maxPrice;
  }
  if (inStock) filter.qty = { $gt: 0 };

  const [products, total] = await Promise.all([
    Product.find(filter).sort(SORTS[sort] ?? SORTS.newest).skip(skip).limit(l),
    Product.countDocuments(filter),
  ]);
  return { products, ...pageMeta(p, l, total) };
}

export async function listCategories() {
  const all = await Product.distinct("category", { isActive: { $ne: false } });
  const seen = new Map();
  for (const c of all) if (!seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c);
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

export async function getActiveProduct(id) {
  const product = await Product.findById(id);
  if (!product || product.isActive === false) throw notFound("Product not found");
  return product;
}

/** Active products for the given ids, in the order requested. Unknown or inactive ids are simply absent. */
export async function getActiveProductsByIds(ids) {
  const unique = [...new Set(ids.map(String))];
  const found = unique.length ? await Product.find({ _id: { $in: unique }, isActive: { $ne: false } }) : [];
  const byId = new Map(found.map((p) => [String(p._id), p]));
  return unique.map((id) => byId.get(id)).filter(Boolean);
}
