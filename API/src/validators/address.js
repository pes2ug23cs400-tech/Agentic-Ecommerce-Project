import { z } from "zod";

const text = (min, max) => z.string().trim().min(min).max(max);
export const addressBody = z.object({
  fullName: text(2, 80),
  address: text(5, 300),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^\+?[\d\s-]{7,16}$/, "Enter a valid phone number"),
  city: text(2, 60),
  state: text(2, 60),
  country: text(2, 60),
  pincode: z.coerce
    .string()
    .trim()
    .regex(/^[A-Za-z0-9 -]{3,12}$/, "Enter a valid postal code"),
  isDefault: z.boolean().optional(),
});
export const addressUpdateBody = addressBody
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update" });
