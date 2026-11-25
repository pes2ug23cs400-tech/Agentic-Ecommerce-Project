# What changed in v2 – every original limitation and its fix

Source of truth for the "before" column: the documentation generated from the original code (`MERN_Ecommerce_Interview_Documentation.md`, `project-docs/`).

## Critical security / money bugs
| # | v1 problem | v2 fix | Where |
|---|---|---|---|
| 1 | Razorpay signature stored but **never verified**; any request could create a "paid" order | HMAC-SHA256(`order_id\|payment_id`) verified with `timingSafeEqual`; order is only marked paid after a valid signature | `services/payment.service.js` |
| 2 | `/checkout` and `/verify-payment` were **unauthenticated** | Both require login; buyer identity comes from the token, never the body | `routes/payment.routes.js` |
| 3 | Checkout `amount` and cart prices were **client-supplied** | Cart stores only `productId` + `qty`; price, title, image, stock are read from `Product`; amount computed in integer paise on the server | `services/cart.service.js`, `payment.service.js` |
| 4 | No stock control; `qty` was stored but never enforced | Stock validated on add-to-cart and checkout; atomic conditional decrement (`qty >= n`) after payment; out-of-stock-after-payment triggers an automatic refund | `payment.service.js` |
| 5 | Order created only if the browser came back (closed tab = lost order) | Razorpay **webhook** (`payment.captured` / `order.paid` / `payment.failed`) finalises orders independently; idempotent claim prevents double processing | `payment.controller.js` |
| 6 | Duplicate payment ids possible | Unique partial indexes on `razorpay.orderId` / `razorpay.paymentId` | `models/Order.js` |
| 7 | Admin endpoints public in the GitHub `HEAD` version; `ADMIN_EMAIL` auto-promoted at register | All admin routes `authenticate` + `adminOnly` (role re-read from DB each request); admin created by seed script only; last-admin and self-demotion/deletion blocked | `routes/*`, `scripts/seed-admin.js` |
| 8 | JWT secret fell back to `"secret"`; `.env` name mismatch (`JWT_SECRET` vs `JWT_SECRET_KEY`) | One variable `JWT_ACCESS_SECRET`; app **refuses to start** if missing/short | `config/env.js` |
| 9 | 365-day JWT in `localStorage` (XSS = year-long takeover) | 15-min access token held in memory + rotating httpOnly refresh cookie with reuse detection | `token.service.js`, `Client/src/api/client.js` |
| 10 | `origin:true` CORS | Exact-origin whitelist (`CORS_ORIGINS`) | `app.js` |
| 11 | No validation; `req.body` passed straight to `findByIdAndUpdate` (mass assignment, e.g. self-promotion to admin) | zod schemas on every route, unknown keys stripped, field whitelists; NoSQL-operator rejection | `validators/*`, `middleware/sanitize.js` |
| 12 | No rate limiting / helmet / body limits | helmet, global + per-route limiters (login, register, refresh, checkout), 20 kb JSON limit | `middleware/rateLimit.js`, `app.js` |
| 13 | Search used raw user input in regex | Escaped; query-string operators rejected | `utils/escapeRegex.js` |

## Functional bugs
| # | v1 problem | v2 fix |
|---|---|---|
| 14 | `PUT/DELETE /user/profile` shadowed by `/:id` (always 403) | Profile routes declared before `/:id` (regression test) |
| 15 | Cart `+` button sent wrong price (cart stored line totals) | No prices in the cart at all |
| 16 | Add to Cart / Buy Now did nothing on detail, search, related | One `AddToCartButton` used everywhere |
| 17 | Address list stale after saving; used "newest address" implicitly | Explicit address selection at checkout, default address, ownership checks, cap per user |
| 18 | Cart cleared client-side without awaiting; failure/cancel silent | Server clears cart on successful finalise; dismiss/failure/timeout all show a message |
| 19 | Server listened before DB connected | Connect first, then listen; `/health` and `/ready`; graceful shutdown |
| 20 | Inconsistent error shapes, missing `try/catch`, 500s for not-found | Central error handler, consistent `{success,message,code,details}` |
| 21 | `Payment` schema `strict:false`, `userId` stored as string, status free text | Real `Order` schema (ObjectId refs, snapshot items, status enum + state machine) |
| 22 | Deleting a product broke carts/orders | Soft delete (`isActive`); order items are snapshots |

## Frontend limitations
| # | v1 problem | v2 fix |
|---|---|---|
| 23 | API URL hard-coded in two files | `VITE_API_URL` through one axios instance |
| 24 | No route guards, loading, empty or error states, no 404 | `ProtectedRoute`/`AdminRoute`, skeletons, empty states, retry banners, `NotFound`, `ErrorBoundary` |
| 25 | All products loaded at once; filtering client-side; magic price chips | Server-side search/category/price/stock/sort + pagination in the URL |
| 26 | Razorpay script in `index.html`; placeholder prefill | Loaded on demand; prefill from the logged-in user and chosen address |
| 27 | Confirmation page showed `userOrder[0]` | `/orderConfirmation/:id` with polling while the webhook completes |
| 28 | `prompt()`/page reload in admin; clickable `div`s, duplicate ids, bad labels | Tabbed admin (products/users/orders, paginated), real buttons/labels, skip link, aria |
| 29 | Profile edit/delete returned 403 | Working account page: profile edit (current password required for email/password changes), delete with password, address CRUD, order history |

## Ops
Dockerfile (non-root, healthcheck), `docker-compose.yml` (Mongo replica set), `render.yaml`, GitHub Actions CI, structured logs with secret redaction, `.env.example`, migration script (`npm run migrate:v2 -- --dry-run`), 57 automated API tests.
