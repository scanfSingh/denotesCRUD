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

const ok = { success: true, slug: "ada-abc", url: "https://denotes.co.in/u/ada-abc", imageUrl: "https://denotes.co.in/u/ada-abc/opengraph-image", role: "Backend", verifiedAt: "2026-02-01T00:00:00.000Z", linkChanged: false, linkChangesFor: [] as string[] };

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
    expect(screen.getByText("Copies already taken by other sites or people, such as previews, screenshots and downloads, cannot be recalled. Previews on other sites may take time to update, or may not update at all.")).toBeInTheDocument();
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

const CHANGES = ["first-last-initial", "first"];
const settings = { nameFormat: "full", openToWork: true, location: "Pune", linkedinUrl: "https://www.linkedin.com/in/ada" };
const { success: _success, linkChanged: _linkChanged, ...card } = ok;
const live = { shared: true, ...card, settings, linkChangesFor: CHANGES };
const off = { shared: true, linkOff: true, role: "Backend", verifiedAt: ok.verifiedAt, settings: { ...settings, nameFormat: "first" }, linkChangesFor: CHANGES };
const changed = { ...ok, slug: "ada-new", url: "https://denotes.co.in/u/ada-new", linkChanged: true };
const askFirst = { success: false, linkChange: true, error: "Saving will change your link. Please confirm and save again." };

const W1 = "Saving will change your link. Your current link will stop working and will not forward to the new one. You will need to share the new link again. If you added this card to your LinkedIn profile as a certificate, add it again with the new link and remove the old entry.";
const W2 = "Saving will create a new link. Your earlier link will not work again and will not forward to the new one. If you added this card to your LinkedIn profile as a certificate, add it again with the new link and remove the old entry.";

const button = (name: string) => screen.getByRole("button", { name });
const select = () => screen.getByLabelText("How your name is shown");
const choose = (value: string) => fireEvent.change(select(), { target: { value } });
const press = async (name: string) => {
  await act(async () => {
    fireEvent.click(button(name));
  });
};
const warning = () => document.getElementById("rc-link-change")!;
const message = () => screen.getAllByRole("status").find((el) => el !== warning())!;
async function openWith(initial: unknown) {
  state.mockResolvedValue(initial);
  render(<ShareReportCardDialog onClose={jest.fn()} />);
  await screen.findByLabelText("How your name is shown");
}

describe("link warning", () => {
  it("follows the select, with a matching button label and description", async () => {
    await openWith(live);
    expect(warning()).toHaveAttribute("role", "status");
    expect(warning()).toBeEmptyDOMElement();
    expect(select()).not.toHaveAttribute("aria-describedby");
    button("Save changes");

    const region = warning();
    select().focus();
    choose("first");
    expect(warning()).toBe(region);
    expect(warning()).toHaveTextContent(W1);
    expect(select()).toHaveAttribute("aria-describedby", "rc-link-change");
    expect(select()).toHaveFocus();
    button("Save and change link");
    expect(screen.getByText(live.url)).toBeInTheDocument();

    choose("full");
    expect(warning()).toBeEmptyDOMElement();
    expect(select()).not.toHaveAttribute("aria-describedby");
    button("Save changes");
  });
  it("for a stopped card says a new link will be created", async () => {
    await openWith({ shared: false, linkChangesFor: CHANGES });
    expect(warning()).toHaveTextContent(W2);
    button("Create a new link");
    choose("full");
    button("Create my report card");
  });
  it("sends the confirmation only while the warning shows", async () => {
    share.mockResolvedValue({ ...ok, linkChangesFor: CHANGES });
    await openWith(live);
    await press("Save changes");
    expect(share.mock.calls[0][0]).toEqual({ ...settings, acceptLinkChange: false });
    choose("first");
    await press("Save and change link");
    expect(share.mock.calls[1][0]).toEqual({ ...settings, nameFormat: "first", acceptLinkChange: true });
  });
});

describe("when the server asks for confirmation", () => {
  it("keeps the values, says nothing was saved, and confirms on the next save", async () => {
    share.mockResolvedValueOnce(askFirst).mockResolvedValueOnce(changed);
    await openWith({ ...live, linkChangesFor: [] });
    choose("first");
    await press("Save changes");
    expect(share.mock.calls[0][0]).toMatchObject({ acceptLinkChange: false });
    expect(warning()).toHaveTextContent(`Not saved yet. Check the note below, then save again.${W1}`);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(select()).toHaveValue("first");
    expect(select()).toHaveFocus();
    expect(screen.getByLabelText("Location & availability")).toHaveValue("Pune");
    expect(screen.getByLabelText("LinkedIn profile (for Contact)")).toHaveValue(settings.linkedinUrl);
    await press("Save and change link");
    expect(share.mock.calls[1][0]).toMatchObject({ nameFormat: "first", acceptLinkChange: true });
    expect(screen.queryByText("Not saved yet.")).toBeNull();
  });
  it("drops the not saved line when the format changes, and keeps the warning for that format", async () => {
    share.mockResolvedValue(askFirst);
    await openWith({ shared: false });
    await press("Create my report card");
    expect(warning()).toHaveTextContent("Not saved yet.");
    choose("full");
    expect(warning()).toBeEmptyDOMElement();
    choose("first-last-initial");
    expect(warning().textContent).toBe(W2);
  });
});

