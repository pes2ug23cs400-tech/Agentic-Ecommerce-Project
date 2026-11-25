import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  app, auth, fakeGateway, login, makeAddress, makeProduct, makeUser, models, request, resetDb, sign, startDb, stopDb, webhookSig,
} from "./helpers/harness.js";

let user, token, address, calls;

async function fillCart(items) {
  for (const [product, qty] of items) await request(app).post("/api/cart/add").set(auth(token)).send({ productId: String(product._id), qty });
}
const checkout = (t = token, addressId = address._id) => request(app).post("/api/payment/checkout").set(auth(t)).send({ addressId: String(addressId) });
const verify = (c, paymentId = "pay_123", t = token, sig) =>
  request(app).post("/api/payment/verify-payment").set(auth(t)).send({
    razorpay_order_id: c.razorpayOrderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: sig ?? sign(c.razorpayOrderId, paymentId),
  });

describe("payments", () => {
  before(startDb);
  after(stopDb);
  beforeEach(async () => {
    await resetDb();
    calls = fakeGateway();
    user = await makeUser();
    token = (await login()).token;
    address = await makeAddress(user._id);
  });

  describe("POST /payment/checkout", () => {
    it("requires login", async () => {
      assert.equal((await request(app).post("/api/payment/checkout").send({ addressId: String(address._id) })).status, 401);
    });

    it("computes the amount on the server from product prices (client-sent amounts are ignored)", async () => {
      const a = await makeProduct({ price: 499.5, title: "Alpha" });
      const b = await makeProduct({ price: 100, title: "Bravo" });
      await fillCart([[a, 2], [b, 1]]);
      const res = await request(app).post("/api/payment/checkout").set(auth(token))
        .send({ addressId: String(address._id), amount: 1, cartItems: [], userId: "someone-else", price: 0 });
      assert.equal(res.status, 201);
      assert.equal(res.body.amountPaise, 109900); // (499.5*2 + 100) * 100
      assert.equal(calls.orders[0].amount, 109900);
      assert.equal(calls.orders[0].currency, "INR");
      assert.equal(res.body.keyId, process.env.RAZORPAY_KEY_ID);
      assert.equal(JSON.stringify(res.body).includes(process.env.RAZORPAY_KEY_SECRET), false, "secret never leaves the server");
      const order = await models.Order.findById(res.body.orderId);
      assert.equal(String(order.user), String(user._id), "buyer comes from the token");
      assert.equal(order.status, "created");
      assert.equal(order.items.length, 2);
      assert.equal(order.shippingAddress.city, "Pune");
    });

    it("rejects an empty cart, someone else's address, unknown addresses and unavailable stock", async () => {
      assert.equal((await checkout()).status, 400);
      const p = await makeProduct({ qty: 2 });
      await fillCart([[p, 2]]);
      const other = await makeUser({ email: "o@example.com" });
      const foreign = await makeAddress(other._id);
      assert.equal((await checkout(token, foreign._id)).status, 404);
      assert.equal((await checkout(token, "000000000000000000000000")).status, 404);
      await models.Product.updateOne({ _id: p._id }, { $set: { qty: 1 } });
      const res = await checkout();
      assert.equal(res.status, 409);
      assert.equal(res.body.code, "CART_UNAVAILABLE");
      assert.equal(calls.orders.length, 0, "no gateway order is created for an unfulfillable cart");
    });

    it("returns 502 if the gateway is down and creates no order", async () => {
      calls = fakeGateway({ failCreate: true });
      await fillCart([[await makeProduct(), 1]]);
      const res = await checkout();
      assert.equal(res.status, 502);
      assert.equal(await models.Order.countDocuments({}), 0);
    });
  });

  describe("POST /payment/verify-payment", () => {
    it("rejects forged signatures and creates no paid order (v1 accepted anything)", async () => {
      const p = await makeProduct({ qty: 5 });
      await fillCart([[p, 1]]);
      const c = (await checkout()).body;
      for (const sig of ["deadbeef", sign(c.razorpayOrderId, "pay_other"), sign(c.razorpayOrderId, "pay_123", "wrong-secret"), "x".repeat(64)]) {
        const res = await verify(c, "pay_123", token, sig);
        assert.equal(res.status, 400);
        assert.equal(res.body.code, "INVALID_SIGNATURE");
      }
      const order = await models.Order.findById(c.orderId);
      assert.equal(order.status, "created");
      assert.equal((await models.Product.findById(p._id)).qty, 5, "stock untouched");
      assert.equal((await models.Cart.findOne({ userId: user._id })).items.length, 1, "cart untouched");
    });

    it("requires login and only the owner can complete an order", async () => {
      await fillCart([[await makeProduct(), 1]]);
      const c = (await checkout()).body;
      assert.equal((await request(app).post("/api/payment/verify-payment").send({ razorpay_order_id: c.razorpayOrderId, razorpay_payment_id: "p", razorpay_signature: sign(c.razorpayOrderId, "p") })).status, 401);
      await makeUser({ email: "thief@example.com" });
      const thief = (await login("thief@example.com")).token;
      assert.equal((await verify(c, "pay_123", thief)).status, 404);
    });

    it("on a valid signature: marks paid, deducts stock, empties the cart, stores ids but hides the signature", async () => {
      const p = await makeProduct({ qty: 5, price: 100 });
      await fillCart([[p, 2]]);
      const c = (await checkout()).body;
      const res = await verify(c);
      assert.equal(res.status, 200);
      assert.equal(res.body.order.status, "paid");
      assert.equal(res.body.order.amount, 200);
      assert.equal(res.body.order.razorpay.paymentId, "pay_123");
      assert.equal(res.body.order.razorpay.signature, undefined);
      assert.equal((await models.Product.findById(p._id)).qty, 3);
      assert.equal((await models.Cart.findOne({ userId: user._id })).items.length, 0);

      const mine = await request(app).get("/api/payment/userorder").set(auth(token));
      assert.equal(mine.body.orders.length, 1);
      assert.equal((await request(app).get(`/api/payment/order/${c.orderId}`).set(auth(token))).status, 200);
    });

    it("is idempotent: verifying twice (or in parallel) deducts stock exactly once", async () => {
      const p = await makeProduct({ qty: 5 });
      await fillCart([[p, 2]]);
      const c = (await checkout()).body;
      const [r1, r2, r3] = await Promise.all([verify(c), verify(c), verify(c)]);
      assert.ok([r1, r2, r3].every((r) => [200, 202].includes(r.status)), "no request fails or double-processes");
      assert.equal((await verify(c)).status, 200);
      assert.equal((await models.Product.findById(p._id)).qty, 3, "stock deducted once, not 2 or 4 times");
      assert.equal(await models.Order.countDocuments({ status: "paid" }), 1);
    });

    it("refunds automatically when stock ran out between checkout and payment", async () => {
      const a = await makeProduct({ qty: 3, title: "Alpha" });
      const b = await makeProduct({ qty: 3, title: "Bravo" });
      await fillCart([[a, 2], [b, 2]]);
      const c = (await checkout()).body;
      await models.Product.updateOne({ _id: b._id }, { $set: { qty: 1 } }); // someone else bought it first
      const res = await verify(c);
      assert.equal(res.status, 409);
      assert.equal(res.body.code, "OUT_OF_STOCK_REFUND");
      assert.equal(res.body.order.status, "refunded");
      assert.equal(calls.refunds.length, 1);
      assert.equal(calls.refunds[0].paymentId, "pay_123");
      assert.equal(calls.refunds[0].amount, c.amountPaise);
      assert.equal((await models.Product.findById(a._id)).qty, 3, "partial stock deduction was rolled back");
      assert.equal((await models.Product.findById(b._id)).qty, 1);
    });

    it("flags refund_pending (not silently lost) when the refund call fails", async () => {
      calls = fakeGateway({ failRefund: true });
      const p = await makeProduct({ qty: 2 });
      await fillCart([[p, 2]]);
      const c = (await checkout()).body;
      await models.Product.updateOne({ _id: p._id }, { $set: { qty: 0 } });
      const res = await verify(c);
      assert.equal(res.status, 409);
      assert.equal(res.body.order.status, "refund_pending");
    });

    it("the same payment id cannot be attached to two orders", async () => {
      const p = await makeProduct({ qty: 10 });
      await fillCart([[p, 1]]);
      const c1 = (await checkout()).body;
      assert.equal((await verify(c1, "pay_same")).status, 200);
      await fillCart([[p, 1]]);
      const c2 = (await checkout()).body;
      const res = await verify(c2, "pay_same");
      assert.equal(res.status, 409, "unique index on razorpay.paymentId");
      assert.equal((await models.Product.findById(p._id)).qty, 9, "no extra stock deducted");
    });
  });

  describe("POST /payment/webhook", () => {
    const send = (event, { sig, raw } = {}) => {
      const body = raw ?? JSON.stringify(event);
      return request(app).post("/api/payment/webhook").set("Content-Type", "application/json").set("x-razorpay-signature", sig ?? webhookSig(body)).send(body);
    };
    const captured = (c, over = {}) => ({
      event: "payment.captured",
      payload: { payment: { entity: { id: "pay_wh1", order_id: c.razorpayOrderId, amount: c.amountPaise, currency: "INR", ...over } } },
    });

    it("rejects missing or wrong signatures", async () => {
      assert.equal((await request(app).post("/api/payment/webhook").set("Content-Type", "application/json").send("{}")).status, 400);
      assert.equal((await send({ event: "x" }, { sig: "abc" })).status, 400);
      assert.equal((await send({ event: "x" }, { sig: webhookSig("{}", "other-secret") })).status, 400);
    });

    it("completes the order even if the browser never called verify-payment", async () => {
      const p = await makeProduct({ qty: 4 });
      await fillCart([[p, 1]]);
      const c = (await checkout()).body;
      const res = await send(captured(c));
      assert.equal(res.status, 200);
      const order = await models.Order.findById(c.orderId);
      assert.equal(order.status, "paid");
      assert.equal(order.razorpay.paymentId, "pay_wh1");
      assert.equal((await models.Product.findById(p._id)).qty, 3);
      // replay is harmless
      assert.equal((await send(captured(c))).status, 200);
      assert.equal((await models.Product.findById(p._id)).qty, 3);
    });

    it("ignores events whose amount does not match the order", async () => {
      await fillCart([[await makeProduct({ price: 100 }), 1]]);
      const c = (await checkout()).body;
      assert.equal((await send(captured(c, { amount: 100 }))).status, 200);
      assert.equal((await models.Order.findById(c.orderId)).status, "created");
    });

    it("tolerates unknown orders / events and records failed attempts as a note only", async () => {
      assert.equal((await send(captured({ razorpayOrderId: "order_unknown", amountPaise: 1 }))).status, 200);
      await fillCart([[await makeProduct(), 1]]);
      const c = (await checkout()).body;
      const failed = { event: "payment.failed", payload: { payment: { entity: { order_id: c.razorpayOrderId, error_description: "Card declined" } } } };
      assert.equal((await send(failed)).status, 200);
      const order = await models.Order.findById(c.orderId);
      assert.equal(order.status, "created", "customer can retry inside the same Razorpay order");
      assert.match(order.statusNote, /Card declined/);
      assert.equal((await send({ event: "something.else" })).status, 200);
      assert.equal((await send(null, { raw: "not json" })).status, 400);
    });
  });

  describe("orders (admin)", () => {
    let admin;
    async function paidOrder(qty = 2) {
      const p = await makeProduct({ qty: 10, price: 100 });
      await fillCart([[p, qty]]);
      const c = (await checkout()).body;
      await verify(c);
      return { c, p };
    }
    beforeEach(async () => {
      await makeUser({ email: "admin@example.com", role: "admin" });
      admin = (await login("admin@example.com")).token;
    });

    it("only admins can list and update orders", async () => {
      const { c } = await paidOrder();
      assert.equal((await request(app).get("/api/payment/orders").set(auth(token))).status, 403);
      assert.equal((await request(app).put(`/api/payment/orders/${c.orderId}`).set(auth(token)).send({ status: "shipped" })).status, 403);
      assert.equal((await request(app).get("/api/payment/orders")).status, 401);
      const list = await request(app).get("/api/payment/orders").set(auth(admin));
      assert.equal(list.body.orders.length, 1);
      assert.equal(list.body.orders[0].razorpay.signature, undefined);
    });

    it("enforces a status state machine: paid -> shipped -> delivered, nothing else", async () => {
      const { c } = await paidOrder();
      const put = (status) => request(app).put(`/api/payment/orders/${c.orderId}`).set(auth(admin)).send({ status });
      assert.equal((await put("delivered")).status, 409, "cannot skip shipped");
      assert.equal((await put("bogus")).status, 400);
      assert.equal((await put("shipped")).body.order.status, "shipped");
      assert.equal((await put("delivered")).body.order.status, "delivered");
      assert.equal((await put("cancelled")).status, 409, "delivered orders are final");
      assert.equal((await request(app).get(`/api/payment/order/${c.orderId}`).set(auth(token))).body.order.status, "delivered");
    });

    it("cancelling a paid order restocks the items and refunds the customer", async () => {
      const { c, p } = await paidOrder(3);
      assert.equal((await models.Product.findById(p._id)).qty, 7);
      const res = await request(app).put(`/api/payment/orders/${c.orderId}`).set(auth(admin)).send({ status: "cancelled" });
      assert.equal(res.status, 200);
      assert.equal(res.body.order.status, "cancelled");
      assert.ok(res.body.order.refundId);
      assert.equal(calls.refunds.length, 1);
      assert.equal((await models.Product.findById(p._id)).qty, 10);
    });

    it("customers only ever see their own orders", async () => {
      const { c } = await paidOrder();
      await makeUser({ email: "nosy@example.com" });
      const nosy = (await login("nosy@example.com")).token;
      assert.equal((await request(app).get(`/api/payment/order/${c.orderId}`).set(auth(nosy))).status, 404);
      assert.equal((await request(app).get("/api/payment/userorder").set(auth(nosy))).body.orders.length, 0);
    });
  });
});
