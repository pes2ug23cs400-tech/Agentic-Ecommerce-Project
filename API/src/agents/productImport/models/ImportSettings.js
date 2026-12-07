import mongoose from "mongoose";

/** Single document (key "default"): automation switches that admins can change without redeploying. */
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: "default", unique: true },
    automationEnabled: { type: Boolean, default: false },
    paused: { type: Boolean, default: false },
    schedule: String,
    categories: { type: [String], default: [] }, // empty = all source categories
    perRunLimit: { type: Number, default: 30, min: 1, max: 500 },
  },
  { timestamps: true }
);
export const ImportSettings = mongoose.models.ImportSettings || mongoose.model("ImportSettings", settingsSchema);
