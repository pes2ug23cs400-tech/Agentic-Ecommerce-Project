import { env } from "../../../config/env.js";
import { DummyJsonAdapter } from "./dummyJsonAdapter.js";
import { SupplierAdapter } from "./supplierAdapter.js";

/**
 * Contract every source implements. Adapters only READ from an authorized API/feed and return normalized candidates:
 * { source, sourceId, title, description, brand, category, price:{amount,currency}, images[], imageRights, sku, gtin,
 *   stock (integer|null), availability ("in_stock"|"out_of_stock"|"unknown"), tags[], specs[{key,value}], variations[] }
 * They never write to MongoDB and never scrape websites.
 */
export class SourceAdapter {
  get name() { throw new Error("not implemented"); }
  async listCategories() { throw new Error("not implemented"); }
  /** @returns {Promise<{items:Array, total:number}>} */
  async fetchPage() { throw new Error("not implemented"); }
}

let override = null;
export const setAdapter = (a) => { override = a; };

export function getAdapter(name = env.agent.source) {
  if (override) return override;
  if (name === "dummyjson") return new DummyJsonAdapter();
  if (name === "supplier") return new SupplierAdapter();
  throw new Error(`Unknown product source: ${name}`);
}
