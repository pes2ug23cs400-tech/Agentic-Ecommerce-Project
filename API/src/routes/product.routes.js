import { Router } from "express";
import * as c from "../controllers/product.controller.js";
import { adminOnly, authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { idParams } from "../validators/common.js";
import * as v from "../validators/product.js";

const router = Router();

router.get("/all", validate({ query: v.productListQuery }), c.listProducts);
router.get("/categories", c.listCategories);
router.get("/admin/all", authenticate, adminOnly, validate({ query: v.adminProductListQuery }), c.adminListProducts);
router.post("/add", authenticate, adminOnly, validate({ body: v.productBody }), c.addProduct);

router.get("/:id", validate({ params: idParams }), c.getProductById);
router.put("/:id", authenticate, adminOnly, validate({ params: idParams, body: v.productUpdateBody }), c.updateProductById);
router.delete("/:id", authenticate, adminOnly, validate({ params: idParams }), c.deleteProductById);

export default router;
