import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { errorMessage } from "../api/client.js";
import { addressApi, orderApi, userApi } from "../api/index.js";
import AddressCard from "../components/AddressCard.jsx";
import AddressForm from "../components/AddressForm.jsx";
import Pagination from "../components/Pagination.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useCart } from "../context/CartContext.jsx";
import { dateTime, money, STATUS_BADGE, STATUS_LABEL } from "../utils/format.js";

function ProfileCard() {
  const { user, setUser, clearSession } = useAuth();
  const { reset } = useCart();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: user.name, email: user.email, newPassword: "", currentPassword: "" });
  const [busy, setBusy] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    const body = { name: form.name };
    if (form.email !== user.email) body.email = form.email;
    if (form.newPassword) body.newPassword = form.newPassword;
    if (body.email || body.newPassword) body.currentPassword = form.currentPassword;
    setBusy(true);
    try {
      const d = await userApi.update(body);
      if (d.reauth) {
        toast.success("Password changed. Please log in again.");
        clearSession();
        reset();
        return navigate("/login");
      }
      setUser(d.user);
      setForm((f) => ({ ...f, newPassword: "", currentPassword: "" }));
      toast.success("Profile updated");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const password = window.prompt("This permanently deletes your account. Enter your password to confirm:");
    if (!password) return;
    try {
      await userApi.remove(password);
      toast.success("Account deleted");
      clearSession();
      reset();
      navigate("/");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const needsPw = form.email !== user.email || form.newPassword;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <form className="bg-dark rounded p-3" onSubmit={save}>
      <h2 className="h5">Profile</h2>
      <div className="mb-2"><label htmlFor="p-name" className="form-label">Name</label><input id="p-name" className="form-control" value={form.name} onChange={set("name")} required minLength={2} /></div>
      <div className="mb-2"><label htmlFor="p-email" className="form-label">Email</label><input id="p-email" type="email" className="form-control" value={form.email} onChange={set("email")} required /></div>
      <div className="mb-2"><label htmlFor="p-new" className="form-label">New password (optional)</label><input id="p-new" type="password" className="form-control" autoComplete="new-password" value={form.newPassword} onChange={set("newPassword")} /></div>
      {needsPw && <div className="mb-2"><label htmlFor="p-cur" className="form-label">Current password</label><input id="p-cur" type="password" className="form-control" autoComplete="current-password" required value={form.currentPassword} onChange={set("currentPassword")} /></div>}
      <div className="d-flex gap-2 mt-3">
        <button className="btn btn-warning" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
        <button type="button" className="btn btn-outline-danger" onClick={remove}>Delete account</button>
      </div>
    </form>
  );
}

function Orders() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  useEffect(() => {
    let alive = true;
    orderApi.mine({ page, limit: 5 }).then((d) => alive && setData(d)).catch((e) => { toast.error(errorMessage(e)); if (alive) setData({ orders: [], pages: 1 }); });
    return () => { alive = false; };
  }, [page]);

  return (
    <div className="bg-dark rounded p-3">
      <h2 className="h5">Your orders</h2>
      {!data ? <div className="skeleton" style={{ height: 80 }} /> : data.orders.length === 0 ? (
        <p className="text-secondary mb-0">No orders yet. <Link to="/">Start shopping</Link></p>
      ) : (
        <ul className="list-unstyled d-grid gap-2 mb-0">
          {data.orders.map((o) => (
            <li key={o._id}>
              <Link to={`/orderConfirmation/${o._id}`} className="d-flex flex-wrap justify-content-between gap-2 p-2 border border-secondary rounded text-decoration-none">
                <span><span className="text-secondary small">{dateTime(o.createdAt)}</span><br />{o.items.length} item{o.items.length === 1 ? "" : "s"} · {money(o.amount)}</span>
                <span className={`badge align-self-center text-bg-${STATUS_BADGE[o.status] ?? "secondary"}`}>{STATUS_LABEL[o.status] ?? o.status}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {data && <Pagination page={page} pages={data.pages} onChange={setPage} />}
    </div>
  );
}

function Addresses() {
  const [list, setList] = useState(null);
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => addressApi.list().then((d) => setList(d.addresses)).catch((e) => { toast.error(errorMessage(e)); setList([]); }), []);
  useEffect(() => {
    load();
  }, [load]);

  const del = async (id) => {
    if (!window.confirm("Delete this address?")) return;
    try { await addressApi.remove(id); toast.success("Address deleted"); load(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const makeDefault = async (id) => {
    try { await addressApi.update(id, { isDefault: true }); load(); } catch (e) { toast.error(errorMessage(e)); }
  };

  return (
    <div className="bg-dark rounded p-3">
      <div className="d-flex justify-content-between align-items-center mb-2">
        <h2 className="h5 mb-0">Addresses</h2>
        {!adding && <button className="btn btn-sm btn-warning" onClick={() => setAdding(true)}>Add address</button>}
      </div>
      {adding && <div className="mb-3"><AddressForm onCancel={() => setAdding(false)} onSubmit={async (f) => { await addressApi.add(f); toast.success("Address saved"); setAdding(false); load(); }} /></div>}
      {list === null ? <div className="skeleton" style={{ height: 60 }} /> : list.length === 0 && !adding ? (
        <p className="text-secondary mb-0">No saved addresses.</p>
      ) : (
        <div className="row g-3">
          {list.map((a) => (
            <div className="col-md-6" key={a._id}>
              <div className="border border-secondary rounded p-3 h-100">
                <AddressCard a={a} />
                <div className="mt-2 d-flex gap-2 align-items-center">
                  {a.isDefault ? <span className="badge text-bg-success">Default</span> : <button className="btn btn-sm btn-outline-light" onClick={() => makeDefault(a._id)}>Make default</button>}
                  <button className="btn btn-sm btn-danger" onClick={() => del(a._id)}>Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Account() {
  return (
    <>
      <h1 className="h4 mb-3">Your account</h1>
      <div className="row g-3">
        <div className="col-lg-6"><ProfileCard /></div>
        <div className="col-lg-6"><Orders /></div>
        <div className="col-12"><Addresses /></div>
      </div>
    </>
  );
}
