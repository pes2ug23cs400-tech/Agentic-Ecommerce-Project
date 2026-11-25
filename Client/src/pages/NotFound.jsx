import EmptyState from "../components/EmptyState.jsx";

export default function NotFound() {
  return <EmptyState title="404 – Page not found" text="The page you are looking for does not exist." to="/" cta="Go home" />;
}
