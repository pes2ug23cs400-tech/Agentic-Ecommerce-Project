import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { models, resetDb, startDb, stopDb } from "./helpers/harness.js";

describe("test harness (fake driver sanity)", () => {
  before(startDb);
  after(stopDb);
  beforeEach(resetDb);

  it("creates, finds, updates with $inc/$push/$pull and enforces unique indexes", async () => {
    const u = await models.User.create({ name: "A B", email: "A@Example.com", password: "x" });
    assert.equal(u.email, "a@example.com");
    await assert.rejects(models.User.create({ name: "C D", email: "a@example.com", password: "y" }), (e) => e.code === 11000);

    const p = await models.Product.create({ title: "T1", description: "desc long", price: 5, category: "c1", qty: 3, imgSrc: "https://x.io/a.png" });
    const r = await models.Product.updateOne({ _id: p._id, qty: { $gte: 2 } }, { $inc: { qty: -2 } });
    assert.equal(r.modifiedCount, 1);
    const r2 = await models.Product.updateOne({ _id: p._id, qty: { $gte: 2 } }, { $inc: { qty: -2 } });
    assert.equal(r2.modifiedCount, 0);
    assert.equal((await models.Product.findById(p._id)).qty, 1);

    const cart = new models.Cart({ userId: u._id, items: [] });
    cart.items.push({ productId: p._id, qty: 2 });
    await cart.save();
    const loaded = await models.Cart.findOne({ userId: u._id });
    assert.equal(loaded.items[0].qty, 2);
    loaded.items[0].qty = 4;
    await loaded.save();
    await models.Cart.updateOne({ userId: u._id }, { $pull: { items: { productId: p._id } } });
    assert.equal((await models.Cart.findOne({ userId: u._id })).items.length, 0);
    assert.equal((await models.User.findOne({ email: "a@example.com" }))?.password, undefined, "select:false is honoured");
  });
});
