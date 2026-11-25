import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { errorMessage } from "../api/client.js";
import { cartApi } from "../api/index.js";
import { useAuth } from "./AuthContext.jsx";

const EMPTY = { items: [], totalQty: 0, totalPrice: 0, hasIssues: false };
const CartContext = createContext(null);
// eslint-disable-next-line react-refresh/only-export-components
export const useCart = () => useContext(CartContext);

export function CartProvider({ children }) {
  const { user } = useAuth();
  const [cart, setCart] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const userId = user?._id ?? user?.id ?? null;

  const refresh = useCallback(async () => {
    if (!userId) return setCart(EMPTY);
    setLoading(true);
    try {
      setCart((await cartApi.get()).cart);
    } catch (e) {
      toast.error(errorMessage(e, "Could not load your cart"));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const run = useCallback(async (id, fn, okMsg) => {
    setBusyId(id);
    try {
      const d = await fn();
      setCart(d.cart);
      if (okMsg) toast.success(okMsg);
      return true;
    } catch (e) {
      toast.error(errorMessage(e));
      return false;
    } finally {
      setBusyId(null);
    }
  }, []);

  const value = useMemo(
    () => ({
      cart,
      loading,
      busyId,
      refresh,
      reset: () => setCart(EMPTY),
      add: (productId, qty = 1) => run(productId, () => cartApi.add(productId, qty), "Added to cart"),
      decrease: (productId) => run(productId, () => cartApi.decrease(productId, 1)),
      remove: (productId) => run(productId, () => cartApi.remove(productId), "Item removed"),
      clear: () => run("clear", () => cartApi.clear(), "Cart cleared"),
    }),
    [cart, loading, busyId, refresh, run]
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
