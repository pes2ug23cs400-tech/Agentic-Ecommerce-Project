import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { useAuth } from "../context/AuthContext.jsx";
import { useCart } from "../context/CartContext.jsx";

export default function Navbar() {
  const { user, isAdmin, logout } = useAuth();
  const { cart, reset } = useCart();
  const navigate = useNavigate();
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);

  const submit = (e) => {
    e.preventDefault();
    const q = term.trim();
    navigate(q ? `/?search=${encodeURIComponent(q)}` : "/");
    setOpen(false);
  };
  const doLogout = async () => {
    await logout();
    reset();
    toast.info("Logged out");
    navigate("/login");
  };
  const linkCls = ({ isActive }) => `btn btn-sm ${isActive ? "btn-light" : "btn-outline-light"}`;

  return (
    <header className="sticky-top">
      <nav className="nav_bar navbar navbar-expand-md navbar-dark" aria-label="Main">
        <div className="container">
          <Link className="navbar-brand fw-bold" to="/">MERN Shop</Link>
          <button className="navbar-toggler" type="button" aria-label="Toggle navigation" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            <span className="navbar-toggler-icon" />
          </button>
          <div className={`collapse navbar-collapse ${open ? "show" : ""}`}>
            <form className="search_bar d-flex flex-grow-1 mx-md-4 my-2 my-md-0" role="search" onSubmit={submit}>
              <label htmlFor="nav-search" className="visually-hidden">Search products</label>
              <input id="nav-search" className="form-control flex-grow-1" type="search" placeholder="Search products" value={term} onChange={(e) => setTerm(e.target.value)} maxLength={80} />
              <button className="btn btn-sm text-white" type="submit" aria-label="Search">🔍</button>
            </form>
            <div className="d-flex flex-wrap gap-2 align-items-center">
              {user ? (
                <>
                  <NavLink to="/cart" className={linkCls} onClick={() => setOpen(false)}>
                    Cart <span className="badge text-bg-warning">{cart.totalQty}</span>
                    <span className="visually-hidden"> items</span>
                  </NavLink>
                  <NavLink to="/account" className={linkCls} onClick={() => setOpen(false)}>Account</NavLink>
                  {isAdmin && <NavLink to="/admin" className={linkCls} onClick={() => setOpen(false)}>Admin</NavLink>}
                  <button className="btn btn-sm btn-danger" onClick={doLogout}>Logout</button>
                </>
              ) : (
                <>
                  <NavLink to="/login" className={linkCls}>Login</NavLink>
                  <NavLink to="/register" className={linkCls}>Sign up</NavLink>
                </>
              )}
            </div>
          </div>
        </div>
      </nav>
    </header>
  );
}
