import { Router } from "express";
import * as c from "../controllers/assistant.controller.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();
router.use(authenticate); // the whole assistant requires a logged-in customer

router.get("/status", c.status);

export default router;
