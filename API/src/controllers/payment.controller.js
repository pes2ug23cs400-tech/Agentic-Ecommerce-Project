import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { Order } from "../models/Order.js";
import {
  changeOrderStatus,
  createCheckout,
  finalizeOrder,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from "../services/payment.service.js";
import { AppError, badRequest, notFound } from "../utils/AppError.js";
import { pageMeta, pageParams } from "../utils/pagination.js";

/** Step 1 – the server prices the cart and creates the Razorpay order. */
export const checkout = async (req, res) => {
  const { order, rzp } = await createCheckout(req.user, req.body.addressId);
  res.status(201).json({
    success: true,
    orderId: String(order._id),
    razorpayOrderId: rzp.id,
    amount: order.amountPaise / 100,
    amountPaise: order.amountPaise,
    currency: order.currency,
    keyId: env.RAZORPAY_KEY_ID, // public key id only
    prefill: { name: req.user.name, email: req.user.email, contact: order.shippingAddress?.phoneNumber },
  });
};

/** Step 2 – prove the payment is real (HMAC) and complete the order. */
export const verifyPayment = async (req, res) => {
  const { razorpay_order_id: rzpOrderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body;

  if (!verifyCheckoutSignature(rzpOrderId, paymentId, signature)) {
    logger.warn({ userId: String(req.user._id), rzpOrderId }, "Invalid payment signature");
    throw badRequest("Payment verification failed", { code: "INVALID_SIGNATURE" });
  }

  // The order must belong to the logged-in user.
  const order = await Order.findOne({ "razorpay.orderId": rzpOrderId, user: req.user._id });
  if (!order) throw notFound("Order not found");

  const { order: done, outcome } = await finalizeOrder(order._id, { paymentId, signature });

  if (outcome === "pending") {
    return res.status(202).json({ success: true, message: "Payment received, finishing your order", order: done });
  }
  if (outcome === "refunded" || outcome === "refund_pending") {
    return res.status(409).json({
      success: false,
      code: "OUT_OF_STOCK_REFUND",
      message:
        outcome === "refunded"
          ? "Some items sold out while you were paying. Your payment has been refunded."
          : "Some items sold out while you were paying. A refund is being processed.",
      order: done,
    });
  }
  res.json({ success: true, message: "Payment verified", order: done });
};

/** Razorpay -> server. Source of truth if the browser closes before verify-payment runs. */
export const webhook = async (req, res) => {
  const signature = req.get("x-razorpay-signature");
  const raw = req.body; // Buffer (express.raw)
  if (!Buffer.isBuffer(raw) || !signature || !verifyWebhookSignature(raw, signature)) {
    logger.warn("Webhook rejected: bad signature");
    throw badRequest("Invalid webhook signature");
  }

  let event;
  try {
    event = JSON.parse(raw.toString("utf8"));
  } catch {
    throw badRequest("Malformed payload");
  }

  const payment = event?.payload?.payment?.entity;
  if (["payment.captured", "order.paid"].includes(event.event) && payment) {
    const order = await Order.findOne({ "razorpay.orderId": payment.order_id });
    if (!order) {
      logger.warn({ rzpOrderId: payment.order_id }, "Webhook for unknown order");
      return res.json({ success: true, ignored: true });
    }
    if (payment.amount !== order.amountPaise || payment.currency !== order.currency) {
      logger.error({ orderId: String(order._id), got: payment.amount, expected: order.amountPaise }, "Webhook amount mismatch");
      return res.json({ success: true, ignored: true });
    }
    const { outcome } = await finalizeOrder(order._id, { paymentId: payment.id });
    logger.info({ orderId: String(order._id), outcome }, "Webhook processed");
  } else if (event.event === "payment.failed" && payment?.order_id) {
    // The customer may retry inside the same Razorpay order, so we only leave a note.
    await Order.updateOne(
      { "razorpay.orderId": payment.order_id, status: "created" },
      { $set: { statusNote: `Last payment attempt failed: ${payment.error_description || "unknown reason"}` } }
    );
  }
  res.json({ success: true });
};

export const userOrder = async (req, res) => {
  const { page, limit, skip } = pageParams(req.valid.query, 50);
  const filter = { user: req.user._id, status: { $ne: "created" } };
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Order.countDocuments(filter),
  ]);
  res.json({ success: true, orders, ...pageMeta(page, limit, total) });
};

export const getOrder = async (req, res) => {
  const order = await Order.findOne({ _id: req.valid.params.id, user: req.user._id });
  if (!order) throw notFound("Order not found");
  res.json({ success: true, order });
};

// ---- admin ----
export const allOrders = async (req, res) => {
  const { status, ...paging } = req.valid.query;
  const { page, limit, skip } = pageParams(paging);
  const filter = status ? { status } : { status: { $ne: "created" } };
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Order.countDocuments(filter),
  ]);
  res.json({ success: true, orders, ...pageMeta(page, limit, total) });
};

export const updateOrderStatus = async (req, res) => {
  const order = await changeOrderStatus(req.valid.params.id, req.body.status);
  if (!order) throw new AppError(404, "Order not found");
  res.json({ success: true, message: "Order updated", order });
};
