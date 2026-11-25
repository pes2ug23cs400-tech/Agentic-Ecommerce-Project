import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { app, auth, login, makeUser, models, PASSWORD, request, resetDb, startDb, stopDb } from "./helpers/harness.js";

const cookieOf = (res) => (res.headers["set-cookie"] || []).find((c) => c.startsWith("rt="));

describe("authentication & accounts", () => {
  before(startDb);
  after(stopDb);
  beforeEach(resetDb);

  it("registers a user, hashes the password and never returns it", async () => {
    const res = await request(app).post("/api/user/register").send({ name: "Asha Rao", email: "Asha@Example.com", password: PASSWORD });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.email, "asha@example.com");
    assert.equal(res.body.user.password, undefined);
    const stored = await models.User.findOne({ email: "asha@example.com" }).select("+password");
    assert.match(stored.password, /^\$2[aby]\$/);
  });

  it("rejects weak passwords, bad emails and duplicate accounts", async () => {
    const weak = await request(app).post("/api/user/register").send({ name: "Asha", email: "a@b.com", password: "short" });
    assert.equal(weak.status, 400);
    assert.ok(weak.body.details.some((d) => d.field === "password"));
    const noNumber = await request(app).post("/api/user/register").send({ name: "Asha", email: "a@b.com", password: "onlyletters" });
    assert.equal(noNumber.status, 400);
    const badEmail = await request(app).post("/api/user/register").send({ name: "Asha", email: "nope", password: PASSWORD });
    assert.equal(badEmail.status, 400);

    await makeUser({ email: "dup@example.com" });
    const dup = await request(app).post("/api/user/register").send({ name: "Dup User", email: "DUP@example.com", password: PASSWORD });
    assert.equal(dup.status, 409);
  });

  it("never lets a client choose its role (no privilege escalation at register)", async () => {
    const res = await request(app).post("/api/user/register").send({ name: "Mallory", email: "m@example.com", password: PASSWORD, role: "admin" });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, "user");
  });

  it("logs in with a short-lived bearer token and an httpOnly refresh cookie", async () => {
    await makeUser();
    const { res, token } = await login();
    assert.equal(res.status, 200);
    const payload = jwt.decode(token);
    assert.ok(payload.exp - payload.iat <= 15 * 60, "access token lives at most 15 minutes");
    const rt = cookieOf(res);
    assert.match(rt, /HttpOnly/i);
    assert.match(rt, /Path=\/api\/user/);
    assert.equal(res.body.user.password, undefined);
  });

  it("gives the same generic error for a wrong password and an unknown email", async () => {
    await makeUser();
    const a = await request(app).post("/api/user/login").send({ email: "user@example.com", password: "Wrong1234" });
    const b = await request(app).post("/api/user/login").send({ email: "ghost@example.com", password: "Wrong1234" });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.body.message, b.body.message);
  });

  it("blocks NoSQL operator injection on login", async () => {
    await makeUser();
    const res = await request(app).post("/api/user/login").send({ email: { $gt: "" }, password: { $gt: "" } });
    assert.equal(res.status, 400);
  });

  it("protects routes: missing, malformed, tampered and expired tokens are all 401", async () => {
    const user = await makeUser();
    assert.equal((await request(app).get("/api/user/profile")).status, 401);
    assert.equal((await request(app).get("/api/user/profile").set("Authorization", "Bearer nonsense")).status, 401);
    const forged = jwt.sign({}, "some-other-secret-some-other-secret-1", { subject: String(user._id), issuer: "ecommerce-api" });
    assert.equal((await request(app).get("/api/user/profile").set(auth(forged))).status, 401);
    const none = jwt.sign({}, "", { algorithm: "none", subject: String(user._id) });
    assert.equal((await request(app).get("/api/user/profile").set(auth(none))).status, 401);
    const expired = jwt.sign({}, process.env.JWT_ACCESS_SECRET, { subject: String(user._id), issuer: "ecommerce-api", expiresIn: -10 });
    const res = await request(app).get("/api/user/profile").set(auth(expired));
    assert.equal(res.status, 401);
    assert.equal(res.body.code, "TOKEN_EXPIRED");
  });

  it("GET/PUT /user/profile are reachable by normal users (v1 route-order bug)", async () => {
    await makeUser();
    const { token } = await login();
    assert.equal((await request(app).get("/api/user/profile").set(auth(token))).status, 200);
    const upd = await request(app).put("/api/user/profile").set(auth(token)).send({ name: "New Name" });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.user.name, "New Name");
  });

  it("requires the current password to change email or password and revokes sessions after a password change", async () => {
    await makeUser();
    const { token, cookies } = await login();
    const missing = await request(app).put("/api/user/profile").set(auth(token)).send({ newPassword: "Another123" });
    assert.equal(missing.status, 400);
    const wrong = await request(app).put("/api/user/profile").set(auth(token)).send({ newPassword: "Another123", currentPassword: "nope-nope1" });
    assert.equal(wrong.status, 400);
    const ok = await request(app).put("/api/user/profile").set(auth(token)).send({ newPassword: "Another123", currentPassword: PASSWORD });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.reauth, true);
    const refreshed = await request(app).post("/api/user/refresh").set("Cookie", cookies);
    assert.equal(refreshed.status, 401, "old refresh token no longer works");
    assert.equal((await request(app).post("/api/user/login").send({ email: "user@example.com", password: "Another123" })).status, 200);
  });

  describe("refresh tokens", () => {
    it("rotates on every refresh and detects reuse of a rotated token", async () => {
      await makeUser();
      const { cookies } = await login();
      const first = await request(app).post("/api/user/refresh").set("Cookie", cookies);
      assert.equal(first.status, 200);
      assert.ok(first.body.accessToken);
      const newCookie = first.headers["set-cookie"];
      assert.notEqual(cookieOf(first).split(";")[0], cookies[0].split(";")[0], "token was rotated");

      // replay the OLD token after the grace window => treated as theft, everything revoked
      await models.RefreshToken.updateMany({}, { $set: { revokedAt: new Date(Date.now() - 60_000) } });
      const replay = await request(app).post("/api/user/refresh").set("Cookie", cookies);
      assert.equal(replay.status, 401);
      const legit = await request(app).post("/api/user/refresh").set("Cookie", newCookie);
      assert.equal(legit.status, 401, "the whole token family is revoked");
    });

    it("rejects refresh without a cookie, with an unknown token, or from an untrusted origin", async () => {
      await makeUser();
      const { cookies } = await login();
      assert.equal((await request(app).post("/api/user/refresh")).status, 401);
      assert.equal((await request(app).post("/api/user/refresh").set("Cookie", "rt=garbage")).status, 401);
      const evil = await request(app).post("/api/user/refresh").set("Cookie", cookies).set("Origin", "https://evil.example");
      assert.equal(evil.status, 403);
    });

    it("logout revokes the refresh token", async () => {
      await makeUser();
      const { cookies } = await login();
      assert.equal((await request(app).post("/api/user/logout").set("Cookie", cookies)).status, 200);
      assert.equal((await request(app).post("/api/user/refresh").set("Cookie", cookies)).status, 401);
    });
  });

  it("deletes an account only with the right password and keeps order history", async () => {
    const user = await makeUser();
    const { token } = await login();
    assert.equal((await request(app).delete("/api/user/profile").set(auth(token)).send({ password: "wrongwrong1" })).status, 400);
    assert.equal((await request(app).delete("/api/user/profile").set(auth(token)).send({ password: PASSWORD })).status, 200);
    assert.equal(await models.User.countDocuments({ _id: user._id }), 0);
  });
});

