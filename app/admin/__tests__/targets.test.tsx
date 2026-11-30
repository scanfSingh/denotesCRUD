import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";

jest.mock("next/navigation", () => ({ usePathname: () => "/admin/users", redirect: jest.fn() }));
jest.mock("@/app/actions", () => ({
  setUserAdmin: jest.fn(),
  getCurrentUserId: async () => "me",
  isCurrentUserAdmin: async () => true,
}));
jest.mock("@/app/feature-flags-actions", () => ({ setFeatureFlagOverride: jest.fn(), clearFeatureFlagOverride: jest.fn() }));
jest.mock("@/app/rag-actions", () => ({ adminIngestRagUrls: jest.fn(), adminResetRagKnowledgeBase: jest.fn() }));
jest.mock("../data", () => ({
  getAdminStatsCached: async () => ({ totalUsers: 1, verifiedUsers: 1, totalTopics: 0, totalNotes: 0, totalTasks: 0, recentUsers: [] }),
  getFlagDashboardCached: async () => ({ success: true, flags: [] }),
}));

import AdminLayout from "../layout";
import AdminSidebar from "../components/AdminSidebar";
import UsersClient from "../components/UsersClient";
import FlagsClient from "../components/FlagsClient";
import KnowledgeClient from "../components/KnowledgeClient";

const ROLES = ["button", "link", "switch", "searchbox", "textbox", "combobox"] as const;

function expectTargets(label: string) {
  const bad: string[] = [];
  for (const role of ROLES) {
    for (const el of screen.queryAllByRole(role)) {
      if (!/min-h-11/.test(el.className)) bad.push(`${label}: ${role} "${el.textContent || el.getAttribute("aria-label")}"`);
    }
  }
  expect(bad).toEqual([]);
}

const user = {
  _id: "u1",
  name: "Ann Admin",
  email: "ann@example.com",
  isAdmin: true,
  emailVerified: true,
  createdAt: new Date("2026-01-01"),
};
const other = { ...user, _id: "u2", name: "Bob", email: "bob@example.com" };
const flag = (path: string, over = false) => ({
  path,
  category: path.split(".")[0],
  key: path.split(".")[1],
  label: "x",
  envDefault: true,
  override: over ? false : null,
  effective: !over,
});

beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ status: "ok", configured: true, vectorCount: 1, pendingVectorCount: 0 }) }) as unknown as typeof fetch;
});

describe("44px hit areas (class presence; jsdom has no layout)", () => {
  it("sidebar", () => {
    render(<AdminSidebar userCount={2} changedFlags={1} />);
    expectTargets("sidebar");
  });

  it("layout header and shell", async () => {
    render((await AdminLayout({ children: <p>x</p> })) as ReactElement);
    expectTargets("layout");
  });

  it("users: list, panel and dialog", async () => {
    render(<UsersClient users={[user, other]} currentUserId="u1" />);
    expectTargets("users list");
    await userEvent.click(within(screen.getByRole("row", { name: /Bob/ })).getByRole("button"));
    expectTargets("users panel");
    await userEvent.click(screen.getByRole("button", { name: "Remove admin..." }));
    expectTargets("users dialog");
  });

  it("flags", () => {
    render(<FlagsClient flags={[flag("ui.darkMode", true), flag("ui.apiStatusIndicator")]} />);
    expectTargets("flags");
  });

  it("knowledge, including the reset dialog", async () => {
    render(<KnowledgeClient />);
    await screen.findByText("Connected");
    expectTargets("knowledge");
    await userEvent.click(screen.getByRole("button", { name: "Reset knowledge base..." }));
    expectTargets("knowledge dialog");
  });
});
