import { env } from "../../../config/env.js";
import { listCategories } from "../../../services/product.service.js";
import { ImportItem } from "../models/ImportItem.js";
import { log } from "../utils/logger.js";
import { enrich } from "./aiEnrichmentService.js";
import { findDuplicate } from "./duplicateService.js";
import { importProduct, mapToProduct, refreshPriceStock } from "./importService.js";
import { R, validateCandidate } from "./validationService.js";

const brief = (c) => ({ source: c.source, sourceId: c.sourceId || "?", title: String(c.title ?? "").slice(0, 200), category: String(c.category ?? "").slice(0, 60) });

/**
 * discovered candidate -> validate -> duplicate check -> AI enrichment -> explicit mapping -> atomic import.
 * Always records an ImportItem (the audit trail) and returns the outcome. Never throws for one bad product.
 */
export async function processCandidate(c, { jobId, budget, categories }) {
  const base = { job: jobId, ...brief(c) };
  const done = (status, extra = {}) => ImportItem.create({ ...base, status, ...extra });
  try {
    const v = validateCandidate(c);
    if (!v.ok) return await done("rejected", { reasons: v.reasons.map((k) => R[k] ?? k), ...(Number.isFinite(v.price) ? { price: v.price } : {}) });

    const dup = await findDuplicate(c);
    if (dup?.type === "source_id") {
      const changed = await refreshPriceStock(dup.product, v);
      return await done(changed ? "updated" : "duplicate", {
        reasons: [changed ? "Already imported: price/stock refreshed" : "Already imported, nothing changed"],
        productId: dup.product._id, duplicateOf: dup.product._id, price: v.price,
      });
    }
    if (dup) return await done("duplicate", { reasons: [`Matches existing product by ${dup.type.replace("_", " ")}`], duplicateOf: dup.product._id, price: v.price });

    const e = await enrich(c, { existingCategories: categories, budget });
    const dup2 = await findDuplicate(c, { title: e.data.title });
    if (dup2 && dup2.type !== "source_id") return await done("duplicate", { reasons: [`Matches existing product by ${dup2.type.replace("_", " ")}`], duplicateOf: dup2.product._id, price: v.price, ai: { used: e.used, fallback: e.fallback, note: e.note } });

    const doc = mapToProduct(c, e.data, v, jobId);
    const { created, product } = await importProduct(doc);
    return await done(created ? "imported" : "duplicate", {
      reasons: created ? [] : ["Imported by a parallel run"], productId: product?._id, duplicateOf: created ? undefined : product?._id,
      title: doc.title, category: doc.category, price: doc.price, ai: { used: e.used, fallback: e.fallback, note: e.note },
    });
  } catch (err) {
    log.error({ err: err?.message, sourceId: c.sourceId }, "item failed");
    return done("failed", { error: String(err?.message ?? err).slice(0, 300) });
  }
}

export const newBudget = () => ({ remaining: env.ai.enabled ? env.agent.maxAiCalls : 0 });
export const loadCategories = () => listCategories().catch(() => []);
