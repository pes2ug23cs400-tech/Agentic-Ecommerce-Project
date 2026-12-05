import { z } from "zod";
import { searchProducts } from "../../services/product.service.js";
import { card, productData, ref } from "../format.js";

export default {
  name: "searchProducts",
  description:
    "Search the store's real product catalog. Use for any request to find, browse or filter products. " +
    "Put only the product words in `query` (e.g. 'gaming laptop'); use maxPrice/minPrice (rupees) for budgets.",
  parameters: {
    type: "OBJECT",
    properties: {
      query: { type: "STRING", description: "Product keywords, e.g. 'phone' or 'wireless headphones'" },
      category: { type: "STRING", description: "Exact category name from the store categories list" },
      minPrice: { type: "NUMBER", description: "Minimum price in rupees" },
      maxPrice: { type: "NUMBER", description: "Maximum price in rupees" },
      inStockOnly: { type: "BOOLEAN", description: "Only products currently in stock" },
      sort: { type: "STRING", enum: ["newest", "price_asc", "price_desc"] },
      limit: { type: "INTEGER", description: "How many results (1-8, default 5)" },
    },
  },
  schema: z
    .object({
      query: z.string().trim().max(80).optional(),
      category: z.string().trim().max(40).optional(),
      minPrice: z.number().min(0).optional(),
      maxPrice: z.number().min(0).optional(),
      inStockOnly: z.boolean().optional(),
      sort: z.enum(["newest", "price_asc", "price_desc"]).optional(),
      limit: z.number().int().min(1).max(8).default(5),
    })
    .strict(),
  async run(_ctx, a) {
    const r = await searchProducts({
      search: a.query || undefined, words: true, category: a.category, minPrice: a.minPrice, maxPrice: a.maxPrice,
      inStock: a.inStockOnly, sort: a.sort, limit: a.limit, maxLimit: 8,
    });
    return {
      data: {
        total: r.total,
        returned: r.products.length,
        products: r.products.map((p) => productData(p, { description: 120, withSpecs: false })),
        ...(r.total === 0 ? { hint: "No products matched. Suggest broader keywords, a different category or a higher budget." } : {}),
      },
      ui: { cards: r.products.map(card) },
      refs: r.products.map(ref),
    };
  },
};
