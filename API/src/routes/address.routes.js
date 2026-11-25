import { Router } from "express";
import * as c from "../controllers/address.controller.js";
import { authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { idParams } from "../validators/common.js";
import * as v from "../validators/address.js";

const router = Router();
router.use(authenticate);

router.post("/add", validate({ body: v.addressBody }), c.addAddress);
router.get("/get", c.getAddress);
router.put("/:id", validate({ params: idParams, body: v.addressUpdateBody }), c.updateAddress);
router.delete("/:id", validate({ params: idParams }), c.deleteAddress);

export default router;
