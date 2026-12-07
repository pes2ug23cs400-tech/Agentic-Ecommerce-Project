import mongoose from "mongoose";

const jobSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["manual", "scheduled"], default: "manual" },
    status: { type: String, enum: ["queued", "running", "succeeded", "failed", "paused", "cancelled"], default: "queued", index: true },
    source: { type: String, required: true },
    params: { category: String, query: String, limit: Number },
    cursor: { type: Number, default: 0 }, // resume position (items already processed)
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    runAfter: { type: Date, default: () => new Date() },
    lockedBy: String,
    lockedAt: Date,
    dedupeKey: String, // scheduled runs: one job per schedule tick, even with several API instances
    startedAt: Date,
    finishedAt: Date,
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    stats: {
      discovered: { type: Number, default: 0 },
      imported: { type: Number, default: 0 },
      updated: { type: Number, default: 0 },
      duplicates: { type: Number, default: 0 },
      rejected: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      aiUsed: { type: Number, default: 0 },
      aiFallback: { type: Number, default: 0 },
    },
    error: String,
  },
  { timestamps: true }
);
jobSchema.index({ status: 1, runAfter: 1 });
jobSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } });
jobSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 3600 });

export const ImportJob = mongoose.models.ImportJob || mongoose.model("ImportJob", jobSchema);
