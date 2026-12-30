import { render, screen, within } from "@testing-library/react";
import AdminSidebar from "../components/AdminSidebar";

let mockPath = "/admin/users";
jest.mock("next/navigation", () => ({ usePathname: () => mockPath }));

describe("AdminSidebar", () => {
  it("is a navigation landmark (not a <nav>) with seven links", () => {
    const { container } = render(<AdminSidebar userCount={128} changedFlags={3} />);
    const nav = screen.getByRole("navigation", { name: "Admin sections" });
    expect(nav.tagName).toBe("DIV");
    expect(container.querySelector("nav")).toBeNull();
    expect(within(nav).getAllByRole("link").map((l) => l.textContent)).toEqual([
      "Overview",
      "Users128",
      "Feature flags3 changed",
      "Knowledge base",
      "AI spend",
      "Announcements",
      "Privacy page",
    ]);
  });

  it.each([
    ["/admin", "Overview"],
    ["/admin/users", "Users"],
    ["/admin/flags", "Feature flags"],
    ["/admin/knowledge", "Knowledge base"],
    ["/admin/ai-spend", "AI spend"],
    ["/admin/announcements", "Announcements"],
  ])("marks only the current route (%s) with aria-current", (path, name) => {
    mockPath = path;
    render(<AdminSidebar userCount={1} changedFlags={0} />);
    const current = screen.getAllByRole("link").filter((l) => l.getAttribute("aria-current") === "page");
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(name);
  });

  it("links to the seven routes", () => {
    render(<AdminSidebar userCount={1} changedFlags={0} />);
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual([
      "/admin",
      "/admin/users",
      "/admin/flags",
      "/admin/knowledge",
      "/admin/ai-spend",
      "/admin/announcements",
      "/admin/privacy",
    ]);
  });

  it("shows the user count and hides the changed badge when 0", () => {
    mockPath = "/admin";
    render(<AdminSidebar userCount={42} changedFlags={0} />);
    expect(screen.getByRole("link", { name: /Users/ })).toHaveTextContent("42");
    expect(screen.queryByText(/changed/)).not.toBeInTheDocument();
  });

  it("stacks on phones: row/wrap by default, column only from md", () => {
    render(<AdminSidebar userCount={1} changedFlags={0} />);
    const cls = screen.getByRole("navigation").className;
    expect(cls).toMatch(/\bflex-row\b/);
    expect(cls).toMatch(/\bmd:flex-col\b/);
    expect(cls).not.toMatch(/(^|\s)flex-col\b/);
  });
});
