/** Shown only for a server-issued pending action. The click is the customer's explicit permission. */
export default function ConfirmBar({ pending, busy, onDecide }) {
  if (!pending) return null;
  return (
    <div className="ai-confirm" role="alertdialog" aria-label="Confirm action">
      <div className="mb-2">{pending.summary}</div>
      <div className="d-flex gap-2">
        <button type="button" className="btn btn-warning btn-sm" disabled={busy} onClick={() => onDecide("confirm")}>{busy ? "Working…" : "Confirm"}</button>
        <button type="button" className="btn btn-outline-light btn-sm" disabled={busy} onClick={() => onDecide("cancel")}>Cancel</button>
      </div>
    </div>
  );
}
