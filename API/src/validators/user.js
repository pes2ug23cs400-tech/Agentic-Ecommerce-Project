import { z } from "zod";
import { objectId, paginationQuery } from "./common.js";

const name = z.string().trim().min(2, "Name must be at least 2 characters").max(60);
const email = z.string().trim().toLowerCase().email("Enter a valid email").max(254);
export const password = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be at most 72 characters")
  .regex(/[A-Za-z]/, "Password must contain a letter")
  .regex(/\d/, "Password must contain a number");

export const registerBody = z.object({ name, email, password });
export const loginBody = z.object({ email, password: z.string().min(1, "Password is required").max(72) });

export const updateProfileBody = z
  .object({
    name: name.optional(),
    email: email.optional(),
    newPassword: password.optional(),
    currentPassword: z.string().max(72).optional(),
  })
  .refine((v) => v.name || v.email || v.newPassword, { message: "Provide a name, email or new password" })
  .refine((v) => !(v.email || v.newPassword) || !!v.currentPassword, {
    message: "Current password is required to change email or password",
    path: ["currentPassword"],
  });

export const deleteProfileBody = z.object({ password: z.string().min(1, "Password is required").max(72) });

export const adminUsersQuery = z.object({ ...paginationQuery, search: z.string().trim().max(80).optional() });
export const adminUpdateUserBody = z
  .object({ name: name.optional(), email: email.optional(), role: z.enum(["user", "admin"]).optional() })
  .refine((v) => Object.keys(v).length > 0, { message: "Nothing to update" });
export { objectId };
