import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { app, auth, login, makeProduct, makeUser, models, request, resetDb, startDb, stopDb } from "./helpers/harness.js";

const body = { title: "New Camera", description: "Great pictures all day", price: 25000, category: "Cameras", qty: 7, imgSrc: "https://example.com/c.png" };

describe("products", () => {
  before(startDb);
  after(stopDb);
  beforeEach(resetDb);

  it("lists products publicly with pagination, search, category (case-insensitive), price range and sort", async () => {
    await makeProduct({ title: "Alpha Phone", price: 100, category: "mobiles" });
    await makeProduct({ title: "Beta Laptop", price: 900, category: "Laptops" });
    await makeProduct({ title: "Gamma Laptop", price: 500, category: "laptops", qty: 0 });
    await makeProduct({ title: "Hidden", price: 1, isActive: false });

    const all = await request(app).get("/api/product/all");
    assert.equal(all.body.total, 3, "inactive products are hidden");
    assert.equal((await request(app).get("/api/product/all?category=LAPTOPS")).body.total, 2);
    assert.equal((await request(app).get("/api/product/all?search=alpha")).body.products[0].title, "Alpha Phone");
    assert.equal((await request(app).get("/api/product/all?minPrice=400&maxPrice=600")).body.products[0].title, "Gamma Laptop");
    assert.equal((await request(app).get("/api/product/all?inStock=true")).body.total, 2);
    const sorted = await request(app).get("/api/product/all?sort=price_desc");
    assert.deepEqual(sorted.body.products.map((p) => p.price), [900, 500, 100]);
    const page = await request(app).get("/api/product/all?limit=2&page=2&sort=price_asc");
    assert.equal(page.body.products.length, 1);
    assert.equal(page.body.pages, 2);
    assert.equal((await request(app).get("/api/product/all?limit=9999")).status, 400);
  });

  it("treats regex characters in search as plain text (no ReDoS / injection)", async () => {
    await makeProduct({ title: "Phone (Pro) [2024]" });
    const res = await request(app).get("/api/product/all?search=" + encodeURIComponent("(Pro) [2"));
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 1);
    assert.equal((await request(app).get("/api/product/all?search=" + encodeURIComponent("(((((("))).status, 200);
  });

  it("returns de-duplicated categories", async () => {
    await makeProduct({ category: "Laptops" });
    await makeProduct({ category: "laptops" });
    await makeProduct({ category: "Cameras" });
    const res = await request(app).get("/api/product/categories");
    assert.deepEqual(res.body.categories, ["Cameras", "Laptops"]);
  });

  it("returns 404 for unknown or inactive products and 400 for malformed ids", async () => {
    const p = await makeProduct({ isActive: false });
    assert.equal((await request(app).get(`/api/product/${p._id}`)).status, 404);
    assert.equal((await request(app).get(`/api/product/000000000000000000000000`)).status, 404);
    assert.equal((await request(app).get(`/api/product/not-valid`)).status, 400);
  });

  it("only admins can create, update and delete – and input is validated", async () => {
    await makeUser();
    await makeUser({ email: "admin@example.com", role: "admin" });
    const user = (await login()).token;
    const admin = (await login("admin@example.com")).token;

    assert.equal((await request(app).post("/api/product/add").send(body)).status, 401);
    assert.equal((await request(app).post("/api/product/add").set(auth(user)).send(body)).status, 403);

    const bad = await request(app).post("/api/product/add").set(auth(admin)).send({ ...body, price: -5, qty: 1.5, imgSrc: "javascript:alert(1)" });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.details.length >= 3);

    const created = await request(app).post("/api/product/add").set(auth(admin)).send({ ...body, price: "25000", qty: "7", isActive: false, extra: "x" });
    assert.equal(created.status, 201);
    assert.equal(created.body.product.price, 25000);
    assert.equal(created.body.product.isActive, true, "mass-assignment of isActive is ignored on create");
    assert.equal(created.body.product.extra, undefined);
    const id = created.body.product._id;

    assert.equal((await request(app).put(`/api/product/${id}`).set(auth(user)).send({ price: 1 })).status, 403);
    const upd = await request(app).put(`/api/product/${id}`).set(auth(admin)).send({ price: 24000 });
    assert.equal(upd.body.product.price, 24000);
    assert.equal((await request(app).put(`/api/product/${id}`).set(auth(admin)).send({})).status, 400);

    const del = await request(app).delete(`/api/product/${id}`).set(auth(admin));
    assert.equal(del.status, 200);
    assert.equal((await request(app).get(`/api/product/${id}`)).status, 404, "soft deleted");
    assert.equal(await models.Product.countDocuments({ _id: id }), 1, "but the row is kept for old orders");
    const adminList = await request(app).get("/api/product/admin/all").set(auth(admin));
    assert.equal(adminList.body.total, 1, "admins still see inactive products");
    assert.equal((await request(app).get("/api/product/admin/all").set(auth(user))).status, 403);
  });
});
