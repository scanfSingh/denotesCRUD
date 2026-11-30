import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockIngest = jest.fn();
const mockReset = jest.fn();
jest.mock("@/app/rag-actions", () => ({
  adminIngestRagUrls: (...a: unknown[]) => mockIngest(...a),
  adminResetRagKnowledgeBase: (...a: unknown[]) => mockReset(...a),
}));

import KnowledgeClient from "../components/KnowledgeClient";

const mockFetch = jest.fn();
const health = (body: unknown, ok = true) => ({ ok, json: async () => body });

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = mockFetch as unknown as typeof fetch;
  mockFetch.mockResolvedValue(health({ status: "ok", configured: true, vectorCount: 10, pendingVectorCount: 2 }));
  mockIngest.mockResolvedValue({ success: true, summary: { requested: 3, fetched: 2, chunksStored: 40, failedUrls: ["https://bad.test/x"] } });
  mockReset.mockResolvedValue({ success: true });
});

describe("status card", () => {
  it("fetches /api/rag/health with no-store on load and shows Connected with counts", async () => {
    render(<KnowledgeClient />);
    expect(await screen.findByText("Connected")).toBeInTheDocument();
    expect(screen.getByText(/10 chunks indexed · 2 pending/)).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/api/rag/health", { cache: "no-store" });
  });

  it("shows Not configured naming env vars, and disables Add pages", async () => {
    mockFetch.mockResolvedValue(health({ status: "not_configured", configured: false }));
    render(<KnowledgeClient />);
    expect(await screen.findByText("Not configured")).toBeInTheDocument();
    expect(screen.getByText(/UPSTASH_VECTOR_REST_URL, UPSTASH_VECTOR_REST_TOKEN and GEMINI_API_KEY or GROQ_API_KEY/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to knowledge base" })).toBeDisabled();
    expect(screen.getByLabelText("Page addresses, one per line")).toBeDisabled();
  });

  it("shows Unreachable on a non-OK response", async () => {
    mockFetch.mockResolvedValue(health({ error: "Unauthorized" }, false));
    render(<KnowledgeClient />);
    expect(await screen.findByText("Unreachable")).toBeInTheDocument();
  });

  it("shows Unreachable when fetch rejects", async () => {
    mockFetch.mockRejectedValue(new Error("offline"));
    render(<KnowledgeClient />);
    expect(await screen.findByText("Unreachable")).toBeInTheDocument();
  });

  it("Re-check refetches and is disabled while loading", async () => {
    render(<KnowledgeClient />);
    await screen.findByText("Connected");
    let resolve!: (v: unknown) => void;
    mockFetch.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const btn = screen.getByRole("button", { name: "Re-check" });
    await userEvent.click(btn);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Checking..." })).toBeDisabled();
    resolve(health({ status: "ok", configured: true, vectorCount: 11, pendingVectorCount: 0 }));
    expect(await screen.findByText(/11 chunks indexed/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Re-check" })).toBeEnabled();
  });
});

describe("Add pages", () => {
  it("empty input shows an error without calling the server", async () => {
    render(<KnowledgeClient />);
    await screen.findByText("Connected");
    await userEvent.click(screen.getByRole("button", { name: "Add to knowledge base" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Enter at least one page address.");
    expect(mockIngest).not.toHaveBeenCalled();
  });

  it("sends trimmed lines and renders the last run and failed URLs in a status region", async () => {
    render(<KnowledgeClient />);
    await screen.findByText("Connected");
    await userEvent.type(screen.getByLabelText("Page addresses, one per line"), "  https://a.test  {enter}{enter}https://b.test");
    await userEvent.click(screen.getByRole("button", { name: "Add to knowledge base" }));
    expect(mockIngest).toHaveBeenCalledWith(["https://a.test", "https://b.test"]);
    const text = await screen.findByText("Last run: 2 of 3 pages added, 40 chunks stored");
    const region = text.closest("[role=status]") as HTMLElement;
    expect(region).not.toBeNull();
    expect(within(region).getByText("https://bad.test/x")).toBeInTheDocument();
  });

  it("disables controls while running", async () => {
    let resolve!: (v: unknown) => void;
    mockIngest.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<KnowledgeClient />);
    await screen.findByText("Connected");
    await userEvent.type(screen.getByLabelText("Page addresses, one per line"), "https://a.test");
    await userEvent.click(screen.getByRole("button", { name: "Add to knowledge base" }));
    expect(screen.getByRole("button", { name: "Adding..." })).toBeDisabled();
    expect(screen.getByLabelText("Page addresses, one per line")).toBeDisabled();
    resolve({ success: true, summary: { requested: 1, fetched: 1, chunksStored: 1, failedUrls: [] } });
    await screen.findByText(/Last run: 1 of 1 page added/);
  });

  it("shows a server error", async () => {
    mockIngest.mockResolvedValue({ success: false, error: "Unauthorized" });
    render(<KnowledgeClient />);
    await screen.findByText("Connected");
    await userEvent.type(screen.getByLabelText("Page addresses, one per line"), "https://a.test");
    await userEvent.click(screen.getByRole("button", { name: "Add to knowledge base" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Unauthorized");
  });
});

describe("Danger zone", () => {
  it("has a Danger zone heading and says notes are kept", async () => {
    render(<KnowledgeClient />);
    await screen.findByText("Connected");
    const zone = screen.getByRole("region", { name: "Danger zone" });
    expect(zone).toHaveTextContent("Users' notes are kept.");
  });

  it("opens an alertdialog saying notes are kept; only confirm calls the action", async () => {
    render(<KnowledgeClient />);
    await screen.findByText("Connected");
    const opener = screen.getByRole("button", { name: "Reset knowledge base..." });
    await userEvent.click(opener);
    const dlg = screen.getByRole("alertdialog");
    expect(dlg).toHaveTextContent("notes are kept");
    expect(mockReset).not.toHaveBeenCalled();

    await userEvent.click(within(dlg).getByRole("button", { name: "Cancel" }));
    expect(opener).toHaveFocus();
    await userEvent.click(opener);
    await userEvent.keyboard("{Escape}");
    expect(mockReset).not.toHaveBeenCalled();
    expect(opener).toHaveFocus();

    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("button", { name: "Reset knowledge base" }));
    expect(mockReset).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Knowledge base reset. Users' notes were kept.")).toBeInTheDocument();
    // status re-checked after success: initial load + one refetch
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
    expect(opener).toHaveFocus();
  });

  it("shows an error and keeps the message out of the success state when reset fails", async () => {
    mockReset.mockResolvedValue({ success: false, error: "Unauthorized" });
    render(<KnowledgeClient />);
    await screen.findByText("Connected");
    await userEvent.click(screen.getByRole("button", { name: "Reset knowledge base..." }));
    await userEvent.click(screen.getByRole("button", { name: "Reset knowledge base" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Unauthorized");
    expect(screen.queryByText(/were kept/)).not.toBeInTheDocument();
  });
});
