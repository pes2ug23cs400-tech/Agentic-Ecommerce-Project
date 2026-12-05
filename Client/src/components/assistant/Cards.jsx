import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useCart } from "../../context/CartContext.jsx";
import { dateTime, money, onImgError, STATUS_BADGE, STATUS_LABEL } from "../../utils/format.js";

const STOCK = { out_of_stock: ["danger", "Out of stock"], low_stock: ["warning", "Low stock"], in_stock: ["success", "In stock"] };

export function ProductCards({ cards, onNavigate }) {
  const { user } = useAuth();
  const { add, busyId } = useCart();
  if (!cards?.length) return null;
  return (
    <div className="ai-cards" role="list">
      {cards.map((p) => {
        const [tone, label] = STOCK[p.stockStatus] ?? STOCK.in_stock;
        return (
          <div className="ai-card" role="listitem" key={p.id}>
            <img src={p.imgSrc} alt="" loading="lazy" onError={onImgError} />
            <div className="ai-card-body">
              <Link to={`/product/${p.id}`} onClick={onNavigate} className="ai-card-title">{p.title}</Link>
              <div className="fw-bold">{money(p.price)}</div>
              <span className={`badge text-bg-${tone}`}>{label}</span>
              {user && (
                <button type="button" className="btn btn-sm btn-warning mt-2 w-100" disabled={p.stockStatus === "out_of_stock" || busyId === p.id} onClick={() => add(p.id, 1)}>
                  {busyId === p.id ? "Adding…" : "Add to Cart"}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function CompareTable({ comparison }) {
  if (!comparison?.columns?.length) return null;
  const { columns, rows, cheapestId } = comparison;
  return (
    <div className="ai-compare table-responsive">
      <table className="table table-dark table-sm align-middle mb-0">
        <thead>
          <tr>
            <th scope="col"><span className="visually-hidden">Attribute</span></th>
            {columns.map((c) => (
              <th scope="col" key={c.id}>
                <Link to={`/product/${c.id}`}>{c.title}</Link>
                {c.id === cheapestId && <span className="badge text-bg-success ms-1">Lowest price</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              {r.values.map((v, i) => <td key={i}>{v}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CartSummary({ cart, onNavigate }) {
  if (!cart) return null;
  if (!cart.items?.length) return <div className="ai-panel">Your cart is empty.</div>;
  return (
    <div className="ai-panel">
      <ul className="list-unstyled mb-2">
        {cart.items.map((i) => (
          <li key={i.productId} className="d-flex justify-content-between gap-2">
            <span>{i.qty} × {i.title}{!i.available && <span className="badge text-bg-warning ms-1">Check stock</span>}</span>
            <span>{money(i.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <div className="d-flex justify-content-between fw-bold border-top pt-2">
        <span>Total ({cart.totalQty} items)</span><span>{money(cart.totalPrice)}</span>
      </div>
      <Link to="/cart" onClick={onNavigate} className="btn btn-sm btn-outline-warning mt-2">Go to cart</Link>
    </div>
  );
}

export function OrderList({ orders }) {
  if (!orders?.length) return null;
  return (
    <div className="ai-panel">
      {orders.map((o) => (
        <div key={o.orderId} className="mb-2">
          <div className="d-flex justify-content-between align-items-center">
            <span className="small text-secondary">#{o.orderId.slice(-8)} · {o.placedAt ? dateTime(o.placedAt) : ""}</span>
            <span className={`badge text-bg-${STATUS_BADGE[o.status] ?? "secondary"}`}>{STATUS_LABEL[o.status] ?? o.statusLabel}</span>
          </div>
          <div>{o.items.map((i) => `${i.qty} × ${i.title}`).join(", ")}</div>
          <div className="fw-bold">{money(o.amount)}</div>
          {o.note && <div className="small text-secondary">{o.note}</div>}
        </div>
      ))}
    </div>
  );
}
