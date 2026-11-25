import { useState } from "react";
import { errorMessage } from "../api/client.js";

const EMPTY = { fullName: "", phoneNumber: "", country: "India", state: "", city: "", pincode: "", address: "" };
const FIELDS = [
  ["fullName", "Full name", "name"],
  ["phoneNumber", "Phone number", "tel"],
  ["country", "Country", "country-name"],
  ["state", "State", "address-level1"],
  ["city", "City", "address-level2"],
  ["pincode", "Postal code", "postal-code"],
];

export default function AddressForm({ onSubmit, submitLabel = "Save address", onCancel }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSubmit(form);
      setForm(EMPTY);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="row g-3" noValidate>
      {error && <div className="col-12"><div className="alert alert-danger mb-0" role="alert" style={{ whiteSpace: "pre-line" }}>{error}</div></div>}
      {FIELDS.map(([key, label, ac]) => (
        <div className="col-md-4" key={key}>
          <label htmlFor={`addr-${key}`} className="form-label">{label}</label>
          <input id={`addr-${key}`} className="form-control" autoComplete={ac} required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
        </div>
      ))}
      <div className="col-12">
        <label htmlFor="addr-address" className="form-label">Address</label>
        <textarea id="addr-address" rows={3} className="form-control" autoComplete="street-address" required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
      </div>
      <div className="col-12 d-flex gap-2">
        <button className="btn btn-warning" disabled={busy}>{busy ? "Saving…" : submitLabel}</button>
        {onCancel && <button type="button" className="btn btn-outline-light" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}
