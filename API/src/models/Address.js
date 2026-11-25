import mongoose from "mongoose";

const req = (max) => ({ type: String, required: true, trim: true, maxlength: max });

const addressSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    fullName: req(80),
    address: req(300),
    phoneNumber: req(20),
    city: req(60),
    state: req(60),
    country: req(60),
    pincode: req(12),
    isDefault: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const Address = mongoose.models.Address || mongoose.model("Address", addressSchema);
