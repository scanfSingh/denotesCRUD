import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AdminUser } from "@/app/actions";
import { formatJoined } from "@/lib/admin/users";

const mockSetUserAdmin = jest.fn();
jest.mock("@/app/actions", () => ({ setUserAdmin: (...a: unknown[]) => mockSetUserAdmin(...a) }));

import UsersClient from "../components/UsersClient";

const mk = (i: number, over: Partial<AdminUser> = {}): AdminUser => ({
  _id: `id${i}`,
  name: `User ${String(i).padStart(2, "0")}`,
  email: `user${i}@example.com`,
  emailVerified: i % 2 === 0,
  createdAt: new Date(Date.UTC(2026, 0, 1 + i)),
  isAdmin: false,
  topicsCount: i,
  notesCount: 0,
  tasksCount: 0,
  ...over,
});

const ME = "me";
const base = [
  mk(1, { _id: ME, name: "Me Admin", isAdmin: true, emailVerified: true }),
  mk(2, { _id: "other", name: "Other Admin", isAdmin: true }),
  mk(3, { _id: "plain", name: "Plain Person" }),
];

beforeEach(() => {
  jest.clearAllMocks();
  mockSetUserAdmin.mockResolvedValue({ success: true });
});

describe("UsersClient list", () => {
  it("shows the admin-only note, labelled search and sort, and table headers with scope", () => {
    render(<UsersClient users={base} currentUserId={ME} />);
    expect(screen.getByText("Full emails are shown here because this page is admin-only.")).toBeInTheDocument();
    expect(screen.getByLabelText("Search users")).toBeInTheDocument();
    expect(screen.getByLabelText("Sort")).toBeInTheDocument();
    const heads = screen.getAllByRole("columnheader");
    expect(heads.map((h) => h.textContent)).toEqual(["User", "Status", "Topics", "Notes", "Tasks", "Joined"]);
    heads.forEach((h) => expect(h).toHaveAttribute("scope", "col"));
  });

  it("shows initials, full email, status and Admin badge text", () => {
    render(<UsersClient users={base} currentUserId={ME} />);
    const row = screen.getByRole("row", { name: /Me Admin/ });
    expect(within(row).getByText("MA")).toBeInTheDocument();
    expect(within(row).getByText("me@example.com".replace("me", "user1"))).toBeInTheDocument();
    expect(within(row).getByText("Verified")).toBeInTheDocument();
    expect(within(row).getByText("Admin")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Plain Person/ })).getByText("Unverified")).toBeInTheDocument();
  });

  it("segments expose aria-pressed and counts over the whole list", async () => {
    render(<UsersClient users={base} currentUserId={ME} />);
    const group = screen.getByRole("group", { name: "Filter users" });
    expect(within(group).getByRole("button", { name: "All 3" })).toHaveAttribute("aria-pressed", "true");
    expect(within(group).getByRole("button", { name: "Verified 2" })).toBeInTheDocument(); // id1 (true), id2 (even)
    expect(within(group).getByRole("button", { name: "Unverified 1" })).toBeInTheDocument();
    await userEvent.click(within(group).getByRole("button", { name: "Admins 2" }));
    expect(within(group).getByRole("button", { name: "Admins 2" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Plain Person")).not.toBeInTheDocument();
    // counts stay stable while typing
    await userEvent.type(screen.getByLabelText("Search users"), "zzz");
    expect(within(group).getByRole("button", { name: "All 3" })).toBeInTheDocument();
    expect(screen.getByText("No users match.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Plain Person")).toBeInTheDocument();
  });

  it("searches by name or full email, case-insensitively", async () => {
    render(<UsersClient users={base} currentUserId={ME} />);
    await userEvent.type(screen.getByLabelText("Search users"), "PLAIN");
    expect(screen.getAllByRole("row")).toHaveLength(2); // header + 1
    await userEvent.clear(screen.getByLabelText("Search users"));
    await userEvent.type(screen.getByLabelText("Search users"), "user2@EXAMPLE.com");
    expect(screen.getByText("Other Admin")).toBeInTheDocument();
  });

  it("sorts by name A-Z", async () => {
    render(<UsersClient users={base} currentUserId={ME} />);
    await userEvent.selectOptions(screen.getByLabelText("Sort"), "Name A-Z");
    const names = screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("button")[0].textContent);
    expect(names[0]).toContain("Me Admin");
    expect(names[1]).toContain("Other Admin");
    expect(names[2]).toContain("Plain Person");
  });

  it("pages 25 at a time and resets to page 1 when search, segment or sort change", async () => {
    const many = Array.from({ length: 60 }, (_, i) => mk(i + 1));
    render(<UsersClient users={many} currentUserId={null} />);
    expect(screen.getAllByRole("row")).toHaveLength(26);
    expect(screen.getByText("Showing 1-25 of 60")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Showing 26-50 of 60")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Sort"), "Oldest first");
    expect(screen.getByText("Showing 1-25 of 60")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(screen.getByRole("button", { name: /^Verified/ }));
    expect(screen.getByText("Showing 1-25 of 30")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Showing 26-30 of 30")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Search users"), "User 0");
    expect(screen.getByText(/Showing 1-\d+ of \d+/)).toBeInTheDocument();
  });

  it("announces the match count in a live region", () => {
    render(<UsersClient users={base} currentUserId={ME} />);
    expect(screen.getAllByRole("status")[0]).toHaveTextContent("3 users match");
  });
});

