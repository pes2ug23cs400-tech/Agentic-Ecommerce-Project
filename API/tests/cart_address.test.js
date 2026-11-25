import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { app, auth, login, makeAddress, makeProduct, makeUser, models, request, resetDb, startDb, stopDb } from "./helpers/harness.js";

describe("cart", () => {
  let token, user;
  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await resetDb();
    user = await makeUser();
    token = (await login()).token;
  });

  it("requires authentication on every cart route (v1 had an open duplicate route)", async () => {
    for (const [m, p] of [["get", "/api/cart/user"], ["post", "/api/cart/add"], ["post", "/api/cart/decrease-qty"], ["delete", "/api/cart/clear"], ["delete", "/api/cart/remove/000000000000000000000000"]]) {
      assert.equal((await request(app)[m](p)).status, 401, `${m} ${p}`);
    }
  });

  it("prices come from the database, never from the request", async () => {
    const p = await makeProduct({ price: 250 });
    const res = await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(p._id), qty: 2, price: 1, title: "HACKED", imgSrc: "https://evil.example/x.png" });
    assert.equal(res.status, 201);
    const line = res.body.cart.items[0];
    assert.equal(line.price, 250);
    assert.equal(line.title, "Test Phone");
    assert.equal(line.lineTotal, 500);
    assert.equal(res.body.cart.totalPrice, 500);
    const stored = (await models.Cart.findOne({ userId: user._id })).toObject();
    assert.deepEqual(Object.keys(stored.items[0]).sort(), ["productId", "qty"]);
  });

  it("adding twice increments, '+' is exact for any number of clicks (v1 price explosion bug)", async () => {
    const p = await makeProduct({ price: 100, qty: 20 });
    let last;
    for (let i = 1; i <= 5; i++) {
      last = await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(p._id), qty: 1 });
      assert.equal(last.body.cart.items[0].lineTotal, 100 * i);
    }
    assert.equal(last.body.cart.totalQty, 5);
    assert.equal(last.body.cart.totalPrice, 500);
  });

  it("enforces stock and the per-item maximum", async () => {
    const p = await makeProduct({ qty: 3 });
    const over = await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(p._id), qty: 4 });
    assert.equal(over.status, 409);
    assert.match(over.body.message, /Only 3 left/);
    await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(p._id), qty: 3 });
    assert.equal((await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(p._id), qty: 1 })).status, 409);

    const big = await makeProduct({ qty: 500, title: "Bulk" });
    assert.equal((await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(big._id), qty: 11 })).status, 400);
    const out = await makeProduct({ qty: 0, title: "Sold Out" });
    const so = await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(out._id) });
    assert.equal(so.status, 409);
    assert.match(so.body.message, /out of stock/i);
  });

  it("rejects unknown, inactive and malformed products, and bad quantities", async () => {
    const inactive = await makeProduct({ isActive: false });
    assert.equal((await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(inactive._id) })).status, 404);
    assert.equal((await request(app).post("/api/cart/add").set(auth(token)).send({ productId: "123" })).status, 400);
    const p = await makeProduct();
    for (const qty of [0, -1, 1.5, "abc"]) {
      assert.equal((await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(p._id), qty })).status, 400, `qty=${qty}`);
    }
  });

  it("decreases, removes and clears; carts are isolated per user", async () => {
    const p = await makeProduct({ qty: 10 });
    await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(p._id), qty: 3 });
    const dec = await request(app).post("/api/cart/decrease-qty").set(auth(token)).send({ productId: String(p._id), qty: 1 });
    assert.equal(dec.body.cart.items[0].qty, 2);
    const gone = await request(app).post("/api/cart/decrease-qty").set(auth(token)).send({ productId: String(p._id), qty: 5 });
    assert.equal(gone.body.cart.items.length, 0, "decreasing past zero removes the line");
    assert.equal((await request(app).post("/api/cart/decrease-qty").set(auth(token)).send({ productId: String(p._id) })).status, 404);

    await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(p._id), qty: 2 });
    await makeUser({ email: "other@example.com" });
    const other = (await login("other@example.com")).token;
    assert.equal((await request(app).get("/api/cart/user").set(auth(other))).body.cart.items.length, 0);

    assert.equal((await request(app).delete(`/api/cart/remove/${p._id}`).set(auth(token))).body.cart.items.length, 0);
    await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(p._id), qty: 2 });
    assert.equal((await request(app).delete("/api/cart/clear").set(auth(token))).body.cart.items.length, 0);
    assert.equal((await request(app).get("/api/cart/user").set(auth(token))).status, 200, "empty cart is 200, not 400");
  });

  it("flags items whose product was removed or sold out instead of silently charging", async () => {
    const p = await makeProduct({ qty: 5, price: 10 });
    await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(p._id), qty: 3 });
    await models.Product.updateOne({ _id: p._id }, { $set: { qty: 1 } });
    let view = (await request(app).get("/api/cart/user").set(auth(token))).body.cart;
    assert.equal(view.hasIssues, true);
    assert.equal(view.items[0].available, false);
    assert.equal(view.totalPrice, 0);
    await models.Product.updateOne({ _id: p._id }, { $set: { qty: 5, isActive: false } });
    view = (await request(app).get("/api/cart/user").set(auth(token))).body.cart;
    assert.equal(view.items[0].title, "Test Phone", "title still comes from the product row");
    assert.equal(view.items[0].available, false);
  });
});

