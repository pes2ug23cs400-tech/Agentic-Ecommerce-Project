import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { errorMessage } from "../api/client.js";
import { orderApi, productApi, userApi } from "../api/index.js";
import ImportAgent from "../components/admin/ImportAgent.jsx";
import Pagination from "../components/Pagination.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { dateTime, money, onImgError, STATUS_BADGE, STATUS_LABEL } from "../utils/format.js";

/** Small helper: paginated list with search + reload. */
function usePaged(fetcher, extra = {}) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [data, setData] = useState(null);
  const key = JSON.stringify(extra);
  const load = useCallback(() => {
    return fetcher({ page, limit: 10, ...(search ? { search } : {}), ...JSON.parse(key) })
      .then(setData)
      .catch((e) => { toast.error(errorMessage(e)); setData((d) => d ?? { total: 0, pages: 1 }); });
  }, [fetcher, page, search, key]);
  useEffect(() => {
    load();
  }, [load]);
  return { page, setPage, search, setSearch: (v) => { setPage(1); setSearch(v); }, data, load };
}

const EMPTY_PRODUCT = { title: "", description: "", price: "", category: "", qty: "", imgSrc: "", specs: "" };

/** "Key: Value" per line -> [{key, value}] (used by the AI assistant's product comparison). */
// eslint-disable-next-line react-refresh/only-export-components
export const parseSpecs = (text = "") =>
  String(text).split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.indexOf(":");
    return i > 0 ? { key: l.slice(0, i).trim(), value: l.slice(i + 1).trim() } : null;
  }).filter((x) => x && x.key && x.value).slice(0, 20);

