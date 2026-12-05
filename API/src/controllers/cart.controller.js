import { Cart } from "../models/Cart.js";
import { addItem, getCartView } from "../services/cart.service.js";
import { notFound } from "../utils/AppError.js";

const send = async (res, userId, status = 200, message) =>
  res.status(status).json({ success: true, ...(message ? { message } : {}), cart: await getCartView(userId) });

export const userCart = async (req, res) => send(res, req.user._id);

export const addToCart = async (req, res) => {
  const { productId, qty } = req.body;
  const { created, cart } = await addItem(req.user._id, productId, qty);
  res.status(created ? 201 : 200).json({ success: true, message: created ? "Added to cart" : "Quantity updated", cart });
};

export const decreaseProductQty = async (req, res) => {
  const { productId, qty } = req.body;
  const cart = await Cart.findOne({ userId: req.user._id });
  const line = cart?.items.find((i) => String(i.productId) === productId);
  if (!line) throw notFound("Product not in cart");

  if (line.qty > qty) line.qty -= qty;
  else cart.items = cart.items.filter((i) => String(i.productId) !== productId);
  await cart.save();
  await send(res, req.user._id, 200, "Quantity updated");
};

export const removeProductFromCart = async (req, res) => {
  const { productId } = req.valid.params;
  await Cart.updateOne({ userId: req.user._id }, { $pull: { items: { productId } } });
  await send(res, req.user._id, 200, "Removed from cart");
};

export const clearCart = async (req, res) => {
  await Cart.updateOne({ userId: req.user._id }, { $set: { items: [] } });
  await send(res, req.user._id, 200, "Cart cleared");
};
