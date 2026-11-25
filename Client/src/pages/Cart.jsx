import { Link, useNavigate } from "react-router-dom";
import EmptyState from "../components/EmptyState.jsx";
import Spinner from "../components/Spinner.jsx";
import { useCart } from "../context/CartContext.jsx";
import { money, onImgError } from "../utils/format.js";

export default function Cart() {
  const { cart, loading, busyId, add, decrease, remove, clear } = useCart();
  const navigate = useNavigate();

  if (loading && cart.items.length === 0) return <Spinner />;
  if (cart.items.length === 0)
    return <EmptyState title="Your cart is empty" text="Find something you like and add it to your cart." to="/" cta="Continue shopping" />;

  const confirmClear = () => window.confirm("Remove all items from your cart?") && clear();

  return (
    <>
      <h1 className="h4 mb-3">Your cart</h1>
      {cart.hasIssues && (
        <div className="alert alert-warning" role="alert">
          Some items are unavailable or exceed the stock we have. Adjust or remove them before checkout.
        </div>
      )}
      <ul className="list-unstyled d-grid gap-3">
        {cart.items.map((i) => {
          const busy = busyId === i.productId;
          return (
            <li key={i.productId} className={`bg-dark rounded p-3 d-flex flex-wrap align-items-center gap-3 ${i.available ? "" : "border border-warning"}`}>
              <Link to={`/product/${i.productId}`}><img src={i.imgSrc} alt={i.title} className="cart-img" onError={onImgError} /></Link>
              <div className="flex-grow-1">
                <div className="fw-semibold">{i.title}</div>
                <div className="text-secondary small">{money(i.price)} each</div>
                {!i.available && <div className="text-warning small">{i.stock > 0 ? `Only ${i.stock} in stock` : "Unavailable"}</div>}
              </div>
              <div className="btn-group" role="group" aria-label={`Quantity of ${i.title}`}>
                <button className="btn btn-outline-light" onClick={() => decrease(i.productId)} disabled={busy} aria-label="Decrease quantity">−</button>
                <span className="btn btn-dark disabled" aria-live="polite">{i.qty}</span>
                <button className="btn btn-outline-light" onClick={() => add(i.productId, 1)} disabled={busy || i.qty >= i.stock || i.qty >= 10} aria-label="Increase quantity">+</button>
              </div>
              <div className="fw-bold" style={{ minWidth: 90 }}>{money(i.lineTotal)}</div>
              <button className="btn btn-danger btn-sm" onClick={() => remove(i.productId)} disabled={busy}>Remove</button>
            </li>
          );
        })}
      </ul>
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mt-3">
        <div>
          <span className="badge text-bg-info me-2">{cart.totalQty} item{cart.totalQty === 1 ? "" : "s"}</span>
          <span className="fs-5 fw-bold">Total {money(cart.totalPrice)}</span>
        </div>
        <div className="d-flex gap-2">
          <button className="btn btn-outline-danger" onClick={confirmClear} disabled={busyId === "clear"}>Clear cart</button>
          <button className="btn btn-warning" disabled={cart.hasIssues} onClick={() => navigate("/shipping")}>Checkout</button>
        </div>
      </div>
    </>
  );
}
