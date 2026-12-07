import { env } from "../../../config/env.js";
import { getJson } from "../utils/http.js";

const DEFAULT_MAP = {
  sourceId: "id", title: "title", description: "description", price: "price", stock: "stock",
  images: "images", category: "category", brand: "brand", sku: "sku", gtin: "gtin", tags: "tags", availability: "availability",
};
const get = (obj, path) => String(path ?? "").split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
const str = (v, n) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim().slice(0, n));

/**
 * Generic adapter for YOUR authorized supplier API / product feed (JSON over https).
 * Field names are mapped through SUPPLIER_FEED_FIELD_MAP, so no code change is needed for a new supplier.
 * Images are only accepted when SUPPLIER_FEED_IMAGE_RIGHTS=true (you confirm you may use them).
 */
export class SupplierAdapter {
  constructor(cfg = env.agent.supplier) {
    this.cfg = cfg;
    let custom = {};
    try { custom = cfg.fieldMap ? JSON.parse(cfg.fieldMap) : {}; } catch { throw new Error("SUPPLIER_FEED_FIELD_MAP is not valid JSON"); }
    this.map = { ...DEFAULT_MAP, ...custom };
  }
  get name() { return "supplier"; }

  headers() { return this.cfg.token ? { authorization: `Bearer ${this.cfg.token}` } : {}; }
  url(params) {
    if (!this.cfg.url) throw new Error("SUPPLIER_FEED_URL is not configured");
    const u = new URL(this.cfg.url);
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") u.searchParams.set(k, String(v));
    return u.toString();
  }
  items(data) {
    const arr = this.cfg.itemsPath ? get(data, this.cfg.itemsPath) : data;
    return Array.isArray(arr) ? arr : Array.isArray(data) ? data : [];
  }

  async listCategories() {
    const { items } = await this.fetchPage({ skip: 0, limit: 100 });
    return [...new Set(items.map((i) => i.category).filter(Boolean))].map((c) => ({ slug: c, name: c }));
  }

  async fetchPage({ category, query, skip = 0, limit = 30 } = {}) {
    const data = await getJson(this.url({ category, q: query, skip, limit }), { headers: this.headers() });
    const raw = this.items(data);
    return { items: raw.map((r) => this.normalize(r)), total: Number(data?.total ?? raw.length) };
  }

  normalize(r) {
    const m = this.map;
    const imgs = get(r, m.images);
    const avail = String(get(r, m.availability) ?? "").toLowerCase();
    const stockRaw = get(r, m.stock);
    return {
      source: "supplier",
      sourceId: str(get(r, m.sourceId), 80),
      title: str(get(r, m.title), 300),
      description: str(get(r, m.description), 4000),
      brand: str(get(r, m.brand), 60),
      category: str(get(r, m.category), 60),
      price: { amount: Number(get(r, m.price)), currency: this.cfg.currency },
      images: (Array.isArray(imgs) ? imgs : imgs ? [imgs] : []).filter((u) => typeof u === "string"),
      imageRights: !!this.cfg.imageRights,
      sku: str(get(r, m.sku), 80),
      gtin: str(get(r, m.gtin), 20),
      stock: stockRaw != null && stockRaw !== "" && Number.isFinite(Number(stockRaw)) ? Math.trunc(Number(stockRaw)) : null,
      availability: avail.includes("out") ? "out_of_stock" : avail ? "in_stock" : "unknown",
      tags: (() => { const t = get(r, m.tags); return Array.isArray(t) ? t.map((x) => str(x, 30)).filter(Boolean) : []; })(),
      specs: [],
      variations: [],
    };
  }
}
