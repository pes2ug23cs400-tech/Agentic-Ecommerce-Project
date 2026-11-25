import { Cart } from "../models/Cart.js";
import { Product } from "../models/Product.js";
import { getCartView } from "../services/cart.service.js";
import { AppError, notFound } from "../utils/AppError.js";
import { MAX_QTY_PER_ITEM } from "../validators/cart.js";

const send = async (res, userId, status = 200, message) =>
  res.status(status).json({ success: true, ...(message ? { message } : {}), cart: await getCartView(userId) });

export const userCart = async (req, res) => send(res, req.user._id);

export const addToCart = async (req, res) => {
  const { productId, qty } = req.body;
  const product = await Product.findById(productId);
  if (!product || product.isActive === false) throw notFound("Product not found");

  let cart = await Cart.findOne({ userId: req.user._id });
  if (!cart) cart = new Cart({ userId: req.user._id, items: [] });
  const line = cart.items.find((i) => String(i.productId) === productId);
  const next = (line?.qty ?? 0) + qty;

  if (next > MAX_QTY_PER_ITEM) throw new AppError(400, `You can buy at most ${MAX_QTY_PER_ITEM} of one product`);
  if (next > product.qty) {
    throw new AppError(409, product.qty === 0 ? "This product is out of stock" : `Only ${product.qty} left in stock`, {
      code: "INSUFFICIENT_STOCK",
    });
  }

  if (line) line.qty = next;
  else cart.items.push({ productId, qty });
  await cart.save();
  await send(res, req.user._id, line ? 200 : 201, line ? "Quantity updated" : "Added to cart");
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
