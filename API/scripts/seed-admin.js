// Creates (or promotes) the admin from ADMIN_EMAIL / ADMIN_PASSWORD. Safe to run repeatedly.
import bcrypt from "bcryptjs";
import { env } from "../src/config/env.js";
import { User } from "../src/models/User.js";
import { password as passwordRule } from "../src/validators/user.js";
import { run } from "./_db.js";

await run(async () => {
  const email = process.env.ADMIN_EMAIL?.toLowerCase().trim();
  const pwd = process.env.ADMIN_PASSWORD;
  if (!email || !pwd) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD");
  passwordRule.parse(pwd);

  const hash = await bcrypt.hash(pwd, env.BCRYPT_ROUNDS);
  const existing = await User.findOne({ email });
  if (existing) {
    existing.role = "admin";
    existing.password = hash;
    await existing.save();
    console.log(`Updated existing user ${email} -> admin (password reset)`);
  } else {
    await User.create({ name: process.env.ADMIN_NAME || "Admin", email, password: hash, role: "admin" });
    console.log(`Created admin ${email}`);
  }
});
