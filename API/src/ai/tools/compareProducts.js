import { z } from "zod";
import { getActiveProductsByIds } from "../../services/product.service.js";
import { AppError } from "../../utils/AppError.js";
import { objectId } from "../../validators/common.js";
import { clean, productData, ref, specsOf, stockInfo } from "../format.js";

const AVAIL = { in_stock: "In stock", low_stock: "Low stock", out_of_stock: "Out of stock" };

export default {
  name: "compareProducts",
  description:
    "Compare 2 to 4 products side by side using real catalog data (price, category, availability, specifications). " +
    "Use after searching, when the customer wants to choose between products.",
  parameters: {
    type: "OBJECT",
    properties: {
      productIds: { type: "ARRAY", items: { type: "STRING" }, description: "2 to 4 product ids" },
    },
    required: ["productIds"],
  },
  schema: z.object({ productIds: z.array(objectId).min(2).max(4) }).strict(),
  async run(_ctx, a) {
    const products = await getActiveProductsByIds(a.productIds);
    if (products.length < 2) throw new AppError(404, "At least two of those products are no longer available to compare");

    const keys = [];
    for (const p of products) for (const s of specsOf(p)) if (!keys.includes(s.key) && keys.length < 12) keys.push(s.key);

    const rows = [
      { label: "Price", values: products.map((p) => `Rs ${p.price}`) },
      { label: "Category", values: products.map((p) => clean(p.category, 40)) },
      { label: "Availability", values: products.map((p) => AVAIL[stockInfo(p.qty).stockStatus]) },
      ...keys.map((k) => ({
        label: k,
        values: products.map((p) => specsOf(p).find((s) => s.key === k)?.value ?? "-"),
      })),
    ];
    const cheapest = products.reduce((m, p) => (p.price < m.price ? p : m), products[0]);
    const columns = products.map((p) => ({ id: String(p._id), title: clean(p.title, 120), imgSrc: p.imgSrc }));

    return {
      data: {
        products: products.map((p) => productData(p, { description: 200 })),
        rows,
        cheapest: { id: String(cheapest._id), title: clean(cheapest.title, 120), price: cheapest.price },
        inStockIds: products.filter((p) => p.qty > 0).map((p) => String(p._id)),
        ...(keys.length === 0 ? { note: "No structured specifications are stored for these products; compare using price, category, availability and description only." } : {}),
      },
      ui: { comparison: { columns, rows, cheapestId: String(cheapest._id) } },
      refs: products.map(ref),
    };
  },
};
