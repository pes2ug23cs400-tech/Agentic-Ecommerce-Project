import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { errorMessage } from "../api/client.js";
import { productApi } from "../api/index.js";
import EmptyState from "../components/EmptyState.jsx";
import Pagination from "../components/Pagination.jsx";
import ProductCard, { ProductSkeletons } from "../components/ProductCard.jsx";
import { money } from "../utils/format.js";

const PRICE_CHIPS = [15999, 24999, 59999, 69999, 99999];

export default function Home() {
  const [params, setParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const [state, setState] = useState({ loading: true, error: "", products: [], pages: 1, total: 0 });

  const query = useMemo(() => {
    const q = Object.fromEntries(params.entries());
    return { page: Number(q.page) || 1, search: q.search || "", category: q.category || "", maxPrice: q.maxPrice || "", sort: q.sort || "newest", inStock: q.inStock || "" };
  }, [params]);

  useEffect(() => {
    productApi.categories().then((d) => setCategories(d.categories)).catch(() => {});
  }, []);

  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: "" }));
    const p = { page: query.page, limit: 12, sort: query.sort };
    if (query.search) p.search = query.search;
    if (query.category) p.category = query.category;
    if (query.maxPrice) p.maxPrice = query.maxPrice;
    if (query.inStock) p.inStock = true;
    productApi
      .list(p)
      .then((d) => alive && setState({ loading: false, error: "", products: d.products, pages: d.pages, total: d.total }))
      .catch((e) => alive && setState((s) => ({ ...s, loading: false, error: errorMessage(e, "Could not load products") })));
    return () => {
      alive = false;
    };
  }, [query]);

  const update = (patch) => {
    const next = new URLSearchParams(params);
    Object.entries({ page: "", ...patch }).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    setParams(next);
  };
  const clearAll = () => setParams({});
  const hasFilters = query.search || query.category || query.maxPrice || query.inStock;

  return (
    <>
      <div className="sub_bar d-flex rounded mb-3" role="toolbar" aria-label="Product filters">
        <button className={`items ${!hasFilters ? "active" : ""}`} onClick={clearAll}>No Filter</button>
        {categories.map((c) => (
          <button key={c} className={`items ${query.category.toLowerCase() === c.toLowerCase() ? "active" : ""}`} onClick={() => update({ category: c })}>
            {c}
          </button>
        ))}
        {PRICE_CHIPS.map((n) => (
          <button key={n} className={`items ${Number(query.maxPrice) === n ? "active" : ""}`} onClick={() => update({ maxPrice: String(n) })} aria-label={`Under ${money(n)}`}>
            Under {money(n).replace(".00", "")}
          </button>
        ))}
      </div>

      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <div aria-live="polite">
          {query.search && <span className="me-2">Results for “{query.search}”</span>}
          {!state.loading && <small className="text-secondary">{state.total} product{state.total === 1 ? "" : "s"}</small>}
        </div>
        <div className="d-flex align-items-center gap-3">
          <div className="form-check">
            <input id="instock" className="form-check-input" type="checkbox" checked={!!query.inStock} onChange={(e) => update({ inStock: e.target.checked ? "true" : "" })} />
            <label htmlFor="instock" className="form-check-label">In stock only</label>
          </div>
          <label htmlFor="sort" className="visually-hidden">Sort by</label>
          <select id="sort" className="form-select form-select-sm w-auto" value={query.sort} onChange={(e) => update({ sort: e.target.value === "newest" ? "" : e.target.value })}>
            <option value="newest">Newest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
          </select>
        </div>
      </div>

      {state.error && (
        <div className="alert alert-danger d-flex justify-content-between align-items-center" role="alert">
          {state.error}
          <button className="btn btn-sm btn-outline-light" onClick={() => setParams(new URLSearchParams(params))}>Retry</button>
        </div>
      )}

      <div className="row row-cols-1 row-cols-sm-2 row-cols-lg-3 row-cols-xl-4 g-3">
        {state.loading ? <ProductSkeletons /> : state.products.map((p) => (
          <div className="col" key={p._id}><ProductCard product={p} /></div>
        ))}
      </div>

      {!state.loading && !state.error && state.products.length === 0 && (
        <EmptyState title="No products found" text="Try a different search or clear the filters." to="/" cta="Show all products" />
      )}
      <Pagination page={query.page} pages={state.pages} onChange={(p) => update({ page: String(p) })} />
    </>
  );
}