function Products() {
  const { page, setPage, search, setSearch, data, load } = usePaged(productApi.adminList);
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...form, price: Number(form.price), qty: Number(form.qty), specs: parseSpecs(form.specs) };
      if (editing) await productApi.update(editing, body); else await productApi.add(body);
      toast.success(editing ? "Product updated" : "Product added");
      setForm(EMPTY_PRODUCT);
      setEditing(null);
      load();
    } catch (err) {
      toast.error(errorMessage(err), { autoClose: 6000 });
    } finally {
      setBusy(false);
    }
  };
  const edit = (p) => {
    setEditing(p._id);
    setForm({ title: p.title, description: p.description, price: p.price, category: p.category, qty: p.qty, imgSrc: p.imgSrc, specs: (p.specs ?? []).map((x) => `${x.key}: ${x.value}`).join("\n") });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const toggle = async (p) => {
    try { await productApi.update(p._id, { isActive: !p.isActive }); load(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const remove = async (p) => {
    if (!window.confirm(`Remove “${p.title}” from the store? Existing orders keep their snapshot.`)) return;
    try { await productApi.remove(p._id); toast.success("Product removed"); load(); } catch (e) { toast.error(errorMessage(e)); }
  };

  return (
    <>
      <form className="bg-dark rounded p-3 mb-4 row g-3" onSubmit={submit}>
        <h2 className="h5 col-12 mb-0">{editing ? "Edit product" : "Add product"}</h2>
        {[["title", "Title"], ["category", "Category"], ["imgSrc", "Image URL"]].map(([k, l]) => (
          <div className="col-md-4" key={k}><label htmlFor={`pf-${k}`} className="form-label">{l}</label><input id={`pf-${k}`} className="form-control" required value={form[k]} onChange={set(k)} /></div>
        ))}
        <div className="col-md-4"><label htmlFor="pf-price" className="form-label">Price (₹)</label><input id="pf-price" type="number" min="0" step="0.01" className="form-control" required value={form.price} onChange={set("price")} /></div>
        <div className="col-md-4"><label htmlFor="pf-qty" className="form-label">Stock</label><input id="pf-qty" type="number" min="0" step="1" className="form-control" required value={form.qty} onChange={set("qty")} /></div>
        <div className="col-12"><label htmlFor="pf-desc" className="form-label">Description</label><textarea id="pf-desc" rows={2} className="form-control" required value={form.description} onChange={set("description")} /></div>
        <div className="col-12"><label htmlFor="pf-specs" className="form-label">Specifications <span className="text-secondary">(optional, one “Key: Value” per line, e.g. “RAM: 8 GB”)</span></label><textarea id="pf-specs" rows={3} className="form-control" value={form.specs} onChange={set("specs")} /></div>
        <div className="col-12 d-flex gap-2">
          <button className="btn btn-warning" disabled={busy}>{editing ? "Save changes" : "Add product"}</button>
          {editing && <button type="button" className="btn btn-outline-light" onClick={() => { setEditing(null); setForm(EMPTY_PRODUCT); }}>Cancel</button>}
        </div>
      </form>
      <label htmlFor="psearch" className="visually-hidden">Search products</label>
      <input id="psearch" className="form-control mb-3" placeholder="Search products…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="table-responsive">
        <table className="table table-dark align-middle">
          <thead><tr><th scope="col">Product</th><th scope="col">Price</th><th scope="col">Stock</th><th scope="col">Status</th><th scope="col" /></tr></thead>
          <tbody>
            {!data ? <tr><td colSpan={5}><div className="skeleton" style={{ height: 40 }} /></td></tr> : (data.products ?? []).map((p) => (
              <tr key={p._id}>
                <td><img src={p.imgSrc} alt="" className="thumb-img me-2" onError={onImgError} />{p.title}<div className="small text-secondary">{p.category}</div></td>
                <td>{money(p.price)}</td>
                <td className={p.qty === 0 ? "text-danger" : ""}>{p.qty}</td>
                <td><span className={`badge text-bg-${p.isActive === false ? "secondary" : "success"}`}>{p.isActive === false ? "Hidden" : "Live"}</span></td>
                <td className="text-end text-nowrap">
                  <button className="btn btn-sm btn-warning me-1" onClick={() => edit(p)}>Edit</button>
                  <button className="btn btn-sm btn-outline-light me-1" onClick={() => toggle(p)}>{p.isActive === false ? "Show" : "Hide"}</button>
                  <button className="btn btn-sm btn-danger" onClick={() => remove(p)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && (data.products ?? []).length === 0 && <p className="text-secondary">No products found.</p>}
      </div>
      {data && <Pagination page={page} pages={data.pages ?? 1} onChange={setPage} />}
    </>
  );
}

function Users() {
  const { user: me } = useAuth();
  const { page, setPage, search, setSearch, data, load } = usePaged(userApi.adminList);
  const act = async (fn, ok) => { try { await fn(); toast.success(ok); load(); } catch (e) { toast.error(errorMessage(e)); } };
  return (
    <>
      <label htmlFor="usearch" className="visually-hidden">Search users</label>
      <input id="usearch" className="form-control mb-3" placeholder="Search by name or email…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="table-responsive">
        <table className="table table-dark align-middle">
          <thead><tr><th scope="col">User</th><th scope="col">Role</th><th scope="col">Joined</th><th scope="col" /></tr></thead>
          <tbody>
            {!data ? <tr><td colSpan={4}><div className="skeleton" style={{ height: 40 }} /></td></tr> : (data.users ?? []).map((u) => {
              const self = u._id === (me._id ?? me.id);
              return (
                <tr key={u._id}>
                  <td>{u.name}<div className="small text-secondary">{u.email}</div></td>
                  <td><span className={`badge text-bg-${u.role === "admin" ? "warning" : "secondary"}`}>{u.role}</span></td>
                  <td className="small">{dateTime(u.createdAt)}</td>
                  <td className="text-end text-nowrap">
                    <button className="btn btn-sm btn-outline-light me-1" disabled={self} title={self ? "You cannot change your own role" : ""}
                      onClick={() => window.confirm(`Make ${u.name} ${u.role === "admin" ? "a regular user" : "an admin"}?`) && act(() => userApi.adminUpdate(u._id, { role: u.role === "admin" ? "user" : "admin" }), "Role updated")}>
                      {u.role === "admin" ? "Demote" : "Make admin"}
                    </button>
                    <button className="btn btn-sm btn-danger" disabled={self}
                      onClick={() => window.confirm(`Delete ${u.email}? This cannot be undone.`) && act(() => userApi.adminDelete(u._id), "User deleted")}>Delete</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {data && <Pagination page={page} pages={data.pages ?? 1} onChange={setPage} />}
    </>
  );
}

const NEXT = { paid: ["shipped", "cancelled"], shipped: ["delivered", "cancelled"], refund_pending: ["refunded"] };

function Orders() {
  const [status, setStatus] = useState("");
  const { page, setPage, data, load } = usePaged(orderApi.adminList, status ? { status } : {});
  const change = async (o, next) => {
    const msg = next === "cancelled" ? "Cancel this order? Stock is restored and the customer is refunded." : `Mark order as ${next}?`;
    if (!window.confirm(msg)) return;
    try { await orderApi.adminUpdate(o._id, next); toast.success("Order updated"); load(); } catch (e) { toast.error(errorMessage(e)); }
  };
  return (
    <>
      <label htmlFor="ostatus" className="visually-hidden">Filter by status</label>
      <select id="ostatus" className="form-select w-auto mb-3" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
        <option value="">All statuses</option>
        {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <div className="table-responsive">
        <table className="table table-dark align-middle">
          <thead><tr><th scope="col">Order</th><th scope="col">Customer</th><th scope="col">Total</th><th scope="col">Status</th><th scope="col" /></tr></thead>
          <tbody>
            {!data ? <tr><td colSpan={5}><div className="skeleton" style={{ height: 40 }} /></td></tr> : (data.orders ?? []).map((o) => (
              <tr key={o._id}>
                <td><span className="small text-break">{o._id}</span><div className="small text-secondary">{dateTime(o.createdAt)}</div></td>
                <td>{o.shippingAddress?.fullName}<div className="small text-secondary">{o.shippingAddress?.city}</div></td>
                <td>{money(o.amount)}<div className="small text-secondary">{o.items.length} item(s)</div></td>
                <td><span className={`badge text-bg-${STATUS_BADGE[o.status] ?? "secondary"}`}>{STATUS_LABEL[o.status] ?? o.status}</span></td>
                <td className="text-end text-nowrap">
                  {(NEXT[o.status] ?? []).map((n) => (
                    <button key={n} className={`btn btn-sm ms-1 ${n === "cancelled" ? "btn-danger" : "btn-warning"}`} onClick={() => change(o, n)}>
                      {n === "cancelled" ? "Cancel + refund" : n === "refunded" ? "Mark refunded" : `Mark ${n}`}
                    </button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && (data.orders ?? []).length === 0 && <p className="text-secondary">No orders found.</p>}
      </div>
      {data && <Pagination page={page} pages={data.pages ?? 1} onChange={setPage} />}
    </>
  );
}

const TABS = { products: Products, users: Users, orders: Orders, "import agent": ImportAgent };
export default function Admin() {
  const [tab, setTab] = useState("products");
  const Panel = TABS[tab];
  return (
    <>
      <h1 className="h4 mb-3">Admin</h1>
      <ul className="nav nav-pills mb-3" role="tablist">
        {Object.keys(TABS).map((t) => (
          <li className="nav-item" key={t} role="presentation">
            <button role="tab" aria-selected={tab === t} className={`nav-link text-capitalize ${tab === t ? "active" : "text-light"}`} onClick={() => setTab(t)}>{t}</button>
          </li>
        ))}
      </ul>
      <Panel />
    </>
  );
}
