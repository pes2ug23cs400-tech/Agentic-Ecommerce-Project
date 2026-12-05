import { CartSummary, CompareTable, OrderList, ProductCards } from "./Cards.jsx";

/** Assistant text is rendered as plain text (React escapes it): model output is never injected as HTML. */
export default function MessageBubble({ message, onNavigate }) {
  const mine = message.role === "user";
  const ui = message.ui ?? {};
  return (
    <div className={`ai-msg ${mine ? "ai-msg-user" : "ai-msg-bot"}`}>
      <div className="ai-bubble" style={{ whiteSpace: "pre-wrap" }}>{message.text}</div>
      {!mine && (
        <>
          <ProductCards cards={ui.cards} onNavigate={onNavigate} />
          <CompareTable comparison={ui.comparison} />
          <CartSummary cart={ui.cart} onNavigate={onNavigate} />
          <OrderList orders={ui.orders} />
        </>
      )}
    </div>
  );
}
