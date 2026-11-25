import crypto from "node:crypto";
import { env } from "../config/env.js";
import { withTransaction } from "../config/db.js";
import { logger } from "../config/logger.js";
import { getRazorpay } from "../config/razorpay.js";
import { Address } from "../models/Address.js";
import { Cart } from "../models/Cart.js";
import { Order } from "../models/Order.js";
import { Product } from "../models/Product.js";
import { AppError, notFound } from "../utils/AppError.js";
import { buildQuote } from "./cart.service.js";

const hmac = (secret, data) => crypto.createHmac("sha256", secret).update(data).digest("hex");
const safeEqual = (a, b) => {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b ?? ""));
  return A.length === B.length && crypto.timingSafeEqual(A, B);
};

/** Razorpay Checkout signature: HMAC_SHA256(order_id|payment_id, key_secret). */
export const verifyCheckoutSignature = (orderId, paymentId, signature) =>
  safeEqual(hmac(env.RAZORPAY_KEY_SECRET, `${orderId}|${paymentId}`), signature);

/** Webhook signature: HMAC_SHA256(raw request body, webhook_secret). */
export const verifyWebhookSignature = (rawBody, signature) =>
  !!env.RAZORPAY_WEBHOOK_SECRET && safeEqual(hmac(env.RAZORPAY_WEBHOOK_SECRET, rawBody), signature);

const gatewayError = (err, action) => {
  logger.error({ err: { message: err?.message, status: err?.statusCode, detail: err?.error?.description } }, `Razorpay ${action} failed`);
  return new AppError(502, "Payment gateway is unavailable. Please try again.", { code: "GATEWAY_ERROR" });
};

/** Creates a local order (price computed on the server) and the matching Razorpay order. */
export async function createCheckout(user, addressId) {
  const address = await Address.findOne({ _id: addressId, userId: user._id });
  if (!address) throw notFound("Shipping address not found");

  const { lines, amountPaise } = await buildQuote(user._id);
  if (amountPaise < 100) throw new AppError(400, "Order total is below the minimum payable amount");

  let rzp;
  try {
    rzp = await getRazorpay().orders.create({
      amount: amountPaise,
      currency: "INR",
      receipt: `rcpt_${Date.now().toString(36)}_${String(user._id).slice(-8)}`,
      payment_capture: 1,
      notes: { userId: String(user._id) },
    });
  } catch (err) {
    throw gatewayError(err, "order creation");
  }

  const order = await Order.create({
    user: user._id,
    items: lines.map((l) => ({ productId: l.productId, title: l.title, imgSrc: l.imgSrc, unitPrice: l.price, qty: l.qty })),
    amountPaise,
    shippingAddress: {
      fullName: address.fullName,
      address: address.address,
      phoneNumber: address.phoneNumber,
      city: address.city,
      state: address.state,
      country: address.country,
      pincode: address.pincode,
    },
    razorpay: { orderId: rzp.id },
  });
  return { order, rzp };
}

class StockError extends Error {}

async function attemptRefund(order, paymentId) {
  try {
    const refund = await getRazorpay().payments.refund(paymentId, {
      amount: order.amountPaise,
      speed: "normal",
      notes: { orderId: String(order._id) },
    });
    return refund?.id ?? null;
  } catch (err) {
    logger.error({ orderId: String(order._id), err: { message: err?.message } }, "Refund failed – manual action required");
    return null;
  }
}

/**
 * Idempotent: called by both /verify-payment and the webhook. Exactly one caller wins the
 * atomic claim; it then deducts stock, marks the order paid and empties the cart.
 * If stock ran out between checkout and payment, the money is refunded automatically.
 */
