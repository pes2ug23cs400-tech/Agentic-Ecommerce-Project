import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { errorMessage } from "../api/client.js";
import { addressApi } from "../api/index.js";
import AddressCard from "../components/AddressCard.jsx";
import AddressForm from "../components/AddressForm.jsx";
import Spinner from "../components/Spinner.jsx";
import Stepper from "../components/Stepper.jsx";
import { useCart } from "../context/CartContext.jsx";

export default function Shipping() {
  const { cart, loading: cartLoading } = useCart();
  const navigate = useNavigate();
  const [addresses, setAddresses] = useState(null);
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState("");

  const load = () =>
    addressApi.list().then((d) => {
      setAddresses(d.addresses);
      setSelected((s) => s || d.addresses.find((a) => a.isDefault)?._id || d.addresses[0]?._id || "");
      if (d.addresses.length === 0) setAdding(true);
    }).catch((e) => { toast.error(errorMessage(e, "Could not load addresses")); setAddresses([]); setAdding(true); });

  useEffect(() => {
    load();
  }, []);

  if (cartLoading || addresses === null) return <Spinner />;
  if (cart.items.length === 0) return <Navigate to="/cart" replace />;

  const go = (addressId) => navigate("/checkout", { state: { addressId } });
  const save = async (form) => {
    const d = await addressApi.add(form);
    toast.success("Address saved");
    go(d.address._id);
  };

  return (
    <>
      <Stepper current={1} />
      <h1 className="h4 mb-3">Shipping address</h1>
      {addresses.length > 0 && !adding && (
        <>
          <ul className="list-unstyled d-grid gap-2 mb-3">
            {addresses.map((a) => (
              <li key={a._id} className={`bg-dark rounded p-3 border ${selected === a._id ? "border-warning" : "border-secondary"}`}>
                <div className="form-check">
                  <input id={`a-${a._id}`} type="radio" name="addr" className="form-check-input" checked={selected === a._id} onChange={() => setSelected(a._id)} />
                  <label htmlFor={`a-${a._id}`} className="form-check-label w-100"><AddressCard a={a} /></label>
                </div>
              </li>
            ))}
          </ul>
          <div className="d-flex gap-2">
            <button className="btn btn-warning" disabled={!selected} onClick={() => go(selected)}>Deliver to this address</button>
            <button className="btn btn-outline-light" onClick={() => setAdding(true)}>Add a new address</button>
          </div>
        </>
      )}
      {adding && (
        <div className="bg-dark rounded p-3">
          <AddressForm submitLabel="Save and continue" onSubmit={save} onCancel={addresses.length ? () => setAdding(false) : undefined} />
        </div>
      )}
    </>
  );
}
