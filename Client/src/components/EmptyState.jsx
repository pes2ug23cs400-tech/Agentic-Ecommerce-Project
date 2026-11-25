import { Link } from "react-router-dom";

export default function EmptyState({ title, text, to, cta }) {
  return (
    <div className="text-center py-5 border border-secondary rounded bg-dark">
      <h2 className="h4">{title}</h2>
      {text && <p className="text-secondary mb-3">{text}</p>}
      {to && (
        <Link to={to} className="btn btn-warning">
          {cta}
        </Link>
      )}
    </div>
  );
}
