import { Address } from "../models/Address.js";
import { AppError, notFound } from "../utils/AppError.js";

const MAX_ADDRESSES = 10;

export const addAddress = async (req, res) => {
  const userId = req.user._id;
  if ((await Address.countDocuments({ userId })) >= MAX_ADDRESSES) {
    throw new AppError(409, `You can save at most ${MAX_ADDRESSES} addresses`);
  }
  const first = (await Address.countDocuments({ userId })) === 0;
  const isDefault = req.body.isDefault || first;
  if (isDefault) await Address.updateMany({ userId }, { $set: { isDefault: false } });
  const userAddress = await Address.create({ ...req.body, userId, isDefault });
  res.status(201).json({ success: true, message: "Address saved", address: userAddress, userAddress });
};

export const getAddress = async (req, res) => {
  const addresses = await Address.find({ userId: req.user._id }).sort({ isDefault: -1, createdAt: -1 });
  res.json({ success: true, addresses, userAddress: addresses[0] ?? null });
};

export const updateAddress = async (req, res) => {
  const userId = req.user._id;
  const address = await Address.findOne({ _id: req.valid.params.id, userId });
  if (!address) throw notFound("Address not found");
  if (req.body.isDefault) await Address.updateMany({ userId }, { $set: { isDefault: false } });
  address.set(req.body); // userId can never be changed – the schema strips it
  await address.save();
  res.json({ success: true, message: "Address updated", address });
};

export const deleteAddress = async (req, res) => {
  const address = await Address.findOneAndDelete({ _id: req.valid.params.id, userId: req.user._id });
  if (!address) throw notFound("Address not found");
  if (address.isDefault) {
    const next = await Address.findOne({ userId: req.user._id }).sort({ createdAt: -1 });
    if (next) await Address.updateOne({ _id: next._id }, { $set: { isDefault: true } });
  }
  res.json({ success: true, message: "Address deleted" });
};
