import { env } from "../../../config/env.js";

let fetchImpl = (...a) => globalThis.fetch(...a);
/** Tests inject a fake fetch; production uses the global one. */
export const setFetch = (f) => { fetchImpl = f ?? ((...a) => globalThis.fetch(...a)); };

export class SourceError extends Error {
  constructor(message, { retryable = false, status } = {}) {
    super(message);
    this.name = "SourceError";
    this.retryable = retryable;
    this.status = status;
  }
}

export const hostAllowed = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && env.agent.allowedHosts.some((h) => u.hostname === h || u.hostname.endsWith("." + h));
  } catch {
    return false;
  }
};

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * GET JSON from an allow-listed https host only (SSRF guard): no redirects, timeout, size cap.
 * 429/5xx/network/timeouts are retryable; other 4xx are not.
 */
export async function getJson(url, { headers = {}, timeoutMs = 15000 } = {}) {
  if (!hostAllowed(url)) throw new SourceError(`Host not allowed by PRODUCT_AGENT_ALLOWED_HOSTS: ${new URL(url).hostname}`);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { headers: { accept: "application/json", ...headers }, redirect: "error", signal: ctl.signal });
    if (!res.ok) throw new SourceError(`Source responded ${res.status}`, { retryable: res.status === 429 || res.status >= 500, status: res.status });
    const len = Number(res.headers?.get?.("content-length") ?? 0);
    if (len > MAX_BYTES) throw new SourceError("Source response too large");
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new SourceError("Source response too large");
    try {
      return JSON.parse(text);
    } catch {
      throw new SourceError("Source returned invalid JSON");
    }
  } catch (e) {
    if (e instanceof SourceError) throw e;
    throw new SourceError(e?.name === "AbortError" ? "Source request timed out" : `Source request failed: ${e?.message ?? e}`, { retryable: true });
  } finally {
    clearTimeout(timer);
  }
}
