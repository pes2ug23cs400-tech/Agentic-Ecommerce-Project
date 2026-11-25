import { Product } from "../models/Product.js";
import { notFound } from "../utils/AppError.js";
import { escapeRegex } from "../utils/escapeRegex.js";
import { pageMeta, pageParams } from "../utils/pagination.js";

const SORTS = { newest: { createdAt: -1, _id: -1 }, price_asc: { price: 1, _id: 1 }, price_desc: { price: -1, _id: 1 } };
const ci = (s) => new RegExp(`^${escapeRegex(s)}$`, "i");

export const listProducts = async (req, res) => {
  const { search, category, minPrice, maxPrice, inStock, sort, ...paging } = req.valid.query;
  const { page, limit, skip } = pageParams(paging, 60);

  const filter = { isActive: { $ne: false } };
  if (category) filter.category = ci(category);
  if (search) {
    const rx = new RegExp(escapeRegex(search), "i");
    filter.$or = [{ title: rx }, { description: rx }];
  }
  if (minPrice != null || maxPrice != null) {
    filter.price = {};
    if (minPrice != null) filter.price.$gte = minPrice;
    if (maxPrice != null) filter.price.$lte = maxPrice;
  }
  if (inStock) filter.qty = { $gt: 0 };

  const [products, total] = await Promise.all([
    Product.find(filter).sort(SORTS[sort]).skip(skip).limit(limit),
    Product.countDocuments(filter),
  ]);
  res.set("Cache-Control", "public, max-age=30");
  res.json({ success: true, products, ...pageMeta(page, limit, total) });
};

export const listCategories = async (_req, res) => {
  const all = await Product.distinct("category", { isActive: { $ne: false } });
  const seen = new Map();
  for (const c of all) if (!seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c);
  res.set("Cache-Control", "public, max-age=60");
  res.json({ success: true, categories: [...seen.values()].sort((a, b) => a.localeCompare(b)) });
};

export const getProductById = async (req, res) => {
  const product = await Product.findById(req.valid.params.id);
  if (!product || product.isActive === false) throw notFound("Product not found");
  res.json({ success: true, product });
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
