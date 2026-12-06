import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AnnouncementsClient from "../components/AnnouncementsClient";
import {
  getAnnouncementsAdminData,
  publishAnnouncement,
  saveAnnouncement,
  sendAnnouncementEmailsNow,
  unpublishAnnouncement,
} from "@/app/admin-announcements-actions";

jest.mock("@/app/admin-announcements-actions", () => ({
  getAnnouncementsAdminData: jest.fn(),
  publishAnnouncement: jest.fn(),
  saveAnnouncement: jest.fn(),
  sendAnnouncementEmailsNow: jest.fn(),
  unpublishAnnouncement: jest.fn(),
}));

const row = (over: Record<string, unknown> = {}) => ({
  id: "1",
  title: "Job match",
  summary: "s",
  label: "new",
  status: "published",
  createdAt: "2026-12-01T00:00:00Z",
  publishedAt: "2026-12-01T00:00:00Z",
  email: { requested: true, status: "sent", sentCount: 398, targetCount: 400 },
  readCount: 5,
  ...over,
});

const base = { rows: [row()] as never, recipientCount: 400, totalUsers: 20, emailAvailable: true };

beforeEach(() => {
  jest.clearAllMocks();
  (getAnnouncementsAdminData as jest.Mock).mockResolvedValue({ success: true, ...base });
  (saveAnnouncement as jest.Mock).mockResolvedValue({ success: true, id: "x" });
  (publishAnnouncement as jest.Mock).mockResolvedValue({ success: true });
  (unpublishAnnouncement as jest.Mock).mockResolvedValue({ success: true });
  (sendAnnouncementEmailsNow as jest.Mock).mockResolvedValue({ ok: true, considered: 1, sent: 1, failed: 0 });
});

describe("AnnouncementsClient", () => {
  it("shows the title, email status label and read percentage", () => {
    render(<AnnouncementsClient {...base} />);
    expect(screen.getByRole("heading", { level: 1, name: "Announcements" })).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByText("Sent 398")).toBeInTheDocument();
    expect(within(table).getByText("25%")).toBeInTheDocument();
    expect(within(table).getByText("Published")).toBeInTheDocument();
  });

  it.each([
    [{ status: "queued", sentCount: 0, targetCount: 5 }, "Queued"],
    [{ status: "none", sentCount: 0, targetCount: 0 }, "In-app only"],
    [{ status: "skipped_not_configured", sentCount: 0, targetCount: 0 }, "Email skipped: not configured"],
    [{ status: "partial", sentCount: 3, targetCount: 9 }, "Partial 3 of 9"],
  ])("renders email status %j", (email, text) => {
    render(<AnnouncementsClient {...base} rows={[row({ email: { requested: true, ...email } })] as never} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("email checkbox shows the recipient count and is enabled when email is available", () => {
    render(<AnnouncementsClient {...base} />);
    const box = screen.getByRole("checkbox", { name: /Also email users who allow feature emails \(400\)/ });
    expect(box).toBeEnabled();
  });

  it("disables the email checkbox with an explanation when email is unavailable", () => {
    render(<AnnouncementsClient {...base} emailAvailable={false} />);
    expect(screen.getByRole("checkbox", { name: /Also email users/ })).toBeDisabled();
    expect(screen.getByText(/in-app only/i)).toBeInTheDocument();
  });

  it("shows server field errors inline", async () => {
    (saveAnnouncement as jest.Mock).mockResolvedValue({ success: false, fieldErrors: { title: "Title is required." } });
    render(<AnnouncementsClient {...base} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Publish" })[0]);
    expect(await screen.findByText("Title is required.")).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveAttribute("aria-invalid", "true");
  });

  it("Publish and Save draft submit the right mode and reload", async () => {
    render(<AnnouncementsClient {...base} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Hello" } });
    fireEvent.change(screen.getByLabelText("Summary"), { target: { value: "World" } });
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saveAnnouncement).toHaveBeenCalledWith(expect.objectContaining({ title: "Hello", summary: "World", label: "new", email: false }), "draft"));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Again" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Publish" })[0]);
    await waitFor(() => expect(saveAnnouncement).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Again" }), "publish"));
    expect(getAnnouncementsAdminData).toHaveBeenCalled();
  });

  it("unpublish asks for confirmation first", async () => {
    render(<AnnouncementsClient {...base} />);
    fireEvent.click(screen.getByRole("button", { name: "Unpublish Job match" }));
    expect(unpublishAnnouncement).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Unpublish" }));
    await waitFor(() => expect(unpublishAnnouncement).toHaveBeenCalledWith("1"));
  });

  it("offers Send now only for queued or partial rows", async () => {
    const { unmount } = render(<AnnouncementsClient {...base} />);
    expect(screen.queryByRole("button", { name: /Send email now/ })).toBeNull();
    unmount();
    render(<AnnouncementsClient {...base} rows={[row({ email: { requested: true, status: "queued", sentCount: 0, targetCount: 4 } })] as never} />);
    fireEvent.click(screen.getByRole("button", { name: /Send email now for Job match/ }));
    await waitFor(() => expect(sendAnnouncementEmailsNow).toHaveBeenCalledWith("1"));
  });
});
