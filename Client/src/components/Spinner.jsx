export default function Spinner({ label = "Loading…" }) {
  return (
    <div className="d-flex justify-content-center align-items-center gap-2 py-5" role="status" aria-live="polite">
      <div className="spinner-border text-warning" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
