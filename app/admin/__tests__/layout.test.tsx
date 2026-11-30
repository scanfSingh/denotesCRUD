import { render, screen } from "@testing-library/react";

const mockGetCurrentUserId = jest.fn();
const mockIsAdmin = jest.fn();
jest.mock("@/app/actions", () => ({
  getCurrentUserId: () => mockGetCurrentUserId(),
  isCurrentUserAdmin: () => mockIsAdmin(),
}));
const mockStats = jest.fn();
const mockFlags = jest.fn();
jest.mock("../data", () => ({
  getAdminStatsCached: () => mockStats(),
  getFlagDashboardCached: () => mockFlags(),
}));
const mockRedirect = jest.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
jest.mock("next/navigation", () => ({
  redirect: (u: string) => mockRedirect(u),
  usePathname: () => "/admin",
}));

import AdminLayout from "../layout";

const stats = { totalUsers: 7, verifiedUsers: 5, totalTopics: 1, totalNotes: 2, totalTasks: 3, recentUsers: [] };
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
  jest.clearAllMocks();
  mockGetCurrentUserId.mockResolvedValue("u1");
  mockIsAdmin.mockResolvedValue(true);
  mockStats.mockResolvedValue(stats);
  mockFlags.mockResolvedValue({ success: true, flags: [flag("ui.darkMode", false), flag("ui.apiStatusIndicator", null)] });
});

const children = <p>SECRET CHILD</p>;

describe("AdminLayout server gate", () => {
  it("redirects a signed-out visitor to /login without loading data", async () => {
    mockGetCurrentUserId.mockResolvedValue(null);
    await expect(AdminLayout({ children })).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mockRedirect).toHaveBeenCalledWith("/login");
    expect(mockStats).not.toHaveBeenCalled();
    expect(mockFlags).not.toHaveBeenCalled();
  });

  it("shows Access denied to a non-admin: no children, no data actions", async () => {
    mockIsAdmin.mockResolvedValue(false);
    render(await AdminLayout({ children }));
    expect(screen.getByRole("heading", { level: 1, name: "Access denied" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /home/i })).toHaveAttribute("href", "/");
    expect(screen.queryByText("SECRET CHILD")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(mockStats).not.toHaveBeenCalled();
    expect(mockFlags).not.toHaveBeenCalled();
  });

  it("renders the shell and children for an admin", async () => {
    render(await AdminLayout({ children }));
    expect(screen.getByText("SECRET CHILD")).toBeInTheDocument();
    expect(screen.getByText("Admin")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to app" })).toHaveAttribute("href", "/");
    const nav = screen.getByRole("navigation", { name: "Admin sections" });
    expect(nav).toHaveTextContent("7");
    expect(nav).toHaveTextContent("1 changed");
    expect(screen.getByText("Total users").nextSibling).toHaveTextContent("7");
  });

  it("stacks the sidebar above the content on small screens", async () => {
    const { container } = render(await AdminLayout({ children }));
    const shell = screen.getByRole("navigation").parentElement!;
    expect(shell.className).toMatch(/\bflex-col\b.*\bmd:flex-row\b/);
    expect(container.querySelector("nav")).toBeNull();
  });

  it("still renders when the flag dashboard fails", async () => {
    mockFlags.mockResolvedValue({ success: false, error: "x" });
    render(await AdminLayout({ children }));
    expect(screen.getByText("SECRET CHILD")).toBeInTheDocument();
    expect(screen.queryByText(/changed/)).not.toBeInTheDocument();
  });
});
