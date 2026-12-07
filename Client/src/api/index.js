import { api } from "./client.js";

const d = (p) => p.then((r) => r.data);

export const userApi = {
  register: (body) => d(api.post("/user/register", body)),
  login: (body) => d(api.post("/user/login", body)),
  logout: () => d(api.post("/user/logout")),
  profile: () => d(api.get("/user/profile")),
  update: (body) => d(api.put("/user/profile", body)),
  remove: (password) => d(api.delete("/user/profile", { data: { password } })),
  adminList: (params) => d(api.get("/user/all", { params })),
  adminUpdate: (id, body) => d(api.put(`/user/${id}`, body)),
  adminDelete: (id) => d(api.delete(`/user/${id}`)),
};

export const productApi = {
  list: (params) => d(api.get("/product/all", { params })),
  categories: () => d(api.get("/product/categories")),
  get: (id) => d(api.get(`/product/${id}`)),
  adminList: (params) => d(api.get("/product/admin/all", { params })),
  add: (body) => d(api.post("/product/add", body)),
  update: (id, body) => d(api.put(`/product/${id}`, body)),
  remove: (id) => d(api.delete(`/product/${id}`)),
};

export const cartApi = {
  get: () => d(api.get("/cart/user")),
  add: (productId, qty = 1) => d(api.post("/cart/add", { productId, qty })),
  decrease: (productId, qty = 1) => d(api.post("/cart/decrease-qty", { productId, qty })),
  remove: (productId) => d(api.delete(`/cart/remove/${productId}`)),
  clear: () => d(api.delete("/cart/clear")),
};

export const addressApi = {
  list: () => d(api.get("/address/get")),
  add: (body) => d(api.post("/address/add", body)),
  update: (id, body) => d(api.put(`/address/${id}`, body)),
  remove: (id) => d(api.delete(`/address/${id}`)),
};

export const orderApi = {
  checkout: (addressId) => d(api.post("/payment/checkout", { addressId })),
  verify: (body) => d(api.post("/payment/verify-payment", body)),
  mine: (params) => d(api.get("/payment/userorder", { params })),
  get: (id) => d(api.get(`/payment/order/${id}`)),
  adminList: (params) => d(api.get("/payment/orders", { params })),
  adminUpdate: (id, status) => d(api.put(`/payment/orders/${id}`, { status })),
};

export const assistantApi = {
  status: () => d(api.get("/assistant/status")),
  chat: (message, conversationId) => d(api.post("/assistant/chat", { message, ...(conversationId ? { conversationId } : {}) }, { timeout: 45000 })),
  confirm: (conversationId, actionId, decision) => d(api.post("/assistant/confirm", { conversationId, actionId, decision })),
  conversations: (params) => d(api.get("/assistant/conversations", { params })),
  conversation: (id) => d(api.get(`/assistant/conversations/${id}`)),
  remove: (id) => d(api.delete(`/assistant/conversations/${id}`)),
};

export const agentApi = {
  status: () => d(api.get("/admin/product-agent/status")),
  start: (body) => d(api.post("/admin/product-agent/start", body)),
  pause: () => d(api.post("/admin/product-agent/pause")),
  resume: () => d(api.post("/admin/product-agent/resume")),
  cancel: (id) => d(api.post(`/admin/product-agent/jobs/${id}/cancel`)),
  history: (params) => d(api.get("/admin/product-agent/history", { params })),
  items: (params) => d(api.get("/admin/product-agent/items", { params })),
  errors: () => d(api.get("/admin/product-agent/errors")),
  products: (params) => d(api.get("/admin/product-agent/products", { params })),
  approve: (ids) => d(api.post("/admin/product-agent/approve", { ids })),
  reject: (ids) => d(api.post("/admin/product-agent/reject", { ids })),
  sourceCategories: () => d(api.get("/admin/product-agent/source-categories")),
  settings: () => d(api.get("/admin/product-agent/settings")),
  saveSettings: (body) => d(api.put("/admin/product-agent/settings", body)),
};
