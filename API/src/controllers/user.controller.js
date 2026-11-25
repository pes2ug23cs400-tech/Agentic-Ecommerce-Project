import bcrypt from "bcryptjs";
import { env } from "../config/env.js";
import { Address } from "../models/Address.js";
import { Cart } from "../models/Cart.js";
import { RefreshToken } from "../models/RefreshToken.js";
import { User } from "../models/User.js";
import { startSession, rotateSession, endSession, revokeAllSessions } from "../services/token.service.js";
import { AppError, conflict, notFound, unauthorized } from "../utils/AppError.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { pageMeta, pageParams } from "../utils/pagination.js";

// Used so a login for an unknown email takes as long as one for a real user (no user enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 4);

export const register = async (req, res) => {
  const { name, email, password } = req.body;
  if (await User.exists({ email })) throw conflict("An account with this email already exists");
  // New accounts are ALWAYS regular users. Admins are created with `npm run seed:admin`.
  const user = await User.create({ name, email, password: await bcrypt.hash(password, env.BCRYPT_ROUNDS), role: "user" });
  res.status(201).json({ success: true, message: "Account created", user });
};

export const login = async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select("+password");
  const ok = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
  if (!user || !ok) throw unauthorized("Invalid email or password", { code: "BAD_CREDENTIALS" });
  const accessToken = await startSession(req, res, user);
  res.json({ success: true, message: `Welcome ${user.name}`, accessToken, user });
};

export const refresh = async (req, res) => {
  const { user, accessToken } = await rotateSession(req, res);
  res.json({ success: true, accessToken, user });
};

export const logout = async (req, res) => {
  await endSession(req, res);
  res.json({ success: true, message: "Logged out" });
};

export const profile = (req, res) => res.json({ success: true, user: req.user });

export const updateProfile = async (req, res) => {
  const { name, email, newPassword, currentPassword } = req.body;
  const user = await User.findById(req.user._id).select("+password");

  if (email || newPassword) {
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      throw new AppError(400, "Current password is incorrect", { code: "BAD_CURRENT_PASSWORD" });
    }
  }
  if (email && email !== user.email) {
    if (await User.exists({ email, _id: { $ne: user._id } })) throw conflict("Email already in use");
    user.email = email;
  }
  if (name) user.name = name;
  if (newPassword) user.password = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
  await user.save();

  if (newPassword) await revokeAllSessions(user._id); // force re-login everywhere
  res.json({ success: true, message: "Profile updated", user, ...(newPassword ? { reauth: true } : {}) });
};

async function purgeUser(userId) {
  await Promise.all([
    Cart.deleteMany({ userId }),
    Address.deleteMany({ userId }),
    RefreshToken.deleteMany({ user: userId }),
    User.deleteOne({ _id: userId }),
  ]);
}

const adminCount = () => User.countDocuments({ role: "admin" });

export const deleteProfile = async (req, res) => {
  const user = await User.findById(req.user._id).select("+password");
  if (!(await bcrypt.compare(req.body.password, user.password))) throw new AppError(400, "Password is incorrect");
  if (user.role === "admin" && (await adminCount()) <= 1) throw conflict("You are the only admin and cannot delete your account");
  await purgeUser(user._id); // order history is kept for accounting
  await endSession(req, res);
  res.json({ success: true, message: "Account deleted" });
};

// ---- admin ----
export const listUsers = async (req, res) => {
  const { search, ...paging } = req.valid.query;
  const { page, limit, skip } = pageParams(paging);
  const filter = search
    ? { $or: [{ name: new RegExp(escapeRegex(search), "i") }, { email: new RegExp(escapeRegex(search), "i") }] }
    : {};
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  res.json({ success: true, users, ...pageMeta(page, limit, total) });
};

export const adminUpdateUser = async (req, res) => {
  const { id } = req.valid.params;
  const user = await User.findById(id);
  if (!user) throw notFound("User not found");
  const { name, email, role } = req.body;

  if (role && role !== user.role) {
    if (String(user._id) === String(req.user._id)) throw conflict("You cannot change your own role");
    if (user.role === "admin" && (await adminCount()) <= 1) throw conflict("At least one admin must remain");
    user.role = role;
  }
  if (email && email !== user.email) {
    if (await User.exists({ email, _id: { $ne: user._id } })) throw conflict("Email already in use");
    user.email = email;
  }
  if (name) user.name = name;
  await user.save();
  res.json({ success: true, message: "User updated", user });
};

export const adminDeleteUser = async (req, res) => {
  const { id } = req.valid.params;
  if (id === String(req.user._id)) throw conflict("You cannot delete your own admin account");
  const user = await User.findById(id);
  if (!user) throw notFound("User not found");
  if (user.role === "admin" && (await adminCount()) <= 1) throw conflict("At least one admin must remain");
  await purgeUser(user._id);
  res.json({ success: true, message: "User deleted" });
};
