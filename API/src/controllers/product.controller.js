import { Product } from "../models/Product.js";
import { notFound } from "../utils/AppError.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { pageMeta, pageParams } from "../utils/pagination.js";

import { getActiveProduct, listCategories as categoriesOf, searchProducts } from "../services/product.service.js";

export const listProducts = async (req, res) => {
  const result = await searchProducts({ ...req.valid.query, maxLimit: 60 });
  res.set("Cache-Control", "public, max-age=30");
  res.json({ success: true, ...result });
};

export const listCategories = async (_req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  res.json({ success: true, categories: await categoriesOf() });
};

export const getProductById = async (req, res) => {
  res.json({ success: true, product: await getActiveProduct(req.valid.params.id) });
};

// ---- admin ----
export const adminListProducts = async (req, res) => {
  const { search, ...paging } = req.valid.query;
  const { page, limit, skip } = pageParams(paging);
  const filter = search ? { title: new RegExp(escapeRegex(search), "i") } : {};
  const [products, total] = await Promise.all([
    Product.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);
  res.json({ success: true, products, ...pageMeta(page, limit, total) });
};

export const addProduct = async (req, res) => {
  const product = await Product.create(req.body);
  res.status(201).json({ success: true, message: "Product added", product });
};

export const updateProductById = async (req, res) => {
  const product = await Product.findById(req.valid.params.id);
  if (!product) throw notFound("Product not found");
  product.set(req.body); // body is whitelisted by the zod schema
  await product.save();
  res.json({ success: true, message: "Product updated", product });
};

export const deleteProductById = async (req, res) => {
  const product = await Product.findByIdAndUpdate(req.valid.params.id, { $set: { isActive: false } }, { new: true });
  if (!product) throw notFound("Product not found");
  res.json({ success: true, message: "Product removed from the store", product });
};
