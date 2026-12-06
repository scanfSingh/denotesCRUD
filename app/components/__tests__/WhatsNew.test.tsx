import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import WhatsNew from "@/app/components/WhatsNew";
import { getWhatsNew, markAnnouncementsRead, setFeatureEmailsPreference } from "@/app/announcements-actions";

jest.mock("@/app/announcements-actions", () => ({
  getWhatsNew: jest.fn(),
  markAnnouncementsRead: jest.fn(),
  setFeatureEmailsPreference: jest.fn(),
}));

const ITEMS = [
  { id: "1", title: "Job match", summary: "Compare a job", label: "new", link: "/job-match", publishedAt: new Date().toISOString(), unread: true },
  { id: "2", title: "Faster topics", summary: "Quicker load", label: "improved", link: "/topics", linkText: "See topics", publishedAt: new Date().toISOString(), unread: true },
  { id: "3", title: "Fixed login", summary: "No more loop", label: "fix", publishedAt: "2026-01-01T00:00:00Z", unread: false },
];

beforeEach(() => {
  jest.clearAllMocks();
  (getWhatsNew as jest.Mock).mockResolvedValue({ items: ITEMS, unreadCount: 2, featureEmails: true });
  (markAnnouncementsRead as jest.Mock).mockResolvedValue({ success: true, unreadCount: 0 });
  (setFeatureEmailsPreference as jest.Mock).mockResolvedValue({ success: true });
});

async function renderOpen() {
  render(<WhatsNew />);
  const bell = await screen.findByRole("button", { name: "What's new, 2 unread" });
  fireEvent.click(bell);
  const dialog = await screen.findByRole("dialog", { name: "What's new" });
  return { bell, dialog };
}

describe("WhatsNew", () => {
  it("shows the badge, 44px target classes and caps at 9+", async () => {
    (getWhatsNew as jest.Mock).mockResolvedValue({ items: [], unreadCount: 12, featureEmails: true });
    render(<WhatsNew />);
    const bell = await screen.findByRole("button", { name: "What's new, 12 unread" });
    expect(bell).toHaveClass("min-h-11", "min-w-11");
    expect(screen.getByText("9+")).toBeInTheDocument();
  });

  it("hides the badge at 0", async () => {
    (getWhatsNew as jest.Mock).mockResolvedValue({ items: [], unreadCount: 0, featureEmails: true });
    render(<WhatsNew />);
    await screen.findByRole("button", { name: "What's new, 0 unread" });
    expect(screen.queryByText("0")).toBeNull();
  });

  it("opens a dialog with focus inside and mobile + md classes; opening does not mark read", async () => {
    const { dialog } = await renderOpen();
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(dialog.className).toMatch(/\binset-x-0\b/);
    expect(dialog.className).toMatch(/\bmd:w-96\b/);
    expect(markAnnouncementsRead).not.toHaveBeenCalled();
  });

  it("Escape closes and returns focus to the bell; outside mousedown closes", async () => {
    const { bell } = await renderOpen();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(bell);
    fireEvent.click(bell);
    await screen.findByRole("dialog");
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lists items in order with chips, default and custom link text, and unread text only on unread", async () => {
    const { dialog } = await renderOpen();
    const titles = Array.from(dialog.querySelectorAll("h3")).map((h) => h.textContent);
    expect(titles).toEqual(["Job match", "Faster topics", "Fixed login"]);
    expect(screen.getByText("New")).toBeInTheDocument();
    expect(screen.getByText("Improved")).toBeInTheDocument();
    expect(screen.getByText("Fix")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try it" })).toHaveAttribute("href", "/job-match");
    expect(screen.getByRole("link", { name: "See topics" })).toHaveAttribute("href", "/topics");
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.getAllByText("Unread")).toHaveLength(2);
  });

  it("Mark all as read calls the action and clears the badge", async () => {
    await renderOpen();
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    await waitFor(() => expect(markAnnouncementsRead).toHaveBeenCalledTimes(1));
    await screen.findByRole("button", { name: "What's new, 0 unread" });
    expect(screen.queryByText("Unread")).toBeNull();
  });

  it("clicking an item link marks read", async () => {
    await renderOpen();
    fireEvent.click(screen.getByRole("link", { name: "Try it" }));
    await waitFor(() => expect(markAnnouncementsRead).toHaveBeenCalledTimes(1));
  });

  it("email checkbox is checked by default and persists a toggle", async () => {
    await renderOpen();
    const box = screen.getByRole("checkbox", { name: "Email me about new features" });
    expect(box).toBeChecked();
    fireEvent.click(box);
    await waitFor(() => expect(setFeatureEmailsPreference).toHaveBeenCalledWith(false));
    expect(box).not.toBeChecked();
  });

  it("reverts and shows an alert when saving the preference fails", async () => {
    (setFeatureEmailsPreference as jest.Mock).mockResolvedValue({ success: false });
    await renderOpen();
    const box = screen.getByRole("checkbox", { name: "Email me about new features" });
    fireEvent.click(box);
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not save/i);
    expect(box).toBeChecked();
  });
});
