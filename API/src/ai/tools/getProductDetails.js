import { z } from "zod";
import { getActiveProduct } from "../../services/product.service.js";
import { objectId } from "../../validators/common.js";
import { card, productData, ref } from "../format.js";

export default {
  name: "getProductDetails",
  description: "Get full details (description, specifications, live price and stock) of one product by its id.",
  parameters: {
    type: "OBJECT",
    properties: { productId: { type: "STRING", description: "Product id (24 hex characters) from an earlier tool result" } },
    required: ["productId"],
  },
  schema: z.object({ productId: objectId }).strict(),
  async run(_ctx, a) {
    const p = await getActiveProduct(a.productId);
    return { data: { product: productData(p, { description: 600 }) }, ui: { cards: [card(p)] }, refs: [ref(p)] };
  },
};