describe("UsersClient details panel", () => {
  it("opens a dl panel from the row button and closes it returning focus", async () => {
    render(<UsersClient users={base} currentUserId={ME} />);
    const btn = within(screen.getByRole("row", { name: /Plain Person/ })).getByRole("button");
    await userEvent.click(btn);
    expect(btn).toHaveAttribute("aria-expanded", "true");
    const panel = screen.getByRole("region", { name: "Plain Person" });
    const terms = within(panel).getAllByRole("term").map((t) => t.textContent);
    expect(terms).toEqual(["Name", "Email", "Status", "Role", "Sign-in method", "Joined", "Last login", "Topics", "Notes", "Tasks"]);
    const defs = within(panel).getAllByRole("definition").map((d) => d.textContent);
    expect(defs[1]).toBe("user3@example.com");
    expect(defs[6]).toBe("Not recorded");
    await userEvent.click(within(panel).getByRole("button", { name: "Close details" }));
    expect(screen.queryByRole("region", { name: "Plain Person" })).not.toBeInTheDocument();
    expect(btn).toHaveFocus();
  });

  it("shows Unknown for a missing joined date", async () => {
    render(<UsersClient users={[mk(1, { _id: "z", name: "No Date", createdAt: undefined })]} currentUserId={null} />);
    await userEvent.click(screen.getByRole("button", { name: /No Date/ }));
    const panel = screen.getByRole("region", { name: "No Date" });
    expect(within(panel).getAllByRole("definition")[5]).toHaveTextContent("Unknown");
  });
});

async function openPanel(name: RegExp) {
  await userEvent.click(within(screen.getByRole("row", { name })).getByRole("button"));
}

