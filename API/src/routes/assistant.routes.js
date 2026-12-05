import { Router } from "express";
import * as c from "../controllers/assistant.controller.js";
import { authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { assistantLimiter } from "../middleware/rateLimit.js";
import { idParams } from "../validators/common.js";
import * as v from "../validators/assistant.js";

const router = Router();
router.use(authenticate); // the whole assistant requires a logged-in customer

router.get("/status", c.status);
router.post("/chat", assistantLimiter, validate({ body: v.chatBody }), c.chat);
router.post("/confirm", validate({ body: v.confirmBody }), c.confirm);
router.get("/conversations", validate({ query: v.listQuery }), c.listConversations);
router.get("/conversations/:id", validate({ params: idParams }), c.getConversation);
router.delete("/conversations/:id", validate({ params: idParams }), c.removeConversation);

export default router;
