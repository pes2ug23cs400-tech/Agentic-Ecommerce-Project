import "./setup.js";
import crypto from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../../src/app.js";
import { setRazorpayClient } from "../../src/config/razorpay.js";
import * as models from "../../src/models/index.js";
import { installFakeDb, resetFakeDb } from "./fakeDriver.js";

export { models, request };
export const app = createApp();
const real = !!process.env.MONGO_TEST_URI;

export async function startDb() {
  if (real) await mongoose.connect(process.env.MONGO_TEST_URI);
  else installFakeDb();
}
export async function stopDb() {
  if (real) await mongoose.disconnect();
}
export async function resetDb() {
  if (real) await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
  else resetFakeDb();
}

/** Fake Razorpay gateway recording calls. */
export function fakeGateway({ failRefund = false, failCreate = false } = {}) {
  const calls = { orders: [], refunds: [] };
  const client = {
    orders: {
      create: async (o) => {
        if (failCreate) throw Object.assign(new Error("down"), { statusCode: 500 });
        calls.orders.push(o);
        return { id: `order_${crypto.randomBytes(6).toString("hex")}`, ...o };
      },
    },
    payments: {
      refund: async (paymentId, body) => {
        if (failRefund) throw new Error("refund boom");
        calls.refunds.push({ paymentId, ...body });
        return { id: `rfnd_${calls.refunds.length}` };
      },
    },
  };
  setRazorpayClient(client);
  return calls;
}

export const sign = (orderId, paymentId, secret = process.env.RAZORPAY_KEY_SECRET) =>
  crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
export const webhookSig = (raw, secret = process.env.RAZORPAY_WEBHOOK_SECRET) =>
  crypto.createHmac("sha256", secret).update(raw).digest("hex");

// ---- data helpers ----
export const PASSWORD = "Passw0rdOK";
export async function makeUser({ email = "user@example.com", name = "Test User", role = "user" } = {}) {
  const bcrypt = (await import("bcryptjs")).default;
  return models.User.create({ name, email, role, password: await bcrypt.hash(PASSWORD, 4) });
}
export async function login(email = "user@example.com", password = PASSWORD) {
  const res = await request(app).post("/api/user/login").send({ email, password });
  return { res, token: res.body.accessToken, cookies: res.headers["set-cookie"] };
}
export const auth = (token) => ({ Authorization: `Bearer ${token}` });
export async function makeProduct(over = {}) {
  return models.Product.create({
    title: "Test Phone",
    description: "A very good phone",
    price: 100,
    category: "mobiles",
    qty: 5,
    imgSrc: "https://example.com/p.png",
    ...over,
  });
}
export async function makeAddress(userId) {
  return models.Address.create({
    userId,
    fullName: "Test User",
    address: "12 Main Street",
    phoneNumber: "9876543210",
    city: "Pune",
    state: "MH",
    country: "India",
    pincode: "411001",
    isDefault: true,
  });
}
