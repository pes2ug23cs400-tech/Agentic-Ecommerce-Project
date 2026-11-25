// Usage: node scripts/reset-password.js user@example.com   (password is read from NEW_PASSWORD or prompted)
import readline from "node:readline/promises";
import bcrypt from "bcryptjs";
import { env } from "../src/config/env.js";
import { RefreshToken } from "../src/models/RefreshToken.js";
import { User } from "../src/models/User.js";
import { password as passwordRule } from "../src/validators/user.js";
import { run } from "./_db.js";

const email = process.argv[2]?.toLowerCase();
if (!email) {
  console.error("Usage: node scripts/reset-password.js email@example.com");
  process.exit(1);
}
let pwd = process.env.NEW_PASSWORD;
if (!pwd) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  pwd = await rl.question("New password: ");
  rl.close();
}
passwordRule.parse(pwd);

await run(async () => {
  const user = await User.findOne({ email }).select("+password");
  if (!user) throw new Error("User not found");
  user.password = await bcrypt.hash(pwd, env.BCRYPT_ROUNDS);
  await user.save();
  await RefreshToken.deleteMany({ user: user._id });
  console.log(`Password reset for ${email} (role: ${user.role}); all sessions revoked`);
});
