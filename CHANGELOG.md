# Changelog
## Unreleased (branch ai-assistant)
- AI shopping assistant complete: 8 tools (search, details, compare, inventory, recommendations, cart, order tracking, add-to-cart with confirmation), agent loop with step/tool/time limits, `Conversation` + `AiUsage` models, `/api/assistant/{chat,confirm,conversations}`, per-user rate limit + daily cap, React chat widget (cards, comparison, confirm bar, history), optional product `specs`, atomic concurrency-safe `cart.addItem`, 122 API tests + 10 client tests (vitest).
- Stage 2: Gemini service (`services/gemini.service.js`), AI env config, `GET /api/assistant/status`, `npm run ai:check`, 18 new tests (75 total). Error handler now lets operational 5xx errors flagged `expose` keep a safe message and code.
## 2.0.0
Production rebuild. Server-side pricing and stock, verified Razorpay payments with webhook and refunds, short-lived JWT + refresh cookie, validation, rate limiting, helmet, strict CORS, real Order schema, restructured API (config/middleware/models/validators/services/controllers/routes), rewritten client (contexts, route guards, server-side catalog, checkout flow, account and admin tabs), Docker/Render/CI config, 57 API tests. See FIXES.md.
## 1.0.0
Original project.
