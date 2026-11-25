import { Router } from "express";
import * as c from "../controllers/user.controller.js";
import { adminOnly, authenticate } from "../middleware/auth.js";
import { loginLimiter, refreshLimiter, registerLimiter } from "../middleware/rateLimit.js";
import { validate } from "../middleware/validate.js";
import { idParams } from "../validators/common.js";
import * as v from "../validators/user.js";

const router = Router();

// Public
router.post("/register", registerLimiter, validate({ body: v.registerBody }), c.register);
router.post("/login", loginLimiter, validate({ body: v.loginBody }), c.login);
router.post("/refresh", refreshLimiter, c.refresh);
router.post("/logout", c.logout);

// Current user – declared BEFORE "/:id" so "profile" is never captured as an id (v1 bug).
router.get("/profile", authenticate, c.profile);
router.put("/profile", authenticate, validate({ body: v.updateProfileBody }), c.updateProfile);
router.delete("/profile", authenticate, validate({ body: v.deleteProfileBody }), c.deleteProfile);

// Admin
router.get("/all", authenticate, adminOnly, validate({ query: v.adminUsersQuery }), c.listUsers);
router.put("/:id", authenticate, adminOnly, validate({ params: idParams, body: v.adminUpdateUserBody }), c.adminUpdateUser);
router.delete("/:id", authenticate, adminOnly, validate({ params: idParams }), c.adminDeleteUser);

export default router;
