import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "../../api/client.js";
import { assistantApi } from "../../api/index.js";
import { useCart } from "../../context/CartContext.jsx";
import ConfirmBar from "./ConfirmBar.jsx";
import MessageBubble from "./MessageBubble.jsx";

const SUGGESTIONS = ["Show me phones under ₹20,000", "Compare two laptops for me", "What's in my cart?", "Where is my last order?"];
const MAX = 500;

export default function ChatPanel({ onClose }) {
  const { refresh } = useCart();
  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [pending, setPending] = useState(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [history, setHistory] = useState(null); // null = hidden
  const [lastText, setLastText] = useState("");
  const endRef = useRef(null);

  useEffect(() => { endRef.current?.scrollIntoView?.({ block: "end" }); }, [messages, busy, pending]);

  const send = useCallback(async (text) => {
    const message = text.trim();
    if (!message || busy) return;
    setError(null);
    setLastText(message);
    setMessages((m) => [...m, { role: "user", text: message }]);
    setInput("");
    setBusy(true);
    try {
      const r = await assistantApi.chat(message, conversationId);
      setConversationId(r.conversationId);
      setMessages((m) => [...m, { role: "assistant", text: r.reply.text, ui: r.reply.ui }]);
      setPending(r.pendingAction ?? null);
    } catch (e) {
      setError(errorMessage(e, "The assistant is unavailable right now. You can still browse the store."));
    } finally {
      setBusy(false);
    }
  }, [busy, conversationId]);

  const decide = async (decision) => {
    setBusy(true);
    setError(null);
    try {
      const r = await assistantApi.confirm(conversationId, pending.id, decision);
      setMessages((m) => [...m, { role: "assistant", text: r.message }]);
      setPending(null);
      if (decision === "confirm") refresh();
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", text: errorMessage(e) }]);
      setPending(null);
    } finally {
      setBusy(false);
    }
  };

  const newChat = () => { setMessages([]); setConversationId(null); setPending(null); setError(null); setHistory(null); };
  const showHistory = async () => {
    if (history) return setHistory(null);
    try { setHistory((await assistantApi.conversations({ limit: 20 })).conversations); } catch (e) { setError(errorMessage(e)); }
  };
  const open = async (id) => {
    try {
      const { conversation: c } = await assistantApi.conversation(id);
      setConversationId(c.id); setMessages(c.messages); setPending(c.pendingAction); setHistory(null); setError(null);
    } catch (e) { setError(errorMessage(e)); }
  };
  const del = async (id) => {
    try {
      await assistantApi.remove(id);
      setHistory((h) => h.filter((x) => x._id !== id));
      if (id === conversationId) newChat();
    } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <section className="ai-panel-root" role="dialog" aria-label="Shopping assistant">
      <header className="ai-header">
        <strong>Shopping Assistant</strong>
        <div className="d-flex gap-1">
          <button type="button" className="btn btn-sm btn-outline-light" onClick={showHistory}>History</button>
          <button type="button" className="btn btn-sm btn-outline-light" onClick={newChat}>New</button>
          <button type="button" className="btn btn-sm btn-outline-light" onClick={onClose} aria-label="Close assistant">✕</button>
        </div>
      </header>

      {history ? (
        <div className="ai-body">
          {history.length === 0 && <p className="text-secondary">No saved chats yet.</p>}
          {history.map((c) => (
            <div key={c._id} className="ai-history-row">
              <button type="button" className="btn btn-link text-start text-light p-0 flex-grow-1" onClick={() => open(c._id)}>{c.title}</button>
              <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => del(c._id)} aria-label={`Delete chat ${c.title}`}>Delete</button>
            </div>
          ))}
        </div>
      ) : (
        <div className="ai-body" aria-live="polite">
          {messages.length === 0 && (
            <div>
              <p>Hi! I can find products, compare them, check stock, look at your cart and track your orders.</p>
              <div className="d-flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => <button type="button" key={s} className="btn btn-sm btn-outline-warning" onClick={() => send(s)}>{s}</button>)}
              </div>
            </div>
          )}
          {messages.map((m, i) => <MessageBubble key={i} message={m} onNavigate={onClose} />)}
          {busy && <div className="ai-msg ai-msg-bot"><div className="ai-bubble ai-typing" role="status" aria-label="Assistant is typing"><span /><span /><span /></div></div>}
          {error && (
            <div className="alert alert-danger py-2 mb-0" role="alert">
              {error}
              {lastText && <button type="button" className="btn btn-sm btn-outline-light ms-2" onClick={() => { setMessages((m) => m.slice(0, -1)); send(lastText); }}>Retry</button>}
            </div>
          )}
          <div ref={endRef} />
        </div>
      )}

      <ConfirmBar pending={pending} busy={busy} onDecide={decide} />
      <form className="ai-input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <label htmlFor="ai-input" className="visually-hidden">Message</label>
        <input id="ai-input" className="form-control" maxLength={MAX} placeholder="Ask about products…" value={input} onChange={(e) => setInput(e.target.value)} autoComplete="off" />
        <button className="btn btn-warning" disabled={busy || !input.trim()}>Send</button>
      </form>
    </section>
  );
}
