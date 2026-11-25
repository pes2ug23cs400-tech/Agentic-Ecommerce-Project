import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { errorMessage } from "../api/client.js";
import { addressApi, orderApi } from "../api/index.js";
import AddressCard from "../components/AddressCard.jsx";
import Spinner from "../components/Spinner.jsx";
import Stepper from "../components/Stepper.jsx";
import { useCart } from "../context/CartContext.jsx";
import { money, onImgError } from "../utils/format.js";
import { loadRazorpay } from "../utils/razorpay.js";

export default function Checkout() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { cart, loading, refresh } = useCart();
  const [address, setAddress] = useState(null);
  const [paying, setPaying] = useState(false);
  const finished = useRef(false);
  const addressId = state?.addressId;

  useEffect(() => {
    if (!addressId) return;
    addressApi.list().then((d) => setAddress(d.addresses.find((a) => a._id === addressId) ?? false)).catch(() => setAddress(false));
  }, [addressId]);

  if (!addressId || address === false) return <Navigate to="/shipping" replace />;
  if (loading || address === null) return <Spinner />;
  if (cart.items.length === 0 && !finished.current) return <Navigate to="/cart" replace />;

  const done = async (orderId) => {
    finished.current = true;
    await refresh();
    navigate(`/orderConfirmation/${orderId}`, { replace: true });
  };

  const pay = async () => {
    setPaying(true);
    try {
      // The server prices the cart; we only send the address id.
      const [Razorpay, c] = await Promise.all([loadRazorpay(), orderApi.checkout(addressId)]);
      const rzp = new Razorpay({
        key: c.keyId,
        order_id: c.razorpayOrderId,
        amount: c.amountPaise,
        currency: c.currency,
        name: "MERN Shop",
        description: `Order of ${cart.totalQty} item(s)`,
        prefill: c.prefill,
        theme: { color: "#157af5" },
        modal: { ondismiss: () => { setPaying(false); toast.info("Payment cancelled. Your cart is unchanged."); } },
        handler: async (resp) => {
          try {
            await orderApi.verify({
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_signature: resp.razorpay_signature,
            });
            toast.success("Payment successful");
            await done(c.orderId);
          } catch (e) {
            const data = e?.response?.data;
            if (data?.code === "OUT_OF_STOCK_REFUND") {
              toast.warning(data.message, { autoClose: 8000 });
              await done(c.orderId);
            } else if (e?.response?.status === 202) {
              await done(c.orderId);
            } else {
              setPaying(false);
              toast.error(errorMessage(e, "We could not confirm your payment. If money was deducted it will be reconciled automatically; check your orders shortly."), { autoClose: 9000 });
              navigate(`/orderConfirmation/${c.orderId}`, { replace: true });
            }
          }
        },
      });
      rzp.on("payment.failed", (r) => {
        setPaying(false);
        toast.error(r?.error?.description || "Payment failed. Please try again.");
      });
      rzp.open();
    } catch (e) {
      setPaying(false);
      toast.error(errorMessage(e));
      if (e?.response?.data?.code === "CART_UNAVAILABLE") { await refresh(); navigate("/cart"); }
    }
  };

  return (
    <>
      <Stepper current={2} />
      <h1 className="h4 mb-3">Review and pay</h1>
      <div className="row g-4">
        <div className="col-lg-7">
          <div className="table-responsive">
            <table className="table table-dark align-middle">
              <thead><tr><th scope="col">Product</th><th scope="col" className="text-end">Qty</th><th scope="col" className="text-end">Total</th></tr></thead>
              <tbody>
                {cart.items.map((i) => (
                  <tr key={i.productId}>
                    <td><img src={i.imgSrc} alt="" className="thumb-img me-2" onError={onImgError} />{i.title}</td>
                    <td className="text-end">{i.qty}</td>
                    <td className="text-end">{money(i.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th colSpan={2} className="text-end">Total</th><th className="text-end">{money(cart.totalPrice)}</th></tr></tfoot>
            </table>
          </div>
        </div>
        <div className="col-lg-5">
          <div className="bg-dark rounded p-3 mb-3">
            <h2 className="h6">Deliver to</h2>
            <AddressCard a={address} />
            <Link to="/shipping" className="small d-inline-block mt-2">Change</Link>
          </div>
          <button className="btn btn-warning btn-lg w-100" onClick={pay} disabled={paying || cart.hasIssues}>
            {paying ? "Waiting for payment…" : `Pay ${money(cart.totalPrice)}`}
          </button>
          <p className="small text-secondary mt-2">The final amount is calculated and verified on our server. Payments are processed securely by Razorpay.</p>
        </div>
      </div>
    </>
  );
}
