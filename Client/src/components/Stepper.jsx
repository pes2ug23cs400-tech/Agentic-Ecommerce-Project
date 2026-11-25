const STEPS = ["Cart", "Address", "Pay", "Done"];
export default function Stepper({ current }) {
  return (
    <ol className="stepper d-flex flex-wrap gap-3 list-unstyled mb-4" aria-label="Checkout progress">
      {STEPS.map((s, i) => (
        <li key={s} className={`step ${i < current ? "done" : ""} ${i === current ? "current" : ""}`} aria-current={i === current ? "step" : undefined}>
          <span className="num">{i + 1}</span>{s}
        </li>
      ))}
    </ol>
  );
}
