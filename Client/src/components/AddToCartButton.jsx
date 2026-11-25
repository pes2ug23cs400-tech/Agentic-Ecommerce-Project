import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useCart } from "../context/CartContext.jsx";

/** One button used on every screen (v1 left it unwired on detail/search/related). */
export default function AddToCartButton({ product, buyNow = false, className = "btn btn-warning", children }) {
  const { user } = useAuth();
  const { add, busyId } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const soldOut = product.qty <= 0;

  const onClick = async () => {
    if (!user) return navigate("/login", { state: { from: location.pathname + location.search } });
    const ok = await add(product._id, 1);
    if (ok && buyNow) navigate("/cart");
  };

  return (
    <button type="button" className={className} onClick={onClick} disabled={soldOut || busyId === product._id}>
      {soldOut ? "Out of stock" : busyId === product._id ? "Adding…" : children ?? (buyNow ? "Buy Now" : "Add to Cart")}
    </button>
  );
}
