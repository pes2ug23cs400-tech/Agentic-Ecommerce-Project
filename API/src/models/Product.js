import mongoose from "mongoose";

const productSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    price: { type: Number, required: true, min: 0, max: 10_000_000 }, // rupees
    category: { type: String, required: true, trim: true, maxlength: 40, index: true },
    // Units in stock (field name kept from v1).
    qty: {
      type: Number,
      required: true,
      min: [0, "Stock cannot be negative"],
      validate: { validator: Number.isInteger, message: "Stock must be a whole number" },
    },
    imgSrc: { type: String, required: true, trim: true, maxlength: 2048 },
    // Optional structured specifications (used by the AI assistant to compare products).
    specs: {
      type: [new mongoose.Schema({ key: { type: String, trim: true, maxlength: 40 }, value: { type: String, trim: true, maxlength: 200 } }, { _id: false })],
      default: undefined,
      validate: { validator: (v) => !v || v.length <= 20, message: "At most 20 specifications" },
    },
    // Optional catalog fields (used by the Product Import Agent; existing products simply don't have them).
    brand: { type: String, trim: true, maxlength: 60 },
    tags: { type: [String], default: undefined },
    sku: { type: String, trim: true, maxlength: 80 },
    gtin: { type: String, trim: true, maxlength: 20 },
    // Set only for imported products: "<source>:<sourceId>". Unique => the same external product can never be imported twice.
    importKey: { type: String, trim: true, maxlength: 200 },
    importMeta: { type: mongoose.Schema.Types.Mixed },
    // Soft delete keeps old orders and carts consistent.
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

productSchema.index({ isActive: 1, createdAt: -1 });
productSchema.index({ isActive: 1, price: 1 });
productSchema.index({ importKey: 1 }, { unique: true, partialFilterExpression: { importKey: { $type: "string" } } });
productSchema.index({ sku: 1 }, { sparse: true });
productSchema.index({ gtin: 1 }, { sparse: true });

export const Product = mongoose.models.Product || mongoose.model("Product", productSchema);
