import { Order } from "../models/Order.js";
import { pageMeta, pageParams } from "../utils/pagination.js";

/** Placed orders of one customer (unpaid "created" orders are not real orders yet). Always owner-scoped. */
export async function listUserOrders(userId, { page = 1, limit = 10, maxLimit = 50 } = {}) {
  const { page: p, limit: l, skip } = pageParams({ page, limit }, maxLimit);
  const filter = { user: userId, status: { $ne: "created" } };
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1 }).skip(skip).limit(l),
    Order.countDocuments(filter),
  ]);
  return { orders, ...pageMeta(p, l, total) };
}

/** One order, only if it belongs to the customer. */
export const findUserOrder = (userId, orderId) => Order.findOne({ _id: orderId, user: userId });