describe("addresses", () => {
  const valid = { fullName: "Asha Rao", address: "221B Baker Street", phoneNumber: "+91 98765 43210", city: "Pune", state: "MH", country: "India", pincode: "411001" };
  let token, user;
  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await resetDb();
    user = await makeUser();
    token = (await login()).token;
  });

  it("creates addresses (first becomes default), validates input and lists them", async () => {
    const bad = await request(app).post("/api/address/add").set(auth(token)).send({ ...valid, phoneNumber: "abc", pincode: "!!" });
    assert.equal(bad.status, 400);
    const a = await request(app).post("/api/address/add").set(auth(token)).send({ ...valid, pincode: 411001 });
    assert.equal(a.status, 201);
    assert.equal(a.body.address.isDefault, true);
    const b = await request(app).post("/api/address/add").set(auth(token)).send({ ...valid, city: "Mumbai", isDefault: true });
    assert.equal(b.body.address.isDefault, true);
    const list = await request(app).get("/api/address/get").set(auth(token));
    assert.equal(list.body.addresses.length, 2);
    assert.equal(list.body.addresses.filter((x) => x.isDefault).length, 1, "only one default");
    assert.equal(list.body.addresses[0].city, "Mumbai");
  });

  it("users cannot read, edit or delete each other's addresses and cannot reassign userId", async () => {
    const mine = await makeAddress(user._id);
    const other = await makeUser({ email: "other@example.com" });
    const otherToken = (await login("other@example.com")).token;
    assert.equal((await request(app).put(`/api/address/${mine._id}`).set(auth(otherToken)).send({ city: "Hacked" })).status, 404);
    assert.equal((await request(app).delete(`/api/address/${mine._id}`).set(auth(otherToken))).status, 404);
    assert.equal((await request(app).get("/api/address/get").set(auth(otherToken))).body.addresses.length, 0);

    const upd = await request(app).put(`/api/address/${mine._id}`).set(auth(token)).send({ city: "Nashik", userId: String(other._id) });
    assert.equal(upd.status, 200);
    assert.equal(String((await models.Address.findById(mine._id)).userId), String(user._id));
    assert.equal((await request(app).delete(`/api/address/${mine._id}`).set(auth(token))).status, 200);
  });

  it("caps the number of saved addresses", async () => {
    for (let i = 0; i < 10; i++) await makeAddress(user._id);
    assert.equal((await request(app).post("/api/address/add").set(auth(token)).send(valid)).status, 409);
  });
});
