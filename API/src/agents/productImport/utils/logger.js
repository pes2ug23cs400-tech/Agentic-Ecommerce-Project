import { logger } from "../../../config/logger.js";
/** All agent logs carry agent=productImport so they can be filtered in Render. */
export const log = logger.child({ agent: "productImport" });
export const sleep = (ms) => new Promise((r) => { const t = setTimeout(r, ms); t.unref?.(); });