describe("link off", () => {
  const body = () => document.getElementById("rc-link-off")!;

  it("explains the state, offers no link, and the text follows the select", async () => {
    await openWith(off);
    expect(screen.getByRole("heading", { level: 3, name: "Your link is off" })).toBeInTheDocument();
    expect(body()).toHaveTextContent("Your report card is not public right now. A link can show only as much of your name as the format you choose. Save to create a new link.");
    expect(warning()).toHaveTextContent(W2);
    expect(select()).toHaveAttribute("aria-describedby", "rc-link-off rc-link-change");
    expect(select()).toHaveFocus();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Copy link" })).toBeNull();
    button("Create a new link");

    choose("full");
    expect(body()).toHaveTextContent("Your report card is not public right now. A link can show only as much of your name as the format you choose. Save to turn your link back on.");
    expect(select()).toHaveAttribute("aria-describedby", "rc-link-off");
    button("Turn my link back on");
  });
  it("turns the link back on", async () => {
    share.mockResolvedValue(ok);
    await openWith(off);
    choose("full");
    await press("Turn my link back on");
    expect(message()).toHaveTextContent(/^Your report card is public\.$/);
    expect(screen.getByText(ok.url)).toBeInTheDocument();
  });
  it("can be stopped", async () => {
    stop.mockResolvedValue({ success: true });
    await openWith(off);
    await press("Stop sharing");
    expect(message()).toHaveTextContent(/^Sharing stopped\.$/);
    expect(screen.queryByText("Your link is off")).toBeNull();
    button("Create a new link");
  });
});

describe("messages and focus", () => {
  it("first share: says it is public and focuses Copy link", async () => {
    share.mockResolvedValue(ok);
    await openWith({ shared: false });
    const region = message();
    expect(region).toBeEmptyDOMElement();
    await press("Create my report card");
    expect(message()).toBe(region);
    expect(region).toHaveTextContent(/^Your report card is public\.$/);
    expect(button("Copy link")).toHaveFocus();
  });
  it("live save with the same link: says changes are saved and keeps the copied label", async () => {
    share.mockResolvedValue(ok);
    await openWith(live);
    await press("Copy link");
    await press("Save changes");
    expect(message()).toHaveTextContent(/^Changes saved\.$/);
    expect(button("Link copied")).toHaveFocus();
  });
  it("new link: says so, shows it, and resets the copied label", async () => {
    share.mockResolvedValue(changed);
    await openWith(live);
    await press("Copy link");
    button("Link copied");
    choose("first");
    await press("Save and change link");
    expect(message()).toHaveTextContent("Your report card has a new link. Share this one from now on. If you added the certificate to LinkedIn, add it again and remove the old entry.");
    expect(screen.getByText(changed.url)).toBeInTheDocument();
    expect(button("Copy link")).toHaveFocus();
    button("Save changes");
  });
  it("stopping: says so, focuses the select and keeps the formats that change the link", async () => {
    stop.mockResolvedValue({ success: true });
    await openWith(live);
    await press("Stop sharing");
    expect(message()).toHaveTextContent("Sharing stopped. Your link no longer works.");
    expect(select()).toHaveFocus();
    button("Create my report card");
    choose("first");
    expect(warning()).toHaveTextContent(W2);
  });
  it("clears the message when the next save starts", async () => {
    share.mockResolvedValueOnce(ok).mockReturnValueOnce(new Promise(() => {}));
    await openWith(live);
    await press("Save changes");
    expect(message()).not.toBeEmptyDOMElement();
    await press("Save changes");
    expect(message()).toBeEmptyDOMElement();
    expect(button("Save changes")).toBeDisabled();
  });
  it("focuses the field with an error", async () => {
    share.mockResolvedValue({ success: false, error: "Enter a LinkedIn profile link", field: "linkedinUrl" });
    await openWith(live);
    await press("Save changes");
    expect(screen.getByLabelText("LinkedIn profile (for Contact)")).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Location & availability"), { target: { value: "a".repeat(81) } });
    await press("Save changes");
    expect(screen.getByLabelText("Location & availability")).toHaveFocus();
  });
  it("focuses the pressed button after another error", async () => {
    share.mockRejectedValue(new Error("down"));
    stop.mockResolvedValue({ success: false, error: "Something went wrong. Please try again." });
    await openWith(live);
    await press("Save changes");
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");
    expect(button("Save changes")).toHaveFocus();
    await press("Stop sharing");
    expect(button("Stop sharing")).toHaveFocus();
  });
  it("locks the name select during a save, then shows the message at the top", async () => {
    let finish: (v: unknown) => void = () => {};
    share.mockReturnValue(new Promise((r) => (finish = r)));
    await open();
    const dialog = screen.getByRole("dialog");
    dialog.scrollTop = 200;
    fireEvent.click(screen.getByRole("button", { name: "Create my report card" }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(screen.getByLabelText("How your name is shown")).toBeDisabled();
    await act(async () => finish({ ...ok, linkChanged: false, linkChangesFor: [] }));
    expect(screen.getByLabelText("How your name is shown")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Copy link" })).toHaveFocus();
    expect(dialog.scrollTop).toBe(0);
  });
});
