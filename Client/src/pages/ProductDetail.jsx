import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { errorMessage } from "../api/client.js";
import { productApi } from "../api/index.js";
import AddToCartButton from "../components/AddToCartButton.jsx";
import ProductCard from "../components/ProductCard.jsx";
import Spinner from "../components/Spinner.jsx";
import { money, onImgError } from "../utils/format.js";

export default function ProductDetail() {
  const { id } = useParams();
  const [state, setState] = useState({ loading: true, product: null, error: "" });
  const [related, setRelated] = useState([]);

  useEffect(() => {
    let alive = true;
    setState({ loading: true, product: null, error: "" });
    setRelated([]);
    productApi
      .get(id)
      .then(async (d) => {
        if (!alive) return;
        setState({ loading: false, product: d.product, error: "" });
        const r = await productApi.list({ category: d.product.category, limit: 5 }).catch(() => ({ products: [] }));
        if (alive) setRelated(r.products.filter((p) => p._id !== id).slice(0, 4));
      })
      .catch((e) => alive && setState({ loading: false, product: null, error: e?.response?.status === 404 ? "This product does not exist or is no longer available." : errorMessage(e) }));
    return () => {
      alive = false;
    };
  }, [id]);

  if (state.loading) return <Spinner />;
  if (state.error)
    return (
      <div className="alert alert-warning" role="alert">
        {state.error} <Link to="/">Back to the shop</Link>
      </div>
    );
  const p = state.product;

  return (
    <>
      <div className="row g-4 align-items-start">
        <div className="col-md-5 text-center">
          <img src={p.imgSrc} alt={p.title} className="detail-img" onError={onImgError} />
        </div>
        <div className="col-md-7">
          <h1 className="h3">{p.title}</h1>
          <p className="text-secondary">{p.category}</p>
          <p>{p.description}</p>
          <p className="display-6 text-warning">{money(p.price)}</p>
          <p className={p.qty > 0 ? "text-success" : "text-danger"}>
            {p.qty > 5 ? "In stock" : p.qty > 0 ? `Only ${p.qty} left` : "Out of stock"}
          </p>
          <div className="d-flex gap-2">
            <AddToCartButton product={p} buyNow className="btn btn-primary" />
            <AddToCartButton product={p} className="btn btn-warning" />
          </div>
        </div>
      </div>
      {related.length > 0 && (
        <section className="mt-5" aria-labelledby="related">
          <h2 id="related" className="h5 mb-3">Related products</h2>
          <div className="row row-cols-1 row-cols-sm-2 row-cols-lg-4 g-3">
            {related.map((r) => (
              <div className="col" key={r._id}><ProductCard product={r} /></div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
