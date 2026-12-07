import mongoose from "mongoose";

/** One external product seen by one job, with the decision taken and why (audit trail). */
const itemSchema = new mongoose.Schema(
  {
    job: { type: mongoose.Schema.Types.ObjectId, ref: "ImportJob", required: true, index: true },
    source: { type: String, required: true },
    sourceId: { type: String, required: true },
    status: { type: String, enum: ["imported", "updated", "duplicate", "rejected", "failed"], required: true, index: true },
    reasons: { type: [String], default: [] },
    title: { type: String, maxlength: 200 },
    category: { type: String, maxlength: 60 },
    price: Number,
    productId: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
    duplicateOf: { type: mongoose.Schema.Types.ObjectId, ref: "Product" },
    ai: { used: Boolean, fallback: Boolean, note: String },
    error: String,
  },
  { timestamps: true }
);
itemSchema.index({ status: 1, createdAt: -1 });
itemSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });

export const ImportItem = mongoose.models.ImportItem || mongoose.model("ImportItem", itemSchema);
