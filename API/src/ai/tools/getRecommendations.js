import { z } from "zod";
import { getActiveProduct, searchProducts } from "../../services/product.service.js";
import { objectId } from "../../validators/common.js";
import { card, clean, productData, ref } from "../format.js";

export default {
  name: "getRecommendations",
  description:
    "Recommend in-stock products from the real catalog: similar to a given product (same category, nearby price) " +
    "or the best matches for a category and budget. The ranking is computed from the database.",
  parameters: {
    type: "OBJECT",
    properties: {
      basedOnProductId: { type: "STRING", description: "Recommend alternatives to this product" },
      category: { type: "STRING", description: "Category name from the store categories list" },
      maxPrice: { type: "NUMBER", description: "Budget in rupees" },
      limit: { type: "INTEGER", description: "How many (1-5, default 3)" },
    },
  },
  schema: z
    .object({
      basedOnProductId: objectId.optional(),
      category: z.string().trim().max(40).optional(),
      maxPrice: z.number().min(0).optional(),
      limit: z.number().int().min(1).max(5).default(3),
    })
    .strict(),
  async run(_ctx, a) {
    const base = a.basedOnProductId ? await getActiveProduct(a.basedOnProductId) : null;
    const category = base?.category ?? a.category;
    const lo = base ? Math.floor(base.price * 0.5) : undefined;
    let hi = base ? Math.ceil(base.price * 1.5) : undefined;
    if (a.maxPrice != null) hi = hi == null ? a.maxPrice : Math.min(hi, a.maxPrice);

    const r = await searchProducts({ category, minPrice: lo, maxPrice: hi, inStock: true, sort: "newest", limit: 20, maxLimit: 20 });
    let list = r.products.filter((p) => !base || String(p._id) !== String(base._id));
    list = base
      ? list.sort((x, y) => Math.abs(x.price - base.price) - Math.abs(y.price - base.price))
      : list.sort((x, y) => x.price - y.price);
    list = list.slice(0, a.limit);

    const why = (p) => {
      if (!base) return `In stock${category ? ` in ${clean(category, 40)}` : ""}${a.maxPrice != null ? ` within Rs ${a.maxPrice}` : ""}`;
      const diff = Math.round(((p.price - base.price) / (base.price || 1)) * 100);
      return `Same category, ${diff === 0 ? "same price" : `${Math.abs(diff)}% ${diff < 0 ? "cheaper" : "pricier"}`} than ${clean(base.title, 60)}`;
    };
    return {
      data: {
        ...(base ? { basedOn: { id: String(base._id), title: clean(base.title, 120), price: base.price } } : {}),
        recommendations: list.map((p) => ({ ...productData(p, { description: 120, withSpecs: false }), reason: why(p) })),
        ...(list.length === 0 ? { hint: "No suitable in-stock products found. Suggest widening the budget or category." } : {}),
      },
      ui: { cards: list.map(card) },
      refs: list.map(ref),
    };
  },
};
