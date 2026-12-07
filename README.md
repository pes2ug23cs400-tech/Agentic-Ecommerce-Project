# MERN Shop v2 (production-hardened)

React 19 + Vite client, Express 5 + Mongoose API, Razorpay payments. Same features and look as the original project, rebuilt so money, auth and data are handled safely. See **[FIXES.md](FIXES.md)** for every bug/limitation that was fixed.

```
API/      Express API  (src/{config,middleware,models,validators,services,controllers,routes}, scripts/, tests/)
Client/   React SPA    (src/{api,context,components,pages,utils})
```

## Run locally
Prerequisites: Node 20+ and MongoDB (local, Atlas, or `docker compose up mongo`).

```bash
# API
cd API && cp .env.example .env     # fill in secrets (see below)
npm install
npm run seed:admin                  # creates the admin from ADMIN_EMAIL / ADMIN_PASSWORD
npm run seed:products               # optional demo catalogue
npm run dev                         # http://localhost:5000

# Client
cd ../Client && cp .env.example .env
npm install && npm run dev          # http://localhost:5173
```
Or everything in containers: `cp API/.env.example API/.env && docker compose up --build`.

## Environment variables (API)
| Variable | Required | Notes |
|---|---|---|
| `MONGODB_URI` | yes | Atlas string in production |
| `JWT_ACCESS_SECRET` | yes | ≥ 32 chars; `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `CORS_ORIGINS` | yes (prod) | Comma-separated exact frontend origins |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | yes | Use `rzp_test_…` until you go live |
| `RAZORPAY_WEBHOOK_SECRET` | yes in prod | Same value you enter in the Razorpay dashboard |
| `TRUST_PROXY` | prod | `1` on Render |
| `USE_TRANSACTIONS` | optional | Defaults to true in production (needs replica set – Atlas is one) |
| `JWT_ACCESS_EXPIRES_IN`, `REFRESH_TOKEN_DAYS`, `BCRYPT_ROUNDS`, `LOG_LEVEL`, `COOKIE_SAMESITE` | optional | See `.env.example` |

Client: `VITE_API_URL` (e.g. `https://your-api.onrender.com/api`).

## Deploy
1. **MongoDB Atlas** – create a cluster, a DB user, and allow the API's egress IPs (or `0.0.0.0/0` on the free tier).
2. **API on Render** – "New → Blueprint" using `render.yaml` (or a Web Service with root `API`, build `npm ci --omit=dev`, start `npm start`). Set the `sync:false` variables. Health check: `/ready`.
3. **Client on Vercel** – root `Client`, build `npm run build`, output `dist`, env `VITE_API_URL`. `vercel.json` already contains the SPA rewrite.
4. Put the Vercel URL in the API's `CORS_ORIGINS`.
5. **Razorpay webhook** – Dashboard → Settings → Webhooks → URL `https://<api-host>/api/payment/webhook`, secret = `RAZORPAY_WEBHOOK_SECRET`, events `payment.captured`, `order.paid`, `payment.failed`.
6. Create the admin once: run `npm run seed:admin` with `MONGODB_URI`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` set (Render shell or locally).

> **Cookies across domains.** The refresh token is an httpOnly cookie. With the API and client on different registrable domains (onrender.com vs vercel.app) the cookie is "third-party" and some browsers (Safari, Chrome with tracking protection) may block it, so users would need to log in again after a reload. For a robust setup serve both from one site (e.g. `shop.example.com` and `api.example.com`) – the API then sets `SameSite=None; Secure` automatically in production, and it works the same.

## AI shopping assistant
A Gemini function-calling agent inside the store: a floating **Ask AI** chat for logged-in customers that can search, compare, check stock, recommend, show the cart, track orders, and **request** adding to cart (the customer must press Confirm). It never pays, never edits accounts, and the Gemini key lives only on the server. Full details, API reference and deployment steps: **[docs/AI_ASSISTANT.md](docs/AI_ASSISTANT.md)**.

Turn on: set `GEMINI_API_KEY` and `AI_ASSISTANT_ENABLED=true` on the API (Render), run `cd API && npm run ai:check`, redeploy API and Client together. Off by default; when off (or when Gemini is down) the shop works normally and the chat button is hidden.

## Product Import Agent
An admin-only agent (**Admin -> Import Agent**) that discovers products from an authorized source, cleans them with Gemini, validates and de-duplicates them, and imports them as *inactive, pending review* products you approve. Off by default (`PRODUCT_AGENT_ENABLED`). Details, API and setup: **[docs/PRODUCT_IMPORT_AGENT.md](docs/PRODUCT_IMPORT_AGENT.md)**.

## Migrating existing v1 data
```bash
cd API
npm run migrate:v2 -- --dry-run   # shows what would change
npm run migrate:v2                # lowercases emails, adds isActive, normalises carts, converts payments -> orders
```
Take a backup/snapshot first. Existing bcrypt hashes keep working; users from v1 should be asked to reset passwords if you rotated secrets.

## Tests and checks
```bash
cd API && npm test                 # 155 tests (57 shop + 65 AI + 33 import agent): auth, refresh rotation, NoSQL injection, privilege escalation,
                                   # catalog, cart pricing/stock, addresses, payments, webhook, refunds, HTTP hardening
cd Client && npm run lint && npm run build
```
**Honest note:** the API test-suite runs against an in-memory MongoDB-compatible driver (no mongod could be downloaded in the build sandbox), and Razorpay is stubbed. Before going live, run the suite once against a real MongoDB (`MONGO_TEST_URI=mongodb://… npm test`) and complete one Razorpay **test-mode** purchase end-to-end (including the webhook).

## Security checklist before launch
- **Rotate every secret that was in the old `.env`** (JWT secret, Razorpay keys, Mongo password) – treat them as leaked.
- Use live Razorpay keys only in production env vars; never commit `.env`.
- Keep `NODE_ENV=production` (enables secure cookies, hides error details, enforces webhook secret).
- Enable Atlas backups and alerts; watch logs for `refund_pending` orders (refund API failed – complete it in the Razorpay dashboard, then mark the order refunded in Admin).

## API summary
`/api/user` register · login · refresh · logout · profile (GET/PUT/DELETE) · admin: all, :id
`/api/product` all (search, category, minPrice, maxPrice, inStock, sort, page) · categories · :id · admin: admin/all, add, :id
`/api/cart` user · add · decrease-qty · remove/:productId · clear
`/api/address` get · add · :id
`/api/payment` checkout · verify-payment · webhook · userorder · order/:id · admin: orders, orders/:id
Probes: `/health`, `/ready`.
