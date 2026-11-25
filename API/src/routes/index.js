import { Router } from "express";
import addressRoutes from "./address.routes.js";
import cartRoutes from "./cart.routes.js";
import paymentRoutes from "./payment.routes.js";
import productRoutes from "./product.routes.js";
import userRoutes from "./user.routes.js";

const api = Router();
api.use("/user", userRoutes);
api.use("/product", productRoutes);
api.use("/cart", cartRoutes);
api.use("/address", addressRoutes);
api.use("/payment", paymentRoutes);
export default api;