export async function finalizeOrder(orderId, { paymentId, signature }) {
  const staleBefore = new Date(Date.now() - 60_000);
  const claimed = await Order.findOneAndUpdate(
    {
      _id: orderId,
      $or: [{ status: "created" }, { status: "processing", processingAt: { $lt: staleBefore } }],
    },
    { $set: { status: "processing", processingAt: new Date() } },
    { new: true }
  );

  if (!claimed) {
    const current = await Order.findById(orderId);
    if (!current) throw notFound("Order not found");
    if (current.status === "processing") return { order: current, outcome: "pending" };
    if (["paid", "shipped", "delivered"].includes(current.status)) return { order: current, outcome: "already_paid" };
    if (["refunded", "refund_pending"].includes(current.status)) return { order: current, outcome: current.status };
    throw new AppError(409, `Order is ${current.status} and cannot be paid`);
  }

  const deducted = [];
  try {
    await withTransaction(async (session) => {
      for (const item of claimed.items) {
        const res = await Product.updateOne(
          { _id: item.productId, qty: { $gte: item.qty } },
          { $inc: { qty: -item.qty } },
          { session }
        );
        if (res.modifiedCount !== 1) throw new StockError(item.title);
        deducted.push(item);
      }
      await Order.updateOne(
        { _id: claimed._id },
        {
          $set: {
            status: "paid",
            paidAt: new Date(),
            stockDeducted: true,
            "razorpay.paymentId": paymentId,
            ...(signature ? { "razorpay.signature": signature } : {}),
          },
        },
        { session }
      );
      await Cart.updateOne({ userId: claimed.user }, { $set: { items: [] } }, { session });
    });
  } catch (err) {
    // Without transactions we must undo partial stock deductions ourselves.
    if (!env.useTransactions) {
      for (const it of deducted) await Product.updateOne({ _id: it.productId }, { $inc: { qty: it.qty } });
    }
    if (!(err instanceof StockError)) {
      // Unknown failure: release the claim so the webhook / a retry can finish the job.
      await Order.updateOne({ _id: claimed._id, status: "processing" }, { $set: { status: "created" } });
      throw err;
    }
    const refundId = await attemptRefund(claimed, paymentId);
    await Order.updateOne(
      { _id: claimed._id },
      {
        $set: {
          status: refundId ? "refunded" : "refund_pending",
          "razorpay.paymentId": paymentId,
          ...(refundId ? { refundId } : {}),
          statusNote: `"${err.message}" sold out before payment completed`,
        },
      }
    );
    const order = await Order.findById(claimed._id);
    return { order, outcome: refundId ? "refunded" : "refund_pending" };
  }

  return { order: await Order.findById(claimed._id), outcome: "paid" };
}

const TRANSITIONS = {
  paid: ["shipped", "cancelled"],
  shipped: ["delivered", "cancelled"],
  refund_pending: ["refunded"],
};

/** Admin status change with a strict state machine; cancelling restocks and refunds. */
export async function changeOrderStatus(orderId, next) {
  const order = await Order.findById(orderId);
  if (!order) throw notFound("Order not found");
  const allowed = TRANSITIONS[order.status] ?? [];
  if (!allowed.includes(next)) {
    throw new AppError(409, `Cannot change an order from "${order.status}" to "${next}"`, { code: "BAD_TRANSITION" });
  }

  const claimed = await Order.findOneAndUpdate({ _id: orderId, status: order.status }, { $set: { status: next } }, { new: true });
  if (!claimed) throw new AppError(409, "Order was changed by someone else. Reload and retry.");

  if (next === "cancelled") {
    if (claimed.stockDeducted) {
      for (const it of claimed.items) await Product.updateOne({ _id: it.productId }, { $inc: { qty: it.qty } });
    }
    if (claimed.razorpay?.paymentId) {
      const refundId = await attemptRefund(claimed, claimed.razorpay.paymentId);
      await Order.updateOne(
        { _id: orderId },
        refundId
          ? { $set: { refundId, statusNote: "Cancelled and refunded" } }
          : { $set: { status: "refund_pending", statusNote: "Cancelled – refund could not be issued automatically" } }
      );
    }
  }
  return Order.findById(orderId);
}
