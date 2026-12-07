import { Router } from "express";
import addressRoutes from "./address.routes.js";
import assistantRoutes from "./assistant.routes.js";
import cartRoutes from "./cart.routes.js";
import paymentRoutes from "./payment.routes.js";
import productRoutes from "./product.routes.js";
import userRoutes from "./user.routes.js";
import productAgentRoutes from "../agents/productImport/routes/agentRoutes.js";

const api = Router();
api.use("/user", userRoutes);
api.use("/product", productRoutes);
api.use("/cart", cartRoutes);
api.use("/address", addressRoutes);
api.use("/payment", paymentRoutes);
api.use("/assistant", assistantRoutes);
api.use("/admin/product-agent", productAgentRoutes); // admin only (authenticate + adminOnly inside)
export default api;
