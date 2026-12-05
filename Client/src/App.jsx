import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import Navbar from "./components/Navbar.jsx";
import Spinner from "./components/Spinner.jsx";
import { AdminRoute, ProtectedRoute } from "./components/guards.jsx";
import Home from "./pages/Home.jsx";
import AssistantWidget from "./components/assistant/AssistantWidget.jsx";

const ProductDetail = lazy(() => import("./pages/ProductDetail.jsx"));
const Login = lazy(() => import("./pages/Login.jsx"));
const Register = lazy(() => import("./pages/Register.jsx"));
const Cart = lazy(() => import("./pages/Cart.jsx"));
const Shipping = lazy(() => import("./pages/Shipping.jsx"));
const Checkout = lazy(() => import("./pages/Checkout.jsx"));
const OrderConfirmation = lazy(() => import("./pages/OrderConfirmation.jsx"));
const Account = lazy(() => import("./pages/Account.jsx"));
const Admin = lazy(() => import("./pages/Admin.jsx"));
const NotFound = lazy(() => import("./pages/NotFound.jsx"));

// Old v1 URL: /product/search/:term  ->  /?search=term
function LegacySearch() {
  const { term } = useParams();
  return <Navigate to={`/?search=${encodeURIComponent(term ?? "")}`} replace />;
}

export default function App() {
  return (
    <>
      <a href="#main" className="visually-hidden-focusable position-absolute p-2 bg-warning text-dark">Skip to content</a>
      <Navbar />
      <main id="main" className="container py-4">
        <Suspense fallback={<Spinner />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/product/search/:term" element={<LegacySearch />} />
            <Route path="/product/:id" element={<ProductDetail />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/cart" element={<Cart />} />
              <Route path="/shipping" element={<Shipping />} />
              <Route path="/checkout" element={<Checkout />} />
              <Route path="/orderConfirmation/:id" element={<OrderConfirmation />} />
              <Route path="/account" element={<Account />} />
              <Route path="/profile" element={<Navigate to="/account" replace />} />
            </Route>
            <Route element={<AdminRoute />}>
              <Route path="/admin" element={<Admin />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <AssistantWidget />
      <ToastContainer position="top-right" autoClose={2500} theme="dark" newestOnTop />
    </>
  );
}
