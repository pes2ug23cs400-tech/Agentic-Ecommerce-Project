import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import Spinner from "./Spinner.jsx";

export function ProtectedRoute() {
  const { user, booting } = useAuth();
  const location = useLocation();
  if (booting) return <Spinner label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

export function AdminRoute() {
  const { user, booting, isAdmin } = useAuth();
  const location = useLocation();
  if (booting) return <Spinner label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!isAdmin) {
    return (
      <div className="alert alert-danger" role="alert">
        Admin access required. <a href="/">Back to the shop</a>
      </div>
    );
  }
  return <Outlet />;
}
