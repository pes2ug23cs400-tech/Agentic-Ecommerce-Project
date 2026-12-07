import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const api = vi.hoisted(() => ({
  status: vi.fn(), start: vi.fn(), pause: vi.fn(), resume: vi.fn(), history: vi.fn(), items: vi.fn(), errors: vi.fn(),
  products: vi.fn(), approve: vi.fn(), reject: vi.fn(), sourceCategories: vi.fn(), settings: vi.fn(), saveSettings: vi.fn(), cancel: vi.fn(),
}));
vi.mock("../../api/index.js", () => ({ agentApi: api }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import ImportAgent from "./ImportAgent.jsx";

const st = (o = {}) => ({ enabled: true, paused: false, automationEnabled: false, schedule: "0 3 * * *", categories: [], perRunLimit: 30, running: null, queued: 0, last: null, counts: { pendingReview: 2, live: 5 }, ...o });
const prod = (id, title) => ({ _id: id, title, category: "Phones", price: 8300, qty: 5, imgSrc: "x.png", brand: "B", sku: "S", importMeta: { source: "dummyjson", importedAt: "2026-12-08" } });

describe("ImportAgent admin tab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.status.mockResolvedValue(st());
    api.sourceCategories.mockResolvedValue({ categories: [{ slug: "smartphones", name: "Smartphones" }] });
    api.products.mockResolvedValue({ products: [prod("1", "Phone One"), prod("2", "Phone Two")], pages: 1 });
  });

  it("shows status counts and pending products", async () => {
    render(<ImportAgent />);
    expect(await screen.findByText("Phone One")).toBeInTheDocument();
    expect(screen.getByLabelText("Automation status")).toHaveTextContent("Pending review");
    expect(screen.getByLabelText("Automation status")).toHaveTextContent("5");
  });

  it("starts an import for a chosen category", async () => {
    api.start.mockResolvedValue({ job: {} });
    render(<ImportAgent />);
    await screen.findByText("Phone One");
    await userEvent.selectOptions(await screen.findByLabelText("Category"), "smartphones");
    await userEvent.click(screen.getByRole("button", { name: "Start import" }));
    expect(api.start).toHaveBeenCalledWith({ category: "smartphones", limit: 30 });
  });

  it("approve selected products calls the API with their ids", async () => {
    api.approve.mockResolvedValue({ modified: 1 });
    render(<ImportAgent />);
    await userEvent.click(await screen.findByLabelText("Select Phone Two"));
    await userEvent.click(screen.getByRole("button", { name: /Approve selected \(1\)/ }));
    expect(api.approve).toHaveBeenCalledWith(["2"]);
  });

  it("pause and resume buttons follow the paused state", async () => {
    api.pause.mockResolvedValue({});
    render(<ImportAgent />);
    await userEvent.click(await screen.findByRole("button", { name: "Pause" }));
    expect(api.pause).toHaveBeenCalled();
  });

  it("disables Start and explains when the agent is off on the server", async () => {
    api.status.mockResolvedValue(st({ enabled: false }));
    render(<ImportAgent />);
    expect(await screen.findByText(/switched off on the server/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start import" })).toBeDisabled();
  });

  it("shows a running job and shows errors", async () => {
    api.status.mockResolvedValue(st({ running: { _id: "j", status: "running", stats: { discovered: 7 } } }));
    api.errors.mockResolvedValue({ failedJobs: [{ _id: "j1", updatedAt: "2026-12-08", error: "Source responded 503" }], failedItems: [] });
    render(<ImportAgent />);
    expect(await screen.findByText(/7 products processed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start import" })).toBeDisabled();
    await userEvent.click(screen.getByRole("tab", { name: "Errors" }));
    await waitFor(() => expect(screen.getByText(/Source responded 503/)).toBeInTheDocument());
  });

  it("lists rejected products with reasons", async () => {
    api.items.mockResolvedValue({ items: [{ _id: "i", title: "Bad Phone", source: "dummyjson", sourceId: "9", reasons: ["Missing, zero, negative or absurd price"], createdAt: "2026-12-08" }], pages: 1 });
    render(<ImportAgent />);
    await userEvent.click(await screen.findByRole("tab", { name: "Rejected" }));
    expect(await screen.findByText(/absurd price/)).toBeInTheDocument();
    expect(api.items).toHaveBeenCalledWith({ status: "rejected", page: 1, limit: 10 });
  });
});
