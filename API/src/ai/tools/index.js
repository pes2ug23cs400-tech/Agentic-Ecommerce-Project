import addToCart from "./addToCart.js";
import checkInventory from "./checkInventory.js";
import compareProducts from "./compareProducts.js";
import getCart from "./getCart.js";
import getProductDetails from "./getProductDetails.js";
import getRecommendations from "./getRecommendations.js";
import searchProducts from "./searchProducts.js";
import trackOrder from "./trackOrder.js";

/** The ONLY tools the model may use (allowlist). Adding a tool here is the single place that widens its powers. */
export const TOOLS = Object.freeze([
  searchProducts, getProductDetails, compareProducts, checkInventory, getRecommendations, getCart, trackOrder, addToCart,
]);
const BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

export const getTool = (name) => (typeof name === "string" ? BY_NAME.get(name) ?? null : null);
export const toolDeclarations = () => TOOLS.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters }));
