import { render, screen, within } from "@testing-library/react";

const mockStats = jest.fn();
const mockFlags = jest.fn();
jest.mock("../data", () => ({
  getAdminStatsCached: () => mockStats(),
  getFlagDashboardCached: () => mockFlags(),
}));
const mockRag = jest.fn();
jest.mock("@/app/rag-actions", () => ({ getRagAdminStats: () => mockRag() }));

import AdminOverviewPage from "../page";

const user = (i: number) => ({
  _id: `id${i}`,
  name: `Person ${i}`,
  email: `person${i}@example.com`,
  createdAt: new Date("2026-11-28T10:00:00Z"),
});
const flag = (path: string, override: boolean | null) => ({
  path,
  category: path.split(".")[0],
  key: path.split(".")[1],
  label: "x",
  envDefault: true,
  override,
  effective: override ?? true,
});

beforeEach(() => {
  mockStats.mockResolvedValue({
    totalUsers: 9,
    verifiedUsers: 5,
    totalTopics: 0,
    totalNotes: 0,
    totalTasks: 0,
    recentUsers: [1, 2, 3, 4, 5, 6].map(user),
  });
  mockFlags.mockResolvedValue({ success: true, flags: [flag("ui.darkMode", false), flag("ui.apiStatusIndicator", null), flag("navigation.home", null)] });
  mockRag.mockResolvedValue({ configured: true, vectorCount: 120 });
});

describe("Overview page", () => {
  it("shows up to 5 recent signups with full emails linking to /admin/users", async () => {
    render(await AdminOverviewPage());
    const section = screen.getByRole("region", { name: "Recent signups" });
    const links = within(section).getAllByRole("link", { name: /Person/ });
    expect(links).toHaveLength(5);
    expect(links[0]).toHaveAttribute("href", "/admin/users");
    expect(within(section).getByText("person1@example.com")).toBeInTheDocument();
    expect(within(section).getAllByText("28 Nov 2026")).toHaveLength(5);
  });

  it("shows the knowledge base summary and flag summary with links", async () => {
    render(await AdminOverviewPage());
    expect(screen.getByText("Connected · 120 chunks indexed")).toBeInTheDocument();
    expect(screen.getByText("1 changed of 3 flags")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage knowledge base" })).toHaveAttribute("href", "/admin/knowledge");
    expect(screen.getByRole("link", { name: "Manage feature flags" })).toHaveAttribute("href", "/admin/flags");
  });

  it("falls back to 'Status unavailable' when the RAG lookup rejects, and still renders the rest", async () => {
    mockRag.mockRejectedValue(new Error("down"));
    render(await AdminOverviewPage());
    expect(screen.getByText("Status unavailable")).toBeInTheDocument();
    expect(screen.getByText("1 changed of 3 flags")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Recent signups" })).toBeInTheDocument();
  });

  it("falls back when the flag dashboard fails", async () => {
    mockFlags.mockResolvedValue({ success: false, error: "x" });
    render(await AdminOverviewPage());
    expect(screen.getByText("Flags unavailable")).toBeInTheDocument();
  });
});
