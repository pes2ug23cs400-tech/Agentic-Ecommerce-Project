import cron from "node-cron";
import { env } from "../../../config/env.js";
import { getSettings } from "../services/settingsService.js";
import { log } from "../utils/logger.js";
import { enqueue, startWorker, stopWorker } from "./jobService.js";

let task = null;

const stamp = (d = new Date()) => d.toISOString().slice(0, 16); // one key per minute => one job per tick across instances

/** One scheduled tick: enqueue a job (or one per configured category). Safe if several API instances tick together. */
export async function tick(now = new Date()) {
  const s = await getSettings();
  if (!env.agent.enabled || !s.automationEnabled || s.paused) return [];
  const cats = s.categories?.length ? s.categories : [undefined];
  const jobs = [];
  for (const category of cats) {
    try {
      jobs.push(await enqueue({ type: "scheduled", params: { category, limit: s.perRunLimit }, dedupeKey: `sched:${stamp(now)}:${category ?? "all"}` }));
    } catch (e) {
      if (!["JOB_ACTIVE", "JOB_DUPLICATE"].includes(e.code)) log.error({ err: e.message }, "scheduled enqueue failed");
    }
  }
  return jobs;
}

export async function reschedule() {
  task?.stop();
  task = null;
  const s = await getSettings();
  const expr = s.schedule || env.agent.schedule;
  if (!env.agent.enabled || !s.automationEnabled || !cron.validate(expr)) return false;
  task = cron.schedule(expr, () => tick().catch((e) => log.error({ err: e?.message }, "tick failed")));
  log.info({ expr }, "product import schedule active");
  return true;
}

export async function startAgent() {
  if (!env.agent.enabled) return;
  startWorker();
  await reschedule();
}
export function stopAgent() {
  task?.stop();
  task = null;
  stopWorker();
}
