import { env } from "../../../config/env.js";
import { sleep } from "../utils/logger.js";
import { getAdapter } from "../adapters/sourceAdapter.js";

/**
 * Async generator over source pages. Respects the source: a pause between requests, a hard cap on
 * how many products one run may read, and a resume position (`skip`).
 */
export async function* discover({ category, query, skip = 0, limit = env.agent.maxPerRun, adapter = getAdapter(), pageSize = 30 }) {
  const cap = Math.min(limit, 500);
  let seen = 0;
  let offset = skip;
  while (seen < cap) {
    const { items, total } = await adapter.fetchPage({ category, query, skip: offset, limit: Math.min(pageSize, cap - seen) });
    if (!items.length) return;
    for (const item of items) {
      if (seen >= cap) return;
      seen += 1;
      yield { item, position: skip + seen };
    }
    offset += items.length;
    if (offset >= total) return;
    if (env.agent.requestDelayMs) await sleep(env.agent.requestDelayMs); // polite rate limit toward the source
  }
}
