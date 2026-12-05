import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ShareReportCardDialog from "../ShareReportCardDialog";
import { getMyReportCardState, shareReportCard, stopSharingReportCard } from "@/app/report-card-actions";

jest.mock("@/app/report-card-actions", () => ({
  getMyReportCardState: jest.fn(),
  shareReportCard: jest.fn(),
  stopSharingReportCard: jest.fn(),
}));
const state = getMyReportCardState as jest.Mock;
const share = shareReportCard as jest.Mock;
const stop = stopSharingReportCard as jest.Mock;
const writeText = jest.fn();

const ok = { success: true, slug: "ada-abc", url: "https://denotes.co.in/u/ada-abc", imageUrl: "https://denotes.co.in/u/ada-abc/opengraph-image", role: "Backend", verifiedAt: "2026-02-01T00:00:00.000Z" };

async function open() {
  const onClose = jest.fn();
  render(<ShareReportCardDialog onClose={onClose} />);
  await screen.findByRole("button", { name: "Create my report card" }).catch(() => null);
  return onClose;
}

beforeEach(() => {
  jest.clearAllMocks();
  state.mockResolvedValue({ shared: false });
  Object.assign(navigator, { clipboard: { writeText } });
});

describe("ShareReportCardDialog", () => {
  it("is a named dialog with labelled fields, privacy note and no CV download", async () => {
    await open();
    expect(screen.getByRole("dialog", { name: "Share my report card" })).toHaveAttribute("aria-modal", "true");
    expect(screen.getByLabelText("How your name is shown")).toBeInTheDocument();
    expect(screen.getByLabelText("LinkedIn profile (for Contact)")).toBeInTheDocument();
    expect(screen.getByText("Anyone with the link can see this card. Your email and interview answers are never shown. You can stop sharing any time.")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Preview" })).toBeInTheDocument();
    expect(screen.queryByText(/download my cv/i)).toBeNull();
  });
  it("shows the location counter when open to work is checked and rejects 81 chars", async () => {
    await open();
    fireEvent.click(screen.getByLabelText("Show Open to work to recruiters"));
    fireEvent.change(screen.getByLabelText("Location & availability"), { target: { value: "a".repeat(81) } });
    expect(screen.getByText("81/80")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create my report card" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("under 80");
    expect(share).not.toHaveBeenCalled();
  });
  it("shows a server validation error inline", async () => {
    share.mockResolvedValue({ success: false, error: "Enter a LinkedIn profile link", field: "linkedinUrl" });
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Create my report card" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("LinkedIn");
  });
  it("after sharing shows actions, copies the link and stops sharing", async () => {
    share.mockResolvedValue(ok);
    stop.mockResolvedValue({ success: true });
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Create my report card" }));
    expect(await screen.findByRole("link", { name: "Share on LinkedIn" })).toHaveAttribute("href", expect.stringContaining("linkedin.com/sharing/share-offsite"));
    expect(screen.getByRole("link", { name: "Download image" })).toHaveAttribute("download");
    expect(screen.getByRole("link", { name: "Add to LinkedIn profile" })).toHaveAttribute("href", expect.stringContaining("certId=ada-abc"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    });
    expect(writeText).toHaveBeenCalledWith(ok.url);
    fireEvent.click(screen.getByRole("button", { name: "Stop sharing" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Create my report card" })).toBeInTheDocument());
    expect(stop).toHaveBeenCalled();
  });
  it("closes on Escape", async () => {
    const onClose = await open();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
