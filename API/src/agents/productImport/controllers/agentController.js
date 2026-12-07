import { env } from "../../../config/env.js";
import { Product } from "../../../models/Product.js";
import { AppError } from "../../../utils/AppError.js";
import { pageMeta, pageParams } from "../../../utils/pagination.js";
import { getAdapter } from "../adapters/sourceAdapter.js";
import * as jobs from "../jobs/jobService.js";
import { reschedule } from "../jobs/importScheduler.js";
import { ImportItem } from "../models/ImportItem.js";
import { ImportJob } from "../models/ImportJob.js";
import { getSettings, updateSettings } from "../services/settingsService.js";
import { SourceError } from "../utils/http.js";

const requireEnabled = () => {
  if (!env.agent.enabled) {
    const e = new AppError(503, "The product import agent is turned off (PRODUCT_AGENT_ENABLED=false).", { code: "AGENT_DISABLED" });
    e.expose = true; // safe to show to the admin
    throw e;
  }
};
const IMPORTED = { importKey: { $type: "string" } };

export const start = async (req, res) => {
  requireEnabled();
  const job = await jobs.enqueue({ type: "manual", params: req.body, requestedBy: req.user._id });
  res.status(202).json({ success: true, job });
};

export const status = async (_req, res) => {
  const [s, running, queued, last, pending, live] = await Promise.all([
    getSettings(),
    ImportJob.findOne({ status: { $in: ["running", "paused"] } }).sort({ createdAt: -1 }),
    ImportJob.countDocuments({ status: "queued" }),
    ImportJob.findOne({ status: { $in: ["succeeded", "failed", "cancelled"] } }).sort({ createdAt: -1 }),
    Product.countDocuments({ ...IMPORTED, isActive: false, "importMeta.reviewStatus": "pending" }),
    Product.countDocuments({ ...IMPORTED, isActive: true }),
  ]);
  res.json({
    success: true,
    enabled: env.agent.enabled,
    source: env.agent.source,
    paused: s.paused,
    automationEnabled: s.automationEnabled,
    schedule: s.schedule,
    categories: s.categories,
    perRunLimit: s.perRunLimit,
    running, queued, last,
    counts: { pendingReview: pending, live },
  });
};

export const history = async (req, res) => {
  const { page, limit, skip } = pageParams(req.valid.query, 50);
  const [jobsList, total] = await Promise.all([ImportJob.find().sort({ createdAt: -1 }).skip(skip).limit(limit), ImportJob.countDocuments()]);
  res.json({ success: true, jobs: jobsList, ...pageMeta(page, limit, total) });
};

export const pause = async (_req, res) => {
  await jobs.pause();
  res.json({ success: true, paused: true });
};
export const resume = async (_req, res) => {
  requireEnabled();
  await jobs.resume();
  res.json({ success: true, paused: false });
};
export const cancel = async (req, res) => res.json({ success: true, job: await jobs.cancel(req.params.id) });

export const items = async (req, res) => {
  const { status: st, job, page: pg, limit: lm } = req.valid.query;
  const { page, limit, skip } = pageParams({ page: pg, limit: lm }, 100);
  const filter = { ...(st ? { status: st } : {}), ...(job ? { job } : {}) };
  const [list, total] = await Promise.all([ImportItem.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit), ImportItem.countDocuments(filter)]);
  res.json({ success: true, items: list, ...pageMeta(page, limit, total) });
};

export const errors = async (_req, res) => {
  const [failedItems, failedJobs] = await Promise.all([
    ImportItem.find({ status: "failed" }).sort({ createdAt: -1 }).limit(50),
    ImportJob.find({ $or: [{ status: "failed" }, { error: { $exists: true } }] }).sort({ updatedAt: -1 }).limit(20),
  ]);
  res.json({ success: true, failedItems, failedJobs });
};

/** Imported products and their review state (pending = inactive, waiting for an admin). */
export const products = async (req, res) => {
  const { review, page: pg, limit: lm } = req.valid.query;
  const { page, limit, skip } = pageParams({ page: pg, limit: lm }, 100);
  const filter = { ...IMPORTED, ...(review ? { "importMeta.reviewStatus": review } : {}) };
  const [list, total] = await Promise.all([Product.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit), Product.countDocuments(filter)]);
  res.json({ success: true, products: list, ...pageMeta(page, limit, total) });
};

const review = (status, active) => async (req, res) => {
  const r = await Product.updateMany(
    { _id: { $in: req.body.ids }, ...IMPORTED, "importMeta.reviewStatus": { $ne: status } },
    { $set: { isActive: active, "importMeta.reviewStatus": status, "importMeta.reviewedBy": String(req.user._id), "importMeta.reviewedAt": new Date() } }
  );
  res.json({ success: true, modified: r.modifiedCount });
};
export const approve = review("approved", true);
export const reject = review("rejected", false);

export const sourceCategories = async (_req, res) => {
  try {
    res.json({ success: true, categories: await getAdapter().listCategories() });
  } catch (e) {
    if (e instanceof SourceError) throw new AppError(502, "Could not reach the product source", { code: "SOURCE_UNAVAILABLE" });
    throw e;
  }
};

export const getSettingsH = async (_req, res) => res.json({ success: true, settings: await getSettings() });
export const putSettings = async (req, res) => {
  const settings = await updateSettings(req.body);
  await reschedule();
  res.json({ success: true, settings });
};
