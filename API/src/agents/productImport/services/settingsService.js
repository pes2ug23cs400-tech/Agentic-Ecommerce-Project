import cron from "node-cron";
import { env } from "../../../config/env.js";
import { AppError } from "../../../utils/AppError.js";
import { ImportSettings } from "../models/ImportSettings.js";

export async function getSettings() {
  await ImportSettings.updateOne({ key: "default" }, { $setOnInsert: { key: "default", schedule: env.agent.schedule, perRunLimit: env.agent.maxPerRun } }, { upsert: true }).catch((e) => {
    if (e?.code !== 11000) throw e;
  });
  return ImportSettings.findOne({ key: "default" });
}

export async function updateSettings(patch) {
  if (patch.schedule !== undefined && !cron.validate(patch.schedule)) throw new AppError(400, "Invalid cron schedule", { code: "BAD_SCHEDULE" });
  await getSettings();
  return ImportSettings.findOneAndUpdate({ key: "default" }, { $set: patch }, { new: true });
}

export const setPaused = (paused) => updateSettings({ paused });
