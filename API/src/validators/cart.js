import { z } from "zod";
import { objectId } from "./common.js";

export const MAX_QTY_PER_ITEM = 10;
const qty = z.coerce.number().int().min(1).max(MAX_QTY_PER_ITEM);

// Note: no price, title or image – the server looks those up.
export const addToCartBody = z.object({ productId: objectId, qty: qty.default(1) });
export const decreaseBody = z.object({ productId: objectId, qty: qty.default(1) });
export const removeParams = z.object({ productId: objectId });
