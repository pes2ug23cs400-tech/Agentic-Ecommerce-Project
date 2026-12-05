# AI Shopping Assistant

## What it does
Logged-in customers open the **Ask AI** button and chat in natural language. The model (Google Gemini, function calling) answers only from real data returned by backend tools.

| Tool | Purpose | Notes |
|---|---|---|
| `searchProducts` | find/filter products by words, category, price, stock, sort | reads MongoDB |
| `getProductDetails` | one product with specs and stock | active products only |
| `compareProducts` | 2-4 products side by side | table shown in UI |
| `checkInventory` | stock status for one or more products | |
| `getRecommendations` | similar / popular in-stock products | |
| `getCart` | the caller's cart with live prices/stock | |
| `trackOrder` | the caller's own orders and status | no payment ids, phone or street |
| `addToCart` | **request** to add; sensitive | executes only after the customer clicks Confirm |

There are no payment, checkout, account, admin or delete tools. Payment can only happen on the normal Checkout page.

## Architecture
```
React widget --JWT--> /api/assistant/chat --> agent.service (loop) --> gemini.service --> Gemini
                                   |                |
                                   |                +--> tool allowlist --> product/cart/order services --> MongoDB
                                   +--> Conversation / AiUsage (MongoDB)
React Confirm button --JWT--> /api/assistant/confirm --> claims pending action atomically --> cart.addItem
```
* Agent loop: max `AI_MAX_STEPS` model calls, `AI_MAX_TOOL_CALLS` tool calls, `AI_TOTAL_TIMEOUT_MS` overall, 20 s per tool; identical repeated calls are cached within a turn.
* Tool results have two parts: `data` (sent to the model) and `ui` (cards, comparison, cart, orders sent to the browser). Prices/stock in the UI come from the database, not from model text.
* Identity always comes from the verified JWT (`ctx.userId`). No tool schema accepts a user id; unknown tools and extra/invalid arguments are rejected (zod `.strict()`) and reported back to the model as errors.

## Security model
* Auth required on every route; conversations and pending actions are owner-scoped (someone else's id behaves like "not found").
* **Permission for cart changes**: `addToCart` only creates a pending action (5 min expiry, single use). `POST /confirm` runs it after a UI click; typing "yes" in chat never does. Stock is re-validated at confirm time; two simultaneous confirms add once; a newer request supersedes an older one.
* Prompt-injection hygiene: product text is flattened/capped before the model sees it, the system prompt declares tool output to be data, and even a fooled model can only *request* a cart change that the user must confirm. Model text is rendered as plain text in React.
* Validation: message 1-500 chars; all ids validated; request body cannot supply `userId`.
* Cost controls: per-user rate limit (`AI_RATE_PER_10_MIN` per 10 min), daily cap (`AI_DAILY_MESSAGE_LIMIT`), output token cap, history cap (50 messages / 12 turns sent), input-size budget, bounded retries.
* Privacy: conversations auto-delete after `AI_CONVERSATION_DAYS` (30) of inactivity and users can delete them; logs record tool names, timings and token counts, not message text; the Gemini key is redacted in logs and never sent to the client.
* Failure behaviour: Gemini down/timeouts -> `503 AI_UNAVAILABLE` with a friendly message; the shop is unaffected.

## API reference (all require `Authorization: Bearer <access token>`)
| Method & path | Body / query | Response |
|---|---|---|
| `GET /api/assistant/status` | - | `{enabled}` |
| `POST /api/assistant/chat` | `{message (1-500), conversationId?}` | `{conversationId, reply:{text, ui:{cards?,comparison?,cart?,orders?}}, pendingAction:{id,summary,details,expiresAt}\|null}` |
| `POST /api/assistant/confirm` | `{conversationId, actionId, decision: "confirm"\|"cancel"}` | `{status, message}` |
| `GET /api/assistant/conversations` | `page, limit` | list (title, dates) |
| `GET /api/assistant/conversations/:id` | - | messages + open pending action |
| `DELETE /api/assistant/conversations/:id` | - | `{success}` |

Errors: `400` validation, `401` not logged in, `404` not found/not yours, `409` `AI_ACTION_USED` / `AI_ACTION_EXPIRED` / `INSUFFICIENT_STOCK`, `429` `RATE_LIMITED` / `AI_DAILY_LIMIT`, `503` `AI_DISABLED` / `AI_UNAVAILABLE`.

## Configuration
See `API/.env.example`. Key variables: `AI_ASSISTANT_ENABLED`, `GEMINI_API_KEY` (server only), `GEMINI_MODEL`, `GEMINI_TIMEOUT_MS`, `GEMINI_MAX_RETRIES`, `GEMINI_MAX_OUTPUT_TOKENS`, `AI_MAX_INPUT_CHARS`, `AI_MAX_STEPS`, `AI_MAX_TOOL_CALLS`, `AI_TOTAL_TIMEOUT_MS`, `AI_RATE_PER_10_MIN`, `AI_DAILY_MESSAGE_LIMIT`, `AI_ACTION_TTL_MINUTES`, `AI_CONVERSATION_DAYS`.

Admins can add optional **Specifications** ("Key: Value" per line) to products in the Admin page; the comparison table uses them. Without specs the assistant compares price, category, availability and description.

## Deployment
1. **MongoDB Atlas**: nothing to create manually; indexes (including the TTL indexes for conversations and usage) are built by Mongoose on start.
2. **Render (API)**: add `GEMINI_API_KEY` (secret), keep `AI_ASSISTANT_ENABLED=false` until step 4. CORS is unchanged (`CLIENT_ORIGIN`).
3. **Vercel (Client)**: no new variables; the widget calls the same `VITE_API_URL`. Deploy API and Client together.
4. Locally or in the Render shell run `cd API && npm run ai:check` (verifies key, model name, network and a sample conversation). Then set `AI_ASSISTANT_ENABLED=true` and redeploy.
5. Monitoring: Render logs (pino JSON). Look for `assistant chat` (tools, ms, tokens, limited), `assistant: tool failed`, `assistant: unknown tool requested` (possible abuse), `Gemini` retry/failure warnings. Watch your Google AI Studio quota/billing; lower `AI_DAILY_MESSAGE_LIMIT` to cap spend.
6. Rollback: set `AI_ASSISTANT_ENABLED=false` - the widget disappears and `/chat` returns 503; nothing else changes.

## Testing
`cd API && npm test` (122 tests, includes scripted fake-Gemini flows: multi-step tool use, unknown tool, invalid args, step limits, unauthorized, unavailable product, insufficient stock, stock sold out before confirm, concurrent confirms and concurrent cart updates, cross-user access, injection text, rate/daily limits, Gemini failure). `cd Client && npm test` (vitest + Testing Library).

## Known limits
* Tests use a fake Gemini client and an in-memory MongoDB driver; real Gemini behaviour (answer quality, exact model name) must be verified with `npm run ai:check` and a manual try-out. Concurrency tests can be re-run against real MongoDB with `MONGO_TEST_URI`.
* The assistant answers in the language the customer uses but product data is as stored.
