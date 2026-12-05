import { useEffect, useState } from "react";
import { assistantApi } from "../../api/index.js";
import { useAuth } from "../../context/AuthContext.jsx";
import ChatPanel from "./ChatPanel.jsx";
import "./assistant.css";

/** Floating launcher. Hidden for guests and whenever the server says the assistant is off. */
export default function AssistantWidget() {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const userId = user?._id ?? user?.id ?? null;

  useEffect(() => {
    let alive = true;
    setEnabled(false);
    if (!userId) return undefined;
    assistantApi.status().then((r) => alive && setEnabled(!!r.enabled)).catch(() => alive && setEnabled(false));
    return () => { alive = false; };
  }, [userId]);

  if (!userId || !enabled) return null;
  return (
    <>
      {open && <ChatPanel onClose={() => setOpen(false)} />}
      {!open && (
        <button type="button" className="ai-fab" onClick={() => setOpen(true)} aria-label="Open shopping assistant">💬 Ask AI</button>
      )}
    </>
  );
}
