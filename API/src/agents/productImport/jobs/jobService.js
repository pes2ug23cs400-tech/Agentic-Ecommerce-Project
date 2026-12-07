import os from "node:os";
import { env } from "../../../config/env.js";
import { AppError } from "../../../utils/AppError.js";
import { getAdapter } from "../adapters/sourceAdapter.js";
import { ImportJob } from "../models/ImportJob.js";
import { discover } from "../services/discoveryService.js";
import { loadCategories, newBudget, processCandidate } from "../services/pipeline.js";
import { getSettings, setPaused } from "../services/settingsService.js";
import { SourceError } from "../utils/http.js";
import { log } from "../utils/logger.js";

const WORKER_ID = `${os.hostname()}:${process.pid}`;
const STALE_MS = 5 * 60 * 1000;
const backoffMs = (attempt) => Math.min(30_000 * 2 ** (attempt - 1), 15 * 60 * 1000);
const STAT = { imported: "imported", updated: "updated", duplicate: "duplicates", rejected: "rejected", failed: "failed" };

export async function enqueue({ type = "manual", params = {}, requestedBy, dedupeKey } = {}) {
  const active = await ImportJob.findOne({ status: { $in: ["queued", "running"] } });
  if (active) throw new AppError(409, "An import is already queued or running", { code: "JOB_ACTIVE" });
  const limit = Math.min(Math.max(1, Number(params.limit) || env.agent.maxPerRun), 500);
  try {
    return await ImportJob.create({
      type, source: env.agent.source, requestedBy, dedupeKey, maxAttempts: env.agent.maxAttempts,
      params: { category: params.category || undefined, query: params.query || undefined, limit },
    });
  } catch (e) {
    if (e?.code === 11000) throw new AppError(409, "This scheduled run already exists", { code: "JOB_DUPLICATE" });
    throw e;
  }
}

/** Jobs whose worker died (no heartbeat for 5 min) go back to the queue, or fail if out of attempts. */
export async function recoverStale() {
  const cutoff = new Date(Date.now() - STALE_MS);
  const stale = await ImportJob.find({ status: "running", lockedAt: { $lt: cutoff } });
  for (const j of stale) {
    const out = j.attempts >= j.maxAttempts;
    await ImportJob.updateOne(
      { _id: j._id, status: "running", lockedAt: { $lt: cutoff } },
      { $set: out ? { status: "failed", error: "Worker stopped responding", finishedAt: new Date() } : { status: "queued", runAfter: new Date() }, $unset: { lockedBy: 1, lockedAt: 1 } }
    );
    log.warn({ job: String(j._id), failed: out }, "recovered stale job");
  }
}

/** Atomically claims the next due job: two workers can never run the same job. */
async function claim() {
  return ImportJob.findOneAndUpdate(
    { status: "queued", runAfter: { $lte: new Date() } },
    { $set: { status: "running", lockedBy: WORKER_ID, lockedAt: new Date(), startedAt: new Date() }, $inc: { attempts: 1 } },
    { new: true, sort: { createdAt: 1 } }
  );
}

async function run(job) {
  const settings0 = await getSettings();
  if (settings0.paused) {
    await ImportJob.updateOne({ _id: job._id }, { $set: { status: "queued" }, $inc: { attempts: -1 }, $unset: { lockedBy: 1, lockedAt: 1 } });
    return job;
  }
  const budget = newBudget();
  const categories = await loadCategories();
  try {
    const adapter = getAdapter(job.source);
    let position = job.cursor;
    for await (const { item, position: pos } of discover({
      category: job.params.category, query: job.params.query, skip: job.cursor, limit: job.params.limit, adapter,
    })) {
      const s = await getSettings();
      const fresh = await ImportJob.findById(job._id).select("status");
      if (fresh?.status === "cancelled") return fresh;
      if (s.paused) {
        await ImportJob.updateOne({ _id: job._id }, { $set: { status: "paused", cursor: position }, $unset: { lockedBy: 1, lockedAt: 1 } });
        log.info({ job: String(job._id), cursor: position }, "import paused");
        return ImportJob.findById(job._id);
      }
      const rec = await processCandidate(item, { jobId: job._id, budget, categories });
      position = pos;
      await ImportJob.updateOne(
        { _id: job._id },
        {
          $inc: { "stats.discovered": 1, [`stats.${STAT[rec.status]}`]: 1, ...(rec.ai?.used ? { "stats.aiUsed": 1 } : {}), ...(rec.ai?.fallback ? { "stats.aiFallback": 1 } : {}) },
          $set: { cursor: position, lockedAt: new Date() }, // heartbeat
        }
      );
    }
    await ImportJob.updateOne({ _id: job._id }, { $set: { status: "succeeded", finishedAt: new Date(), cursor: position }, $unset: { lockedBy: 1, lockedAt: 1, error: 1 } });
  } catch (e) {
    const retry = e instanceof SourceError ? e.retryable : true;
    const again = retry && job.attempts < job.maxAttempts;
    log.error({ job: String(job._id), err: e?.message, again }, "import job error");
    await ImportJob.updateOne(
      { _id: job._id },
      { $set: { error: String(e?.message ?? e).slice(0, 300), ...(again ? { status: "queued", runAfter: new Date(Date.now() + backoffMs(job.attempts)) } : { status: "failed", finishedAt: new Date() }) }, $unset: { lockedBy: 1, lockedAt: 1 } }
    );
  }
  return ImportJob.findById(job._id);
}

/** Runs one due job (if any). The worker calls this on an interval; tests call it directly. */
export async function processNext() {
  await recoverStale();
  if ((await getSettings()).paused) return null;
  const job = await claim();
  return job ? run(job) : null;
}

export async function pause() {
  await setPaused(true);
}

/** Resume: automation continues and paused jobs are queued again from where they stopped. */
export async function resume() {
  await setPaused(false);
  await ImportJob.updateMany({ status: "paused" }, { $set: { status: "queued", runAfter: new Date() } });
}

export async function cancel(id) {
  const j = await ImportJob.findOneAndUpdate({ _id: id, status: { $in: ["queued", "running", "paused"] } }, { $set: { status: "cancelled", finishedAt: new Date() } }, { new: true });
  if (!j) throw new AppError(404, "No cancellable job with that id");
  return j;
}

let timer = null;
let busy = false;
export function startWorker(intervalMs = 5000) {
  if (timer) return;
  timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await processNext(); } catch (e) { log.error({ err: e?.message }, "worker tick failed"); } finally { busy = false; }
  }, intervalMs);
  timer.unref?.();
  log.info("product import worker started");
}
export function stopWorker() {
  if (timer) clearInterval(timer);
  timer = null;
}
