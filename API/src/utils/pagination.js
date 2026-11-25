export function pageParams({ page = 1, limit = 12 } = {}, maxLimit = 100) {
  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(maxLimit, Math.max(1, Number(limit) || 12));
  return { page: p, limit: l, skip: (p - 1) * l };
}
export const pageMeta = (page, limit, total) => ({ page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) });
