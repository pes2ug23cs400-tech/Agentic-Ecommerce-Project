# Changelog
## Unreleased (branch ai-assistant)
- Stage 2: Gemini service (`services/gemini.service.js`), AI env config, `GET /api/assistant/status`, `npm run ai:check`, 18 new tests (75 total). Error handler now lets operational 5xx errors flagged `expose` keep a safe message and code.
## 2.0.0
Production rebuild. Server-side pricing and stock, verified Razorpay payments with webhook and refunds, short-lived JWT + refresh cookie, validation, rate limiting, helmet, strict CORS, real Order schema, restructured API (config/middleware/models/validators/services/controllers/routes), rewritten client (contexts, route guards, server-side catalog, checkout flow, account and admin tabs), Docker/Render/CI config, 57 API tests. See FIXES.md.
## 1.0.0
Original project.
