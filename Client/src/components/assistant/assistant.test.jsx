import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";

const api = vi.hoisted(() => ({
  status: vi.fn(), chat: vi.fn(), confirm: vi.fn(), conversations: vi.fn(), conversation: vi.fn(), remove: vi.fn(),
}));
const auth = vi.hoisted(() => ({ user: { _id: "u1", name: "Asha" } }));
const cart = vi.hoisted(() => ({ add: vi.fn(), refresh: vi.fn(), busyId: null }));

vi.mock("../../api/index.js", () => ({ assistantApi: api }));
vi.mock("../../context/AuthContext.jsx", () => ({ useAuth: () => auth }));
vi.mock("../../context/CartContext.jsx", () => ({ useCart: () => cart }));

import AssistantWidget from "./AssistantWidget.jsx";
import { parseSpecs } from "../../pages/Admin.jsx";

const view = () => render(<MemoryRouter><AssistantWidget /></MemoryRouter>);
const openChat = async () => { view(); await userEvent.click(await screen.findByRole("button", { name: /open shopping assistant/i })); };
const say = async (t) => { await userEvent.type(screen.getByLabelText("Message"), t); await userEvent.click(screen.getByRole("button", { name: "Send" })); };

describe("AssistantWidget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.user = { _id: "u1", name: "Asha" };
    api.status.mockResolvedValue({ enabled: true });
  });

  it("is hidden for guests and when the server disables the assistant", async () => {
    auth.user = null;
    view();
    expect(screen.queryByRole("button", { name: /assistant/i })).toBeNull();
    expect(api.status).not.toHaveBeenCalled();
    auth.user = { _id: "u1" };
    api.status.mockResolvedValue({ enabled: false });
    view();
    await waitFor(() => expect(api.status).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: /open shopping assistant/i })).toBeNull();
  });

  it("opens, shows suggestions, loading state, reply text and product cards", async () => {
    let resolve;
    api.chat.mockReturnValue(new Promise((r) => { resolve = r; }));
    await openChat();
    expect(screen.getByText(/Show me phones under/)).toBeInTheDocument();
    await say("phones");
    expect(screen.getByRole("status", { name: /typing/i })).toBeInTheDocument();
    resolve({ conversationId: "c1", reply: { text: "Found one.", ui: { cards: [{ id: "p1", title: "Galaxy", price: 15000, imgSrc: "x.png", stockStatus: "in_stock" }] } }, pendingAction: null });
    expect(await screen.findByText("Found one.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Galaxy" })).toHaveAttribute("href", "/product/p1");
    await userEvent.click(screen.getByRole("button", { name: "Add to Cart" }));
    expect(cart.add).toHaveBeenCalledWith("p1", 1);
    expect(api.chat).toHaveBeenCalledWith("phones", null);
  });

  it("renders comparison table and marks the lowest price", async () => {
    api.chat.mockResolvedValue({ conversationId: "c1", reply: { text: "Compared.", ui: { comparison: { columns: [{ id: "a", title: "Phone A" }, { id: "b", title: "Phone B" }], rows: [{ label: "Price", values: ["Rs 10", "Rs 20"] }], cheapestId: "a" } } } });
    await openChat();
    await say("compare");
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByText("Lowest price")).toBeInTheDocument();
    expect(screen.getByText("Rs 20")).toBeInTheDocument();
  });

  it("add-to-cart request needs a click on Confirm, then refreshes the cart", async () => {
    api.chat.mockResolvedValue({ conversationId: "c1", reply: { text: "Please confirm." }, pendingAction: { id: "act1", summary: "Add 1 x Galaxy to your cart" } });
    api.confirm.mockResolvedValue({ status: "confirmed", message: "Added to your cart." });
    await openChat();
    await say("add it");
    expect(await screen.findByText("Add 1 x Galaxy to your cart")).toBeInTheDocument();
    expect(api.confirm).not.toHaveBeenCalled();
    expect(cart.refresh).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(api.confirm).toHaveBeenCalledWith("c1", "act1", "confirm");
    expect(await screen.findByText("Added to your cart.")).toBeInTheDocument();
    expect(cart.refresh).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Confirm" })).toBeNull();
  });

  it("Cancel does not refresh the cart", async () => {
    api.chat.mockResolvedValue({ conversationId: "c1", reply: { text: "ok" }, pendingAction: { id: "a", summary: "Add" } });
    api.confirm.mockResolvedValue({ status: "cancelled", message: "Cancelled." });
    await openChat();
    await say("x");
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(api.confirm).toHaveBeenCalledWith("c1", "a", "cancel");
    expect(cart.refresh).not.toHaveBeenCalled();
  });

  it("shows an error with Retry when the API fails (e.g. Gemini down) and recovers", async () => {
    api.chat.mockRejectedValueOnce({ response: { status: 503, data: { message: "The shopping assistant is temporarily unavailable." } } })
      .mockResolvedValueOnce({ conversationId: "c1", reply: { text: "Back again." } });
    await openChat();
    await say("hello");
    expect(await screen.findByRole("alert")).toHaveTextContent(/temporarily unavailable/);
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Back again.")).toBeInTheDocument();
  });

  it("renders model text as plain text, never as HTML", async () => {
    api.chat.mockResolvedValue({ conversationId: "c1", reply: { text: "<img src=x onerror=alert(1)> hi" } });
    await openChat();
    await say("x");
    expect(await screen.findByText(/<img src=x/)).toBeInTheDocument();
    expect(document.querySelector("img[src='x']")).toBeNull();
  });

  it("history lists saved chats and can delete one", async () => {
    api.conversations.mockResolvedValue({ conversations: [{ _id: "c9", title: "Phones chat" }] });
    api.remove.mockResolvedValue({ success: true });
    await openChat();
    await userEvent.click(screen.getByRole("button", { name: "History" }));
    expect(await screen.findByText("Phones chat")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /delete chat/i }));
    expect(api.remove).toHaveBeenCalledWith("c9");
    await waitFor(() => expect(screen.queryByText("Phones chat")).toBeNull());
  });

  it("limits the input to 500 characters", async () => {
    await openChat();
    expect(screen.getByLabelText("Message")).toHaveAttribute("maxLength", "500");
  });
});

describe("parseSpecs (admin form)", () => {
  it("turns 'Key: Value' lines into specs and ignores junk", () => {
    expect(parseSpecs("RAM: 8 GB\n\nbad line\nScreen: 6.1: OLED\n: nokey")).toEqual([
      { key: "RAM", value: "8 GB" }, { key: "Screen", value: "6.1: OLED" },
    ]);
  });
});
