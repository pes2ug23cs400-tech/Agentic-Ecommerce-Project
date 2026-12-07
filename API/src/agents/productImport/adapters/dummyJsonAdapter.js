import { getJson } from "../utils/http.js";

const BASE = "https://dummyjson.com";
const str = (v, n) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim().slice(0, n));
const intOrNull = (v) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.trunc(Number(v)) : null);

/**
 * DummyJSON: a free, key-less demo REST API of sample products meant for development and testing.
 * It is a safe default source; for real supply use the supplier adapter.
 */
export class DummyJsonAdapter {
  get name() { return "dummyjson"; }

  async listCategories() {
    const list = await getJson(`${BASE}/products/categories`);
    if (!Array.isArray(list)) return [];
    return list.map((c) => (typeof c === "string" ? { slug: c, name: c } : { slug: c.slug, name: c.name ?? c.slug })).filter((c) => c.slug);
  }

  async fetchPage({ category, query, skip = 0, limit = 30 } = {}) {
    const q = `limit=${Math.min(limit, 100)}&skip=${skip}`;
    const url = category
      ? `${BASE}/products/category/${encodeURIComponent(category)}?${q}`
      : query
        ? `${BASE}/products/search?q=${encodeURIComponent(query)}&${q}`
        : `${BASE}/products?${q}`;
    const data = await getJson(url);
    const products = Array.isArray(data?.products) ? data.products : [];
    return { items: products.map((p) => this.normalize(p)), total: Number(data?.total ?? products.length) };
  }

  normalize(p) {
    const specs = [
      p.weight != null && { key: "Weight", value: `${p.weight} g` },
      p.dimensions && { key: "Dimensions (W x H x D)", value: [p.dimensions.width, p.dimensions.height, p.dimensions.depth].join(" x ") },
      p.warrantyInformation && { key: "Warranty", value: str(p.warrantyInformation, 100) },
      p.shippingInformation && { key: "Shipping", value: str(p.shippingInformation, 100) },
      p.returnPolicy && { key: "Return policy", value: str(p.returnPolicy, 100) },
    ].filter(Boolean);
    const images = [...(Array.isArray(p.images) ? p.images : []), p.thumbnail].filter((u) => typeof u === "string" && u);
    const avail = String(p.availabilityStatus ?? "").toLowerCase();
    return {
      source: "dummyjson",
      sourceId: str(p.id, 80),
      title: str(p.title, 300),
      description: str(p.description, 4000),
      brand: str(p.brand, 60),
      category: str(p.category, 60),
      price: { amount: Number(p.price), currency: "USD" },
      images,
      imageRights: true, // DummyJSON sample data is published for free development/testing use
      sku: str(p.sku, 80),
      gtin: str(p.meta?.barcode, 20),
      stock: intOrNull(p.stock),
      availability: avail.includes("out") ? "out_of_stock" : avail ? "in_stock" : "unknown",
      tags: Array.isArray(p.tags) ? p.tags.map((t) => str(t, 30)).filter(Boolean) : [],
      specs,
      variations: [],
    };
  }
}
