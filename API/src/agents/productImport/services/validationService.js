import { env } from "../../../config/env.js";
import { hostAllowed } from "../utils/http.js";

const MAX_PRICE = 10_000_000;
export const R = {
  NO_SOURCE_ID: "Missing product identifier",
  NO_TITLE: "Missing or too short title",
  NO_DESCRIPTION: "Missing or too short description (the agent does not invent descriptions)",
  NO_CATEGORY: "Missing category",
  BAD_PRICE: "Missing, zero, negative or absurd price",
  NO_IMAGE: "No usable image URL",
  IMAGE_NOT_PERMITTED: "Image usage rights are not confirmed for this source",
  IMAGE_HOST_BLOCKED: "Image is not on an allowed https host",
  NO_STOCK_DATA: "Source did not provide a stock quantity (the agent does not invent stock)",
  UNAVAILABLE: "Supplier reports the product as unavailable / out of stock",
  BAD_SKU: "Invalid SKU",
  BAD_GTIN: "Invalid GTIN (must be 8-14 digits)",
};

export const toInr = ({ amount, currency }) => {
  const rate = currency === "USD" ? env.agent.usdToInr : 1;
  const v = Number(amount) * rate * (1 + env.agent.markupPct / 100);
  return Math.round(v * 100) / 100;
};

/** Pure checks on a normalized candidate. Returns {ok, reasons[], price, imgSrc, extraImages, qty}. */
export function validateCandidate(c) {
  const reasons = [];
  if (!c.sourceId) reasons.push("NO_SOURCE_ID");
  if (!c.title || c.title.length < 2) reasons.push("NO_TITLE");
  if (!c.description || c.description.length < 5) reasons.push("NO_DESCRIPTION");
  if (!c.category) reasons.push("NO_CATEGORY");

  const base = Number(c.price?.amount);
  const price = Number.isFinite(base) && base > 0 ? toInr(c.price) : NaN;
  if (!(price > 0) || price > MAX_PRICE) reasons.push("BAD_PRICE");

  const images = (c.images ?? []).filter((u) => typeof u === "string" && u);
  if (!images.length) reasons.push("NO_IMAGE");
  else if (!c.imageRights) reasons.push("IMAGE_NOT_PERMITTED");
  else if (!images.some(hostAllowed)) reasons.push("IMAGE_HOST_BLOCKED");

  if (c.stock === null || c.stock === undefined) reasons.push("NO_STOCK_DATA");
  else if (c.availability === "out_of_stock" || c.stock <= 0) reasons.push("UNAVAILABLE");

  if (c.sku && !/^[\w.\-/ ]{1,80}$/.test(c.sku)) reasons.push("BAD_SKU");
  if (c.gtin && !/^\d{8,14}$/.test(c.gtin)) reasons.push("BAD_GTIN");

  const good = images.filter(hostAllowed);
  return {
    ok: reasons.length === 0,
    reasons,
    price,
    imgSrc: good[0],
    extraImages: good.slice(1, 6),
    qty: c.stock > 0 ? Math.min(c.stock, env.agent.stockCap) : 0,
  };
}
