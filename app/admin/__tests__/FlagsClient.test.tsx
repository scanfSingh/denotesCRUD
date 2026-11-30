import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { FeatureFlagRow } from "@/app/feature-flags-actions";

const mockSet = jest.fn();
const mockClear = jest.fn();
jest.mock("@/app/feature-flags-actions", () => ({
  setFeatureFlagOverride: (...a: unknown[]) => mockSet(...a),
  clearFeatureFlagOverride: (...a: unknown[]) => mockClear(...a),
}));

import FlagsClient from "../components/FlagsClient";

const row = (path: string, envDefault: boolean, effective = envDefault): FeatureFlagRow => {
  const [category, key] = path.split(".");
  return { path, category, key, label: key, envDefault, effective, override: effective === envDefault ? null : effective };
};

const flags = [
  row("interview.enabled", false, true), // changed
  row("interview.jobReadyVerdict", true, false), // changed, needs interview.enabled
  row("social.invites", true),
  row("navigation.home", true),
  row("ui.darkMode", false),
];

beforeEach(() => {
  jest.clearAllMocks();
  mockSet.mockResolvedValue({ success: true });
  mockClear.mockResolvedValue({ success: true });
});

describe("FlagsClient layout and filter", () => {
  it("shows the explainer, labelled search, grouped headings and footer", () => {
    render(<FlagsClient flags={flags} />);
    expect(screen.getByRole("heading", { level: 1, name: "Feature flags" })).toBeInTheDocument();
    expect(screen.getByText(/Each switch starts from its deployment default/)).toBeInTheDocument();
    expect(screen.getByLabelText("Search flags")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Interview",
      "Social",
      "Navigation",
      "Interface",
    ]);
    expect(screen.getByText("2 changed of 5 flags. Changes apply to everyone right away.")).toBeInTheDocument();
  });

  it("changed-only filter shows only overridden rows with pressed state", async () => {
    render(<FlagsClient flags={flags} />);
    const changedBtn = screen.getByRole("button", { name: "Changed only (2)" });
    await userEvent.click(changedBtn);
    expect(changedBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("switch")).toHaveLength(2);
    expect(screen.queryByText("social.invites")).not.toBeInTheDocument();
  });

  it("searches label, key path and group, with an empty state", async () => {
    render(<FlagsClient flags={flags} />);
    const search = screen.getByLabelText("Search flags");
    await userEvent.type(search, "Friend invites");
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    await userEvent.clear(search);
    await userEvent.type(search, "ui.dark");
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    await userEvent.clear(search);
    await userEvent.type(search, "interview");
    expect(screen.getAllByRole("switch")).toHaveLength(2);
    await userEvent.clear(search);
    await userEvent.type(search, "nothing-here");
    expect(screen.getByText("No flags match.")).toBeInTheDocument();
  });
});

describe("FlagsClient rows", () => {
  it("shows label, key, default, dependency text, Override badge and Reset only when changed", () => {
    render(<FlagsClient flags={flags} />);
    const verdict = screen.getByText("Job-ready verdict").closest("li")!;
    expect(within(verdict).getByText("interview.jobReadyVerdict")).toBeInTheDocument();
    expect(verdict).toHaveTextContent("default On");
    expect(verdict).toHaveTextContent("Needs: Mock interviews, Progress tracking");
    expect(within(verdict).getByText("Override")).toBeInTheDocument();
    expect(within(verdict).getByRole("button", { name: /Reset/ })).toBeInTheDocument();
    const invites = screen.getByText("Friend invites").closest("li")!;
    expect(within(invites).queryByText("Override")).not.toBeInTheDocument();
    expect(within(invites).queryByRole("button", { name: /Reset/ })).not.toBeInTheDocument();
  });

  it("shows '(currently off)' when a needed flag is off", () => {
    const rows = [row("interview.enabled", true, false), row("interview.jobReadyVerdict", true)];
    render(<FlagsClient flags={rows} />);
    expect(screen.getByText(/Needs: Mock interviews \(currently off\)/)).toBeInTheDocument();
  });

  it("each switch has role=switch, aria-checked and a name containing the label", () => {
    render(<FlagsClient flags={flags} />);
    expect(screen.getByRole("switch", { name: "Interview: Mock interviews" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "Interview: Job-ready verdict" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("switch", { name: "Social: Friend invites" })).toHaveAttribute("aria-checked", "true");
  });
});

describe("FlagsClient actions", () => {
  it("toggle calls setFeatureFlagOverride(path, !effective), updates immediately, and announces", async () => {
    render(<FlagsClient flags={flags} />);
    const sw = screen.getByRole("switch", { name: "Navigation: Home link" });
    await userEvent.click(sw);
    expect(mockSet).toHaveBeenCalledWith("navigation.home", false);
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(await screen.findByText("Home link turned off.")).toBeInTheDocument();
    expect(screen.getByText("Home link turned off.").closest("[role=status]")).not.toBeNull();
    expect(screen.getByText("3 changed of 5 flags. Changes apply to everyone right away.")).toBeInTheDocument();
  });

  it("switching back to the default removes the Override badge", async () => {
    render(<FlagsClient flags={flags} />);
    const sw = screen.getByRole("switch", { name: "Interview: Mock interviews" });
    await userEvent.click(sw);
    expect(mockSet).toHaveBeenCalledWith("interview.enabled", false);
    const li = screen.getByText("Mock interviews").closest("li")!;
    expect(within(li).queryByText("Override")).not.toBeInTheDocument();
    expect(screen.getByText("1 changed of 5 flags. Changes apply to everyone right away.")).toBeInTheDocument();
  });

  it("rolls back and shows an alert when the server fails", async () => {
    mockSet.mockResolvedValue({ success: false, error: "Unauthorized" });
    render(<FlagsClient flags={flags} />);
    const sw = screen.getByRole("switch", { name: "Social: Friend invites" });
    await userEvent.click(sw);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't update Friend invites");
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("2 changed of 5 flags. Changes apply to everyone right away.")).toBeInTheDocument();
  });

  it("rolls back when the action throws", async () => {
    mockClear.mockRejectedValue(new Error("network"));
    render(<FlagsClient flags={flags} />);
    const li = screen.getByText("Mock interviews").closest("li")!;
    await userEvent.click(within(li).getByRole("button", { name: /Reset/ }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(within(li).getByText("Override")).toBeInTheDocument();
  });

  it("Reset calls clearFeatureFlagOverride(path) and removes the badge", async () => {
    render(<FlagsClient flags={flags} />);
    const li = screen.getByText("Mock interviews").closest("li")!;
    await userEvent.click(within(li).getByRole("button", { name: /Reset/ }));
    expect(mockClear).toHaveBeenCalledWith("interview.enabled");
    expect(within(li).queryByText("Override")).not.toBeInTheDocument();
    expect(within(li).getByRole("switch")).toHaveAttribute("aria-checked", "false");
    expect(await screen.findByText(/reset to its default \(off\)/)).toBeInTheDocument();
  });

  it("disables the row's switch while its request is pending", async () => {
    let resolve!: (v: { success: true }) => void;
    mockSet.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<FlagsClient flags={flags} />);
    const sw = screen.getByRole("switch", { name: "Social: Friend invites" });
    await userEvent.click(sw);
    expect(sw).toBeDisabled();
    resolve({ success: true });
    await screen.findByText("Friend invites turned off.");
    expect(sw).not.toBeDisabled();
  });
});
