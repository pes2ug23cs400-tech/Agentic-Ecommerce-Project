// One-off migration from the v1 data model. Usage: node scripts/migrate-v2.js [--dry-run]
//   users     : lowercase emails, ensure role
//   products  : isActive=true where missing
//   carts     : drop client-supplied price/title/imgSrc (only productId + qty are kept)
//   payments  : copy into the new `orders` collection (v1 `payments` is left untouched)
import mongoose from "mongoose";
import { Order } from "../src/models/Order.js";
import { run } from "./_db.js";

const dry = process.argv.includes("--dry-run");
const say = (m) => console.log(`${dry ? "[dry-run] " : ""}${m}`);

await run(async () => {
  const db = mongoose.connection.db;

  const users = db.collection("users");
  for (const u of await users.find({}).toArray()) {
    const set = {};
    if (u.email && u.email !== u.email.toLowerCase().trim()) set.email = u.email.toLowerCase().trim();
    if (!u.role) set.role = "user";
    if (Object.keys(set).length) {
      say(`user ${u._id}: ${JSON.stringify(set)}`);
      if (!dry) await users.updateOne({ _id: u._id }, { $set: set });
    }
  }

  const prod = db.collection("products");
  const p = await prod.countDocuments({ isActive: { $exists: false } });
  say(`products missing isActive: ${p}`);
  if (!dry) await prod.updateMany({ isActive: { $exists: false } }, { $set: { isActive: true } });

  const carts = db.collection("carts");
  let cc = 0;
  for (const c of await carts.find({}).toArray()) {
    const items = (c.items || []).map((i) => ({ productId: i.productId, qty: Math.max(1, Math.min(10, Math.trunc(i.qty) || 1)) }));
    cc++;
    if (!dry) await carts.updateOne({ _id: c._id }, { $set: { items } });
  }
  say(`carts normalised: ${cc}`);

  const STATUS = { delivered: "delivered", shipped: "shipped", cancelled: "cancelled" };
  let oc = 0;
  for (const pay of await db.collection("payments").find({ payStatus: "success" }).toArray()) {
    if (await Order.exists({ "razorpay.orderId": pay.orderId })) continue;
    const items = (pay.orderItems || []).map((i) => ({
      productId: i.productId,
      title: i.title,
      imgSrc: i.imgSrc,
      unitPrice: i.qty ? i.price / i.qty : i.price, // v1 stored the LINE total in price
      qty: i.qty,
    }));
    const doc = {
      user: pay.userId,
      items,
      amountPaise: Math.round(Number(pay.amount) * 100),
      status: STATUS[String(pay.fulfillmentStatus || "").toLowerCase()] || "paid",
      shippingAddress: pay.userShipping,
      razorpay: { orderId: pay.orderId, paymentId: pay.paymentId },
      paidAt: pay.orderDate,
      stockDeducted: false, // v1 never decremented stock
      statusNote: "Migrated from v1",
    };
    oc++;
    if (!dry) await Order.create(doc);
  }
  say(`orders migrated: ${oc}`);
});
