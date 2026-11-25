import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { errorMessage } from "../api/client.js";
import { orderApi } from "../api/index.js";
import AddressCard from "../components/AddressCard.jsx";
import Spinner from "../components/Spinner.jsx";
import Stepper from "../components/Stepper.jsx";
import { dateTime, money, onImgError, STATUS_BADGE, STATUS_LABEL } from "../utils/format.js";

const TRANSIENT = ["created", "processing"];

export default function OrderConfirmation() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    let timer;
    let tries = 0;
    const load = async () => {
      try {
        const d = await orderApi.get(id);
        if (!alive) return;
        setOrder(d.order);
        // the webhook may still be finishing the order – poll briefly
        if (TRANSIENT.includes(d.order.status) && ++tries < 8) timer = setTimeout(load, 2500);
      } catch (e) {
        if (alive) setError(errorMessage(e, "Could not load this order"));
      }
    };
    load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id]);

  if (error) return <div className="alert alert-danger" role="alert">{error} <Link to="/account">Your orders</Link></div>;
  if (!order) return <Spinner />;

  const refunded = ["refunded", "refund_pending"].includes(order.status);
  const ok = !refunded && !TRANSIENT.includes(order.status) && !["failed", "cancelled"].includes(order.status);

  return (
    <>
      <Stepper current={3} />
      {ok && <div className="alert alert-success" role="status"><strong>Thank you!</strong> Your order is confirmed.</div>}
      {order.status === "refunded" && <div className="alert alert-warning" role="status">An item sold out while you were paying, so your payment has been refunded automatically.</div>}
      {order.status === "refund_pending" && <div className="alert alert-warning" role="status">An item sold out while you were paying. Your refund has been queued and will complete shortly.</div>}
      {TRANSIENT.includes(order.status) && <div className="alert alert-info" role="status">We are confirming your payment. This page will update automatically.</div>}

      <div className="row g-4">
        <div className="col-lg-7">
          <div className="table-responsive">
            <table className="table table-dark align-middle">
              <tbody>
                {order.items.map((i) => (
                  <tr key={i.productId}>
                    <td><img src={i.imgSrc} alt="" className="thumb-img me-2" onError={onImgError} />{i.title}</td>
                    <td className="text-end">{i.qty} × {money(i.unitPrice)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th>Total</th><th className="text-end">{money(order.amount)}</th></tr></tfoot>
            </table>
          </div>
        </div>
        <div className="col-lg-5">
          <div className="bg-dark rounded p-3 mb-3">
            <dl className="mb-0 small">
              <dt>Order</dt><dd className="text-break">{order._id}</dd>
              <dt>Status</dt><dd><span className={`badge text-bg-${STATUS_BADGE[order.status] ?? "secondary"}`}>{STATUS_LABEL[order.status] ?? order.status}</span></dd>
              <dt>Payment ID</dt><dd className="text-break">{order.razorpay?.paymentId ?? "—"}</dd>
              <dt>Placed</dt><dd className="mb-0">{dateTime(order.createdAt)}</dd>
            </dl>
          </div>
          <div className="bg-dark rounded p-3"><h2 className="h6">Shipping to</h2><AddressCard a={order.shippingAddress} /></div>
        </div>
      </div>
      <div className="mt-4 d-flex gap-2">
        <Link to="/" className="btn btn-warning">Continue shopping</Link>
        <Link to="/account" className="btn btn-outline-light">Your orders</Link>
      </div>
    </>
  );
}
