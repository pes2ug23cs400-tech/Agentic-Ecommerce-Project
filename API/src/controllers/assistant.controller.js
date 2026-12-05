import { isAssistantEnabled } from "../services/gemini.service.js";

/** Lets the React widget hide itself when the feature is switched off. Never exposes model or key details. */
export const status = (_req, res) => res.json({ success: true, enabled: isAssistantEnabled() });
