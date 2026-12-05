import { z } from "zod";
import { paginationQuery } from "./common.js";

const url = z
  .string()
  .trim()
  .max(2048)
  .url("Image must be a valid URL")
  .refine((u) => /^https?:\/\//i.test(u), "Image URL must start with http(s)://");

const specs = z
  .array(z.object({ key: z.string().trim().min(1).max(40), value: z.string().trim().min(1).max(200) }))
  .max(20, "At most 20 specifications");

export const productBody = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().min(5, "Description is too short").max(2000),
  price: z.coerce.number().min(0).max(10_000_000),
  category: z.string().trim().min(2).max(40),
  qty: z.coerce.number().int("Stock must be a whole number").min(0),
  imgSrc: url,
  specs: specs.optional(),
});
export const productUpdateBody = productBody
  .partial()
  .extend({ isActive: z.boolean().optional() })
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update" });

const bool = z.enum(["true", "false"]).transform((v) => v === "true");
export const productListQuery = z.object({
  ...paginationQuery,
  limit: z.coerce.number().int().min(1).max(60).default(12),
  search: z.string().trim().max(80).optional(),
  category: z.string().trim().max(40).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  inStock: bool.optional(),
  sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
});
export const adminProductListQuery = z.object({
  ...paginationQuery,
  search: z.string().trim().max(80).optional(),
});
