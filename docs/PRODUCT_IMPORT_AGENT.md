# Product Import Agent

Discovers products from an **authorized** source, cleans them with Gemini, validates, de-duplicates and imports them into your existing `Product` collection as **inactive "pending review"** products. An admin approves them (one click, bulk) and only then they appear on the site, in carts, search and the AI chat.

## Pipeline
```
Source adapter (read-only API/feed) -> validate -> duplicate check -> Gemini enrichment -> explicit mapping + zod (same rules as admin) -> atomic import (inactive)
                                                                                                                         |
                                       every product leaves an audit record (ImportItem: imported / updated / duplicate / rejected / failed + reasons)
```
Code: `API/src/agents/productImport/` (`adapters/`, `services/`, `jobs/`, `controllers/`, `routes/`, `models/`, `utils/`). The agent does not use the product controllers; it reuses the `Product` model, the DB connection, admin auth middleware and the Gemini service.

## Sources (no scraping, ever)
| Source | When | Notes |
|---|---|---|
| `dummyjson` (default) | demos, testing the whole flow | Free, key-less sample data from dummyjson.com meant for development/testing. Prices are USD (converted with `PRODUCT_AGENT_USD_TO_INR`). **It is placeholder data, not a real supplier.** |
| `supplier` | real supply | Any authorized JSON API/feed you have access to. Configure `SUPPLIER_FEED_URL`, optional `SUPPLIER_FEED_TOKEN` (Bearer), and `SUPPLIER_FEED_FIELD_MAP` to map their field names to ours. Set `SUPPLIER_FEED_IMAGE_RIGHTS=true` **only if you may use their images**; otherwise products are rejected. Add the feed and image hosts to `PRODUCT_AGENT_ALLOWED_HOSTS`. |

Amazon: the Product Advertising API needs an approved Associates account and its terms restrict storing/re-selling its data, so it is intentionally not built in. If you get approval, add one adapter file implementing `listCategories()` and `fetchPage()` (see `adapters/sourceAdapter.js`).

Safety on the network side: https only, host allow-list, no redirects, 15 s timeout, 2 MB cap, a pause between page requests, a hard per-run item cap.

## Validation (rejections are stored with a reason)
Identifier, title, description (never invented), category, price (>0, sane, converted to INR), image URL (https, allowed host, **rights confirmed by the source adapter**), stock (must be provided and > 0; never invented; capped by `PRODUCT_AGENT_DEFAULT_STOCK_CAP`), SKU/GTIN format.

## Duplicate detection
1. `importKey` = `source:sourceId` (unique partial index + atomic upsert, so even parallel runs cannot create two copies).
2. SKU, 3. GTIN, 4. title similarity (Jaccard >= 0.8 with the same brand, >= 0.9 when brand is unknown; different brands are never duplicates).
Already-imported products are only refreshed (price and stock); admin-edited titles/descriptions are never overwritten.

## AI enrichment (Gemini)
Improves title/description, picks a category from your existing categories (or normalizes the source one) and creates tags. The output must pass a zod schema **and** safety checks: no numbers that are not in the source text, no links/HTML, category must be an existing or source category. Anything else falls back to the cleaned source text. Price, stock, images, brand, SKU always come from the source, never from AI. Source text is passed as untrusted data. A per-job AI budget (`PRODUCT_AGENT_MAX_AI_CALLS`) caps cost. Requires `AI_ASSISTANT_ENABLED=true` and `GEMINI_API_KEY`; without them the agent still works using the fallback.

## Jobs and automation (no Redis needed)
A MongoDB-backed queue + in-process worker + `node-cron` schedule. This is enough for one or a few API instances and needs no extra service. Features: atomic job claim (two workers never run one job), heartbeat and stale-job recovery, retries with exponential backoff (429/5xx/timeouts; max `PRODUCT_AGENT_MAX_ATTEMPTS`), per-product failure isolation, pause/resume (resumes from the saved position), cancel, one active job at a time, schedule de-duplication across instances. If you later need heavy throughput, BullMQ + Redis can replace `jobs/jobService.js` without touching the other modules.

## Admin API (all require admin login)
| Method & path | Purpose |
|---|---|
| `POST /api/admin/product-agent/start` `{category?, query?, limit?}` | queue an import (202) |
| `GET  /status` | automation state, running job, counts |
| `GET  /history` | past jobs with stats |
| `POST /pause`, `POST /resume` | stop/continue automation and running jobs |
| `POST /jobs/:id/cancel` | cancel a job |
| `GET  /items?status=&job=` | audit trail (imported/updated/duplicate/rejected/failed) |
| `GET  /errors` | failed jobs and products |
| `GET  /products?review=pending\|approved\|rejected` | imported products |
| `POST /approve`, `POST /reject` `{ids[]}` | review (approve makes a product live) |
| `GET  /source-categories` | categories offered by the source |
| `GET/PUT /settings` | automation on/off, cron schedule, categories, per-run limit |

Dashboard: **Admin -> Import Agent** (start, pause/resume, category/keyword, pending review with bulk approve/reject, live, duplicates, rejected, history, errors, automation settings).

## Configuration
See `API/.env.example` (`PRODUCT_AGENT_*`, `SUPPLIER_FEED_*`). The agent is **off by default** (`PRODUCT_AGENT_ENABLED=false`).

## Turning it on
1. Render: set `PRODUCT_AGENT_ENABLED=true` (and, for AI cleanup, `AI_ASSISTANT_ENABLED=true` + `GEMINI_API_KEY`). Redeploy API + Client together.
2. Log in as admin -> Admin -> Import Agent -> choose a category -> **Start import**.
3. Review the **Pending review** list, approve what you want. Approved products are immediately visible in listings, search, cart and the AI chat.
4. Optional: Automation tab -> enable schedule.

## Chatbot (existing assistant)
No new chatbot. The assistant reads the same Product collection through the same services, so approved products are searchable, show live price/stock, and inactive/unavailable ones are never recommended. (Tested.)

## Limits you should know
* Tested with a scripted fake source and fake Gemini and an in-memory MongoDB driver; the live DummyJSON/Gemini calls could not be run from the build sandbox. Run once with a small limit (e.g. 5 items) and inspect the Pending list before enabling the schedule.
* DummyJSON data is demo data. Do not sell "products" you cannot actually supply.
* The worker runs inside the API process: on Render's free tier the service sleeps when idle, so scheduled runs only happen while it is awake.
