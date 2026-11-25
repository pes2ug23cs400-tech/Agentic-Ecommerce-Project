const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
export const money = (n) => inr.format(Number(n) || 0);
export const dateTime = (d) =>
  d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
export const PLACEHOLDER = "/product-placeholder.svg";
export const onImgError = (e) => {
  if (!e.currentTarget.src.endsWith(PLACEHOLDER)) e.currentTarget.src = PLACEHOLDER;
};
export const STATUS_LABEL = {
  created: "Awaiting payment",
  processing: "Processing payment",
  paid: "Paid",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
  failed: "Failed",
  refund_pending: "Refund pending",
  refunded: "Refunded",
};
export const STATUS_BADGE = {
  created: "secondary",
  processing: "info",
  paid: "primary",
  shipped: "info",
  delivered: "success",
  cancelled: "danger",
  failed: "danger",
  refund_pending: "warning",
  refunded: "warning",
};