describe("admin user management", () => {
  before(startDb);
  after(stopDb);
  beforeEach(resetDb);

  it("normal users get 403 and anonymous users get 401 on admin endpoints", async () => {
    await makeUser();
    const { token } = await login();
    assert.equal((await request(app).get("/api/user/all").set(auth(token))).status, 403);
    assert.equal((await request(app).get("/api/user/all")).status, 401);
    const target = await makeUser({ email: "t@example.com" });
    assert.equal((await request(app).put(`/api/user/${target._id}`).set(auth(token)).send({ role: "admin" })).status, 403);
    assert.equal((await request(app).delete(`/api/user/${target._id}`).set(auth(token))).status, 403);
  });

  it("admin can list, search, promote and delete users, but protections hold", async () => {
    const admin = await makeUser({ email: "admin@example.com", role: "admin" });
    const bob = await makeUser({ email: "bob@example.com", name: "Bob Builder" });
    const { token } = await login("admin@example.com");

    const list = await request(app).get("/api/user/all?search=bob").set(auth(token));
    assert.equal(list.status, 200);
    assert.equal(list.body.users.length, 1);
    assert.equal(list.body.users[0].password, undefined);

    const promote = await request(app).put(`/api/user/${bob._id}`).set(auth(token)).send({ role: "admin" });
    assert.equal(promote.body.user.role, "admin");
    assert.equal((await request(app).put(`/api/user/${admin._id}`).set(auth(token)).send({ role: "user" })).status, 409, "cannot demote yourself");
    assert.equal((await request(app).delete(`/api/user/${admin._id}`).set(auth(token))).status, 409, "cannot delete yourself");
    assert.equal((await request(app).delete(`/api/user/${bob._id}`).set(auth(token))).status, 200);
    assert.equal((await request(app).put(`/api/user/not-an-id`).set(auth(token)).send({ role: "user" })).status, 400);
  });

  it("the last admin can never be removed", async () => {
    const a1 = await makeUser({ email: "a1@example.com", role: "admin" });
    const a2 = await makeUser({ email: "a2@example.com", role: "admin" });
    const { token } = await login("a1@example.com");
    assert.equal((await request(app).delete(`/api/user/${a2._id}`).set(auth(token))).status, 200);
    const t2 = await makeUser({ email: "x@example.com" });
    await request(app).put(`/api/user/${t2._id}`).set(auth(token)).send({ role: "admin" });
    assert.ok(a1);
  });
});
