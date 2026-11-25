import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { errorMessage } from "../api/client.js";
import { userApi } from "../api/index.js";
import { useAuth } from "../context/AuthContext.jsx";

export default function Register() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (user) return <Navigate to="/" replace />;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await userApi.register(form);
      toast.success("Account created. Please log in.");
      navigate("/login");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="auth-card mx-auto border border-secondary rounded p-4 bg-dark" onSubmit={submit} noValidate>
      <h1 className="h4 mb-3">Create account</h1>
      {error && <div className="alert alert-danger" role="alert" style={{ whiteSpace: "pre-line" }}>{error}</div>}
      <div className="mb-3">
        <label htmlFor="name" className="form-label">Name</label>
        <input id="name" className="form-control" autoComplete="name" required minLength={2} value={form.name} onChange={set("name")} />
      </div>
      <div className="mb-3">
        <label htmlFor="email" className="form-label">Email</label>
        <input id="email" type="email" className="form-control" autoComplete="email" required value={form.email} onChange={set("email")} />
      </div>
      <div className="mb-3">
        <label htmlFor="password" className="form-label">Password</label>
        <input id="password" type="password" className="form-control" autoComplete="new-password" required minLength={8} value={form.password} onChange={set("password")} aria-describedby="pw-help" />
        <div id="pw-help" className="form-text text-secondary">At least 8 characters with a letter and a number.</div>
      </div>
      <button className="btn btn-warning w-100" disabled={busy}>{busy ? "Creating…" : "Register"}</button>
      <p className="mt-3 mb-0 small">Already have an account? <Link to="/login">Login</Link></p>
    </form>
  );
}
