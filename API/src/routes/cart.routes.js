import { Router } from "express";
import * as c from "../controllers/cart.controller.js";
import { authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import * as v from "../validators/cart.js";

const router = Router();
router.use(authenticate); // every cart route requires login (v1 had an unauthenticated duplicate)

router.get("/user", c.userCart);
router.post("/add", validate({ body: v.addToCartBody }), c.addToCart);
router.post("/decrease-qty", validate({ body: v.decreaseBody }), c.decreaseProductQty);
router.delete("/remove/:productId", validate({ params: v.removeParams }), c.removeProductFromCart);
router.delete("/clear", c.clearCart);

export default router;
