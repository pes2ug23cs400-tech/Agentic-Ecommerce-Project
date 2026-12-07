import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { errorMessage } from "../../api/client.js";
import { agentApi } from "../../api/index.js";
import { dateTime, money, onImgError } from "../../utils/format.js";
import Pagination from "../Pagination.jsx";

const JOB_BADGE = { queued: "secondary", running: "info", paused: "warning", succeeded: "success", failed: "danger", cancelled: "secondary" };
const VIEWS = [
  ["pending", "Pending review"],
  ["approved", "Live"],
  ["duplicate", "Duplicates"],
  ["rejected", "Rejected"],
  ["history", "History"],
  ["errors", "Errors"],
  ["settings", "Automation"],
];

const Stat = ({ label, value }) => (
  <div className="bg-dark rounded p-2 text-center flex-fill"><div className="fs-5 fw-bold">{value ?? 0}</div><div className="small text-secondary">{label}</div></div>
);

function Controls({ st, reload }) {
  const [cats, setCats] = useState([]);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(30);
  const [busy, setBusy] = useState(false);
  useEffect(() => { agentApi.sourceCategories().then((r) => setCats(r.categories)).catch(() => {}); }, []);

  const act = async (fn, ok) => {
    setBusy(true);
    try { await fn(); if (ok) toast.success(ok); await reload(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const running = st.running;
  return (
    <div className="bg-dark rounded p-3 mb-3">
      <div className="d-flex flex-wrap gap-2 align-items-end">
        <div>
          <label htmlFor="ia-cat" className="form-label small mb-1">Category</label>
          <select id="ia-cat" className="form-select form-select-sm" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {cats.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ia-q" className="form-label small mb-1">Search words</label>
          <input id="ia-q" className="form-control form-control-sm" value={query} maxLength={80} onChange={(e) => setQuery(e.target.value)} placeholder="optional" />
        </div>
        <div style={{ width: 90 }}>
          <label htmlFor="ia-n" className="form-label small mb-1">Max items</label>
          <input id="ia-n" type="number" min="1" max="500" className="form-control form-control-sm" value={limit} onChange={(e) => setLimit(Number(e.target.value))} />
        </div>
        <button className="btn btn-warning btn-sm" disabled={busy || !st.enabled || !!running || st.queued > 0}
          onClick={() => act(() => agentApi.start({ ...(category ? { category } : {}), ...(query ? { query } : {}), limit }), "Import queued")}>
          Start import
        </button>
        {st.paused
          ? <button className="btn btn-outline-light btn-sm" disabled={busy} onClick={() => act(agentApi.resume, "Automation resumed")}>Resume</button>
          : <button className="btn btn-outline-light btn-sm" disabled={busy} onClick={() => act(agentApi.pause, "Automation paused")}>Pause</button>}
      </div>
      {!st.enabled && <div className="alert alert-warning py-2 mt-3 mb-0">The agent is switched off on the server (PRODUCT_AGENT_ENABLED=false). You can still review earlier results.</div>}
    </div>
  );
}

function Pending({ reviewOf, reload }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [sel, setSel] = useState([]);
  const load = useCallback(() => agentApi.products({ review: reviewOf, page, limit: 10 }).then(setData).catch((e) => toast.error(errorMessage(e))), [reviewOf, page]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn, ids, msg) => {
    try { await fn(ids); toast.success(msg); setSel([]); await load(); reload(); } catch (e) { toast.error(errorMessage(e)); }
  };
  if (!data) return <p>Loading…</p>;
  if (!data.products.length) return <p className="text-secondary">Nothing here yet.</p>;
  const all = sel.length === data.products.length;
  return (
    <>
      {reviewOf === "pending" && (
        <div className="d-flex gap-2 mb-2">
          <button className="btn btn-success btn-sm" disabled={!sel.length} onClick={() => act(agentApi.approve, sel, `${sel.length} approved and live`)}>Approve selected ({sel.length})</button>
          <button className="btn btn-outline-danger btn-sm" disabled={!sel.length} onClick={() => act(agentApi.reject, sel, "Rejected")}>Reject selected</button>
        </div>
      )}
      <div className="table-responsive">
        <table className="table table-dark align-middle">
          <thead><tr>
            {reviewOf === "pending" && <th><input type="checkbox" aria-label="Select all" checked={all} onChange={() => setSel(all ? [] : data.products.map((p) => p._id))} /></th>}
            <th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Source</th><th>Imported</th>
          </tr></thead>
          <tbody>
            {data.products.map((p) => (
              <tr key={p._id}>
                {reviewOf === "pending" && <td><input type="checkbox" aria-label={`Select ${p.title}`} checked={sel.includes(p._id)} onChange={() => setSel((s) => (s.includes(p._id) ? s.filter((x) => x !== p._id) : [...s, p._id]))} /></td>}
                <td><div className="d-flex gap-2 align-items-center"><img src={p.imgSrc} alt="" width="40" height="40" style={{ objectFit: "contain", background: "#fff" }} onError={onImgError} /><div><div>{p.title}</div><div className="small text-secondary">{p.brand} {p.sku && `· ${p.sku}`}</div></div></div></td>
                <td>{p.category}</td><td>{money(p.price)}</td><td>{p.qty}</td>
                <td className="small">{p.importMeta?.source}</td><td className="small">{dateTime(p.importMeta?.importedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pages={data.pages ?? 1} onChange={setPage} />
    </>
  );
}

function Items({ status }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  useEffect(() => { agentApi.items({ status, page, limit: 10 }).then(setData).catch((e) => toast.error(errorMessage(e))); }, [status, page]);
  if (!data) return <p>Loading…</p>;
  if (!data.items.length) return <p className="text-secondary">Nothing here yet.</p>;
  return (
    <>
      <div className="table-responsive">
        <table className="table table-dark align-middle">
          <thead><tr><th>Product</th><th>Source ID</th><th>Reason</th><th>When</th></tr></thead>
          <tbody>
            {data.items.map((i) => (
              <tr key={i._id}><td>{i.title}</td><td className="small">{i.source}:{i.sourceId}</td><td className="small">{(i.reasons ?? []).join("; ") || "—"}</td><td className="small">{dateTime(i.createdAt)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination page={page} pages={data.pages ?? 1} onChange={setPage} />
    </>
  );
}

function History() {
  const [data, setData] = useState(null);
  useEffect(() => { agentApi.history({ limit: 20 }).then(setData).catch((e) => toast.error(errorMessage(e))); }, []);
  if (!data) return <p>Loading…</p>;
  if (!data.jobs.length) return <p className="text-secondary">No imports yet.</p>;
  return (
    <div className="table-responsive">
      <table className="table table-dark align-middle">
        <thead><tr><th>Started</th><th>Type</th><th>Status</th><th>Found</th><th>Imported</th><th>Updated</th><th>Dupes</th><th>Rejected</th><th>Failed</th></tr></thead>
        <tbody>
          {data.jobs.map((j) => (
            <tr key={j._id}>
              <td className="small">{dateTime(j.createdAt)}</td><td>{j.type}</td>
              <td><span className={`badge text-bg-${JOB_BADGE[j.status] ?? "secondary"}`}>{j.status}</span></td>
              <td>{j.stats?.discovered}</td><td>{j.stats?.imported}</td><td>{j.stats?.updated}</td><td>{j.stats?.duplicates}</td><td>{j.stats?.rejected}</td><td>{j.stats?.failed}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Errors() {
  const [data, setData] = useState(null);
  useEffect(() => { agentApi.errors().then(setData).catch((e) => toast.error(errorMessage(e))); }, []);
  if (!data) return <p>Loading…</p>;
  if (!data.failedJobs.length && !data.failedItems.length) return <p className="text-secondary">No errors recorded.</p>;
  return (
    <ul className="list-unstyled">
      {data.failedJobs.map((j) => <li key={j._id} className="mb-2"><span className="badge text-bg-danger me-2">job</span>{dateTime(j.updatedAt)} · {j.error ?? j.status}</li>)}
      {data.failedItems.map((i) => <li key={i._id} className="mb-2"><span className="badge text-bg-warning me-2">product</span>{i.title || i.sourceId} · {i.error}</li>)}
    </ul>
  );
}

function Settings({ st, reload }) {
  const [f, setF] = useState({ automationEnabled: !!st.automationEnabled, schedule: st.schedule ?? "", categories: (st.categories ?? []).join(", "), perRunLimit: st.perRunLimit ?? 30 });
  const save = async (e) => {
    e.preventDefault();
    try {
      await agentApi.saveSettings({ automationEnabled: f.automationEnabled, schedule: f.schedule, perRunLimit: Number(f.perRunLimit), categories: f.categories.split(",").map((x) => x.trim()).filter(Boolean) });
      toast.success("Automation settings saved");
      reload();
    } catch (err) { toast.error(errorMessage(err)); }
  };
  return (
    <form className="row g-3" onSubmit={save}>
      <div className="col-12 form-check ms-2">
        <input id="ia-auto" type="checkbox" className="form-check-input" checked={f.automationEnabled} onChange={(e) => setF({ ...f, automationEnabled: e.target.checked })} />
        <label htmlFor="ia-auto" className="form-check-label">Run imports automatically on a schedule</label>
      </div>
      <div className="col-md-4"><label htmlFor="ia-sch" className="form-label">Schedule (cron)</label><input id="ia-sch" className="form-control" value={f.schedule} onChange={(e) => setF({ ...f, schedule: e.target.value })} /><div className="form-text">e.g. “0 3 * * *” = every day at 03:00 server time</div></div>
      <div className="col-md-5"><label htmlFor="ia-cats" className="form-label">Categories (comma separated, empty = all)</label><input id="ia-cats" className="form-control" value={f.categories} onChange={(e) => setF({ ...f, categories: e.target.value })} /></div>
      <div className="col-md-3"><label htmlFor="ia-lim" className="form-label">Items per run</label><input id="ia-lim" type="number" min="1" max="500" className="form-control" value={f.perRunLimit} onChange={(e) => setF({ ...f, perRunLimit: e.target.value })} /></div>
      <div className="col-12"><button className="btn btn-warning">Save settings</button></div>
    </form>
  );
}

export default function ImportAgent() {
  const [st, setSt] = useState(null);
  const [view, setView] = useState("pending");
  const reload = useCallback(() => agentApi.status().then(setSt).catch((e) => toast.error(errorMessage(e))), []);
  useEffect(() => { reload(); }, [reload]);
  // Poll while a job is running so the numbers move without a manual refresh.
  useEffect(() => {
    if (!st?.running && !st?.queued) return undefined;
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
  }, [st?.running, st?.queued, reload]);

  if (!st) return <p>Loading…</p>;
  const j = st.running ?? st.last;
  return (
    <>
      <Controls st={st} reload={reload} />
      <div className="d-flex flex-wrap gap-2 mb-3" aria-label="Automation status">
        <Stat label="Pending review" value={st.counts?.pendingReview} />
        <Stat label="Imported & live" value={st.counts?.live} />
        <Stat label="Queued jobs" value={st.queued} />
        <div className="bg-dark rounded p-2 flex-fill text-center">
          <div className="fw-bold">{st.running ? (st.running.status === "paused" ? "Paused" : "Running") : st.paused ? "Paused" : "Idle"}</div>
          <div className="small text-secondary">
            {st.automationEnabled ? `Auto: ${st.schedule}` : "Auto: off"}{j && ` · last: ${j.status}`}
          </div>
        </div>
      </div>
      {st.running && <div className="alert alert-info py-2" role="status">Importing… {st.running.stats?.discovered ?? 0} products processed so far.</div>}
      <ul className="nav nav-underline mb-3" role="tablist">
        {VIEWS.map(([k, l]) => (
          <li className="nav-item" key={k} role="presentation">
            <button role="tab" aria-selected={view === k} className={`nav-link ${view === k ? "active" : "text-light"}`} onClick={() => setView(k)}>{l}</button>
          </li>
        ))}
      </ul>
      {view === "pending" && <Pending reviewOf="pending" reload={reload} />}
      {view === "approved" && <Pending reviewOf="approved" reload={reload} />}
      {view === "duplicate" && <Items status="duplicate" />}
      {view === "rejected" && <Items status="rejected" />}
      {view === "history" && <History />}
      {view === "errors" && <Errors />}
      {view === "settings" && <Settings st={st} reload={reload} />}
    </>
  );
}
