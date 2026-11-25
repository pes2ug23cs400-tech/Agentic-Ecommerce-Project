import mongoose from "mongoose";

export const ORDER_STATUS = [
  "created", // Razorpay order exists, not paid yet
  "processing", // payment confirmed, finalising (stock + cart) – transient
  "paid",
  "shipped",
  "delivered",
  "cancelled",
  "failed",
  "refund_pending", // paid but could not be fulfilled; refund must be completed
  "refunded",
];

const itemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    title: { type: String, required: true },
    imgSrc: { type: String },
    unitPrice: { type: Number, required: true }, // rupees, snapshot at checkout
    qty: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const shippingSchema = new mongoose.Schema(
  {
    fullName: String,
    address: String,
    phoneNumber: String,
    city: String,
    state: String,
    country: String,
    pincode: String,
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    items: { type: [itemSchema], validate: (v) => v.length > 0 },
    amountPaise: { type: Number, required: true, min: 100, validate: Number.isInteger },
    currency: { type: String, default: "INR" },
    status: { type: String, enum: ORDER_STATUS, default: "created", index: true },
    shippingAddress: shippingSchema,
    razorpay: {
      orderId: { type: String },
      paymentId: { type: String },
      signature: { type: String },
    },
    paidAt: Date,
    processingAt: Date,
    stockDeducted: { type: Boolean, default: false },
    refundId: String,
    statusNote: String,
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: false,
      transform: (_doc, ret) => {
        if (ret.razorpay) delete ret.razorpay.signature; // never leak it
        ret.amount = ret.amountPaise / 100;
        delete ret.__v;
        return ret;
      },
    },
  }
);

orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ "razorpay.orderId": 1 }, { unique: true, partialFilterExpression: { "razorpay.orderId": { $type: "string" } } });
orderSchema.index({ "razorpay.paymentId": 1 }, { unique: true, partialFilterExpression: { "razorpay.paymentId": { $type: "string" } } });

export const Order = mongoose.models.Order || mongoose.model("Order", orderSchema);
