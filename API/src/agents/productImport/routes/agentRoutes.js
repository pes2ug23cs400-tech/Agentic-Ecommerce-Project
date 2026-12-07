import { Router } from "express";
import { z } from "zod";
import { adminOnly, authenticate } from "../../../middleware/auth.js";
import { userRateLimiter } from "../../../middleware/rateLimit.js";
import { validate } from "../../../middleware/validate.js";
import { idParams, objectId } from "../../../validators/common.js";
import * as c from "../controllers/agentController.js";

const page = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) };
const startBody = z.object({
  category: z.string().trim().max(60).optional(),
  query: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
}).strict();
const idsBody = z.object({ ids: z.array(objectId).min(1).max(100) }).strict();
const settingsBody = z.object({
  automationEnabled: z.boolean().optional(),
  schedule: z.string().trim().max(60).optional(),
  categories: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  perRunLimit: z.number().int().min(1).max(500).optional(),
}).strict().refine((v) => Object.keys(v).length > 0, { message: "Nothing to update" });

const router = Router();
router.use(authenticate, adminOnly, userRateLimiter(60_000, 120, "Too many requests"));

router.post("/start", userRateLimiter(10 * 60_000, 20, "Too many import starts"), validate({ body: startBody }), c.start);
router.get("/status", c.status);
router.get("/history", validate({ query: z.object(page) }), c.history);
router.post("/pause", c.pause);
router.post("/resume", c.resume);
router.post("/jobs/:id/cancel", validate({ params: idParams }), c.cancel);
router.get("/items", validate({ query: z.object({ ...page, status: z.enum(["imported", "updated", "duplicate", "rejected", "failed"]).optional(), job: objectId.optional() }) }), c.items);
router.get("/errors", c.errors);
router.get("/products", validate({ query: z.object({ ...page, review: z.enum(["pending", "approved", "rejected"]).optional() }) }), c.products);
router.post("/approve", validate({ body: idsBody }), c.approve);
router.post("/reject", validate({ body: idsBody }), c.reject);
router.get("/source-categories", c.sourceCategories);
router.get("/settings", c.getSettingsH);
router.put("/settings", validate({ body: settingsBody }), c.putSettings);

export default router;