describe("UsersClient role change", () => {
  it("Make admin... opens a dialog and only confirm calls the server", async () => {
    render(<UsersClient users={base} currentUserId={ME} />);
    await openPanel(/Plain Person/);
    const opener = screen.getByRole("button", { name: "Make admin..." });
    await userEvent.click(opener);
    const dlg = screen.getByRole("dialog");
    expect(dlg).toHaveTextContent("Give Plain Person admin access?");
    expect(mockSetUserAdmin).not.toHaveBeenCalled();
    await userEvent.click(within(dlg).getByRole("button", { name: "Make admin" }));
    expect(mockSetUserAdmin).toHaveBeenCalledWith("plain", true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("Cancel, Escape and backdrop never call the server and return focus", async () => {
    render(<UsersClient users={base} currentUserId={ME} />);
    await openPanel(/Other Admin/);
    const opener = screen.getByRole("button", { name: "Remove admin..." });
    await userEvent.click(opener);
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Remove admin access from Other Admin?");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(opener).toHaveFocus();
    await userEvent.click(opener);
    await userEvent.keyboard("{Escape}");
    expect(opener).toHaveFocus();
    await userEvent.click(opener);
    await userEvent.click(screen.getByTestId("dialog-backdrop"));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(mockSetUserAdmin).not.toHaveBeenCalled();
  });

  it("confirming removal calls setUserAdmin(id, false)", async () => {
    render(<UsersClient users={base} currentUserId={ME} />);
    await openPanel(/Other Admin/);
    await userEvent.click(screen.getByRole("button", { name: "Remove admin..." }));
    await userEvent.click(screen.getByRole("button", { name: "Remove admin" }));
    expect(mockSetUserAdmin).toHaveBeenCalledWith("other", false);
  });

  it("disables removal for yourself with the reason", async () => {
    render(<UsersClient users={base} currentUserId={ME} />);
    await openPanel(/Me Admin/);
    const btn = screen.getByRole("button", { name: "Remove admin..." });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAccessibleDescription("You can't remove your own admin access. Ask another admin.");
  });

  it("disables removal for an ADMIN_EMAIL admin", async () => {
    const users = [...base, mk(9, { _id: "env", name: "Env Boss", isAdmin: true, isEnvAdmin: true })];
    render(<UsersClient users={users} currentUserId={ME} />);
    await openPanel(/Env Boss/);
    expect(screen.getByRole("button", { name: "Remove admin..." })).toBeDisabled();
    expect(screen.getByText(/ADMIN_EMAIL setting/, { selector: "p" })).toBeInTheDocument();
  });

  it("disables removal for the last admin", async () => {
    const users = [mk(1, { _id: "solo", name: "Solo Admin", isAdmin: true }), mk(2, { _id: "p", name: "Pat" })];
    render(<UsersClient users={users} currentUserId="someone-else" />);
    await openPanel(/Solo Admin/);
    expect(screen.getByRole("button", { name: "Remove admin..." })).toBeDisabled();
    expect(screen.getByText("You can't remove the last admin.")).toBeInTheDocument();
  });

  it("shows a server refusal in an alert and changes nothing", async () => {
    mockSetUserAdmin.mockResolvedValue({ success: false, error: "You can't remove the last admin." });
    render(<UsersClient users={base} currentUserId={ME} />);
    await openPanel(/Other Admin/);
    await userEvent.click(screen.getByRole("button", { name: "Remove admin..." }));
    await userEvent.click(screen.getByRole("button", { name: "Remove admin" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You can't remove the last admin.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("reflects a role change after new props arrive (row, Admins count and panel)", async () => {
    const { rerender } = render(<UsersClient users={base} currentUserId={ME} />);
    await openPanel(/Plain Person/);
    await userEvent.click(screen.getByRole("button", { name: "Make admin..." }));
    await userEvent.click(screen.getByRole("button", { name: "Make admin" }));
    expect(screen.getAllByRole("status")[0]).toHaveTextContent("Plain Person is now an admin.");
    expect(screen.getByText("Plain Person is now an admin.")).toBeInTheDocument();

    const updated = base.map((u) => (u._id === "plain" ? { ...u, isAdmin: true } : u));
    rerender(<UsersClient users={updated} currentUserId={ME} />);
    expect(screen.getByRole("button", { name: "Admins 3" })).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Plain Person/ })).getByText("Admin")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove admin..." })).toBeInTheDocument();
  });

  it.each([
    ["a recorded date", new Date("2026-03-04T12:00:00Z"), formatJoined(new Date("2026-03-04T12:00:00Z"))],
    ["a missing date", undefined, "Not recorded"],
    ["an invalid date", "not a date" as unknown as Date, "Not recorded"],
  ])("AC-4.8 last login for %s", async (_name, lastLoginAt, shown) => {
    render(<UsersClient users={[mk(1, { _id: "z", name: "Some One", lastLoginAt })]} currentUserId={null} />);
    await userEvent.click(screen.getByRole("button", { name: /Some One/ }));
    const panel = screen.getByRole("region", { name: "Some One" });
    expect(within(panel).getAllByRole("definition")[6]).toHaveTextContent(shown);
    expect(panel).not.toHaveTextContent("Never");
  });
});
