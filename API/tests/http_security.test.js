import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { app, request, startDb, stopDb } from "./helpers/harness.js";

describe("HTTP hardening", () => {
  before(startDb);
  after(stopDb);

  it("serves health probes and a JSON 404", async () => {
    assert.equal((await request(app).get("/health")).body.status, "ok");
    const nf = await request(app).get("/api/nope");
    assert.equal(nf.status, 404);
    assert.equal(nf.body.success, false);
  });

  it("sets security headers and hides the framework", async () => {
    const res = await request(app).get("/health");
    assert.equal(res.headers["x-powered-by"], undefined);
    assert.equal(res.headers["x-content-type-options"], "nosniff");
    assert.ok(res.headers["strict-transport-security"]);
    assert.ok(res.headers["x-request-id"]);
  });

  it("CORS: allows the configured origin with credentials and blocks others", async () => {
    const ok = await request(app).options("/api/product/all").set("Origin", "http://localhost:5173").set("Access-Control-Request-Method", "GET");
    assert.equal(ok.headers["access-control-allow-origin"], "http://localhost:5173");
    assert.equal(ok.headers["access-control-allow-credentials"], "true");
    const bad = await request(app).get("/api/product/all").set("Origin", "https://evil.example");
    assert.equal(bad.status, 403);
    assert.equal(bad.headers["access-control-allow-origin"], undefined);
  });

  it("returns clean 400s for malformed JSON and 413 for oversized bodies", async () => {
    const bad = await request(app).post("/api/user/login").set("Content-Type", "application/json").send("{oops");
    assert.equal(bad.status, 400);
    const big = await request(app).post("/api/user/login").send({ email: "a@b.co", password: "x".repeat(40_000) });
    assert.equal(big.status, 413);
  });

  it("never leaks stack traces or internals in error responses", async () => {
    const res = await request(app).get("/api/product/not-an-id");
    assert.equal(res.status, 400);
    assert.equal(JSON.stringify(res.body).includes("node_modules"), false);
    assert.equal(res.body.stack, undefined);
  });

  it("strips unknown keys and rejects $-operators in query strings", async () => {
    const res = await request(app).get("/api/product/all?search[$ne]=x");
    assert.equal(res.status, 400);
  });
});
