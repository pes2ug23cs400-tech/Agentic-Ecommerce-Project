import { z } from "zod";
import { getActiveProductsByIds } from "../../services/product.service.js";
import { MAX_QTY_PER_ITEM } from "../../validators/cart.js";
import { objectId } from "../../validators/common.js";
import { clean, stockInfo } from "../format.js";

export default {
  name: "checkInventory",
  description: "Check live stock for products by id. Optionally pass `quantity` to learn whether that many can be bought.",
  parameters: {
    type: "OBJECT",
    properties: {
      productIds: { type: "ARRAY", items: { type: "STRING" }, description: "1 to 10 product ids" },
      quantity: { type: "INTEGER", description: "Units the customer wants (1-10)" },
    },
    required: ["productIds"],
  },
  schema: z
    .object({ productIds: z.array(objectId).min(1).max(10), quantity: z.number().int().min(1).max(MAX_QTY_PER_ITEM).optional() })
    .strict(),
  async run(_ctx, a) {
    const products = await getActiveProductsByIds(a.productIds);
    const seen = new Set(products.map((p) => String(p._id)));
    return {
      data: {
        items: products.map((p) => ({
          id: String(p._id),
          title: clean(p.title, 120),
          ...stockInfo(p.qty),
          ...(a.quantity ? { requested: a.quantity, canFulfil: p.qty >= a.quantity } : {}),
        })),
        notFound: [...new Set(a.productIds)].filter((id) => !seen.has(id)),
      },
    };
  },
};
