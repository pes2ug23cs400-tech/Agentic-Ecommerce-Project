import { Router } from "express";
import * as c from "../controllers/payment.controller.js";
import { adminOnly, authenticate } from "../middleware/auth.js";
import { checkoutLimiter } from "../middleware/rateLimit.js";
import { validate } from "../middleware/validate.js";
import { idParams } from "../validators/common.js";
import * as v from "../validators/payment.js";

// NOTE: POST /webhook is mounted in app.js with a raw body parser (needed for HMAC verification).
const router = Router();

router.post("/checkout", authenticate, checkoutLimiter, validate({ body: v.checkoutBody }), c.checkout);
router.post("/verify-payment", authenticate, checkoutLimiter, validate({ body: v.verifyBody }), c.verifyPayment);

router.get("/userorder", authenticate, validate({ query: v.ordersQuery }), c.userOrder);
router.get("/orders", authenticate, adminOnly, validate({ query: v.adminOrdersQuery }), c.allOrders);
router.get("/order/:id", authenticate, validate({ params: idParams }), c.getOrder);
router.put("/orders/:id", authenticate, adminOnly, validate({ params: idParams, body: v.adminOrderUpdateBody }), c.updateOrderStatus);

export default router;
