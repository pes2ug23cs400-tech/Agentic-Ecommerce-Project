import { Link } from "react-router-dom";
import { money, onImgError } from "../utils/format.js";
import AddToCartButton from "./AddToCartButton.jsx";

export default function ProductCard({ product }) {
  return (
    <div className="card bg-dark text-light h-100 product-card">
      <Link to={`/product/${product._id}`} className="p-3 pb-0" aria-label={`View ${product.title}`}>
        <img src={product.imgSrc} alt={product.title} className="product-img" loading="lazy" onError={onImgError} />
      </Link>
      <div className="card-body d-flex flex-column">
        <h2 className="h6 card-title line-clamp-2">{product.title}</h2>
        <p className="small text-secondary mb-2">{product.category}</p>
        <div className="mt-auto d-flex justify-content-between align-items-center gap-2">
          <span className="badge text-bg-primary fs-6">{money(product.price)}</span>
          {product.qty > 0 && product.qty <= 5 && <small className="text-warning">Only {product.qty} left</small>}
          <AddToCartButton product={product} className="btn btn-warning btn-sm" />
        </div>
      </div>
    </div>
  );
}

export function ProductSkeletons({ n = 8 }) {
  return Array.from({ length: n }, (_, i) => (
    <div className="col" key={i} aria-hidden="true">
      <div className="skeleton" style={{ height: 330 }} />
    </div>
  ));
}
