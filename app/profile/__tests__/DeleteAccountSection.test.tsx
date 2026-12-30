import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

let flags: { account?: { selfDeletion: boolean } } = { account: { selfDeletion: true } };
jest.mock("@/app/components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

const mockSignOut = jest.fn();
jest.mock("next-auth/react", () => ({ signOut: (...a: unknown[]) => mockSignOut(...a) }));

const mockInfo = jest.fn();
const mockSend = jest.fn();
const mockDelete = jest.fn();
jest.mock("@/app/account-actions", () => ({
  getMyDeletionInfo: () => mockInfo(),
  sendMyDeletionCode: () => mockSend(),
  deleteMyAccount: (input: unknown) => mockDelete(input),
}));

import DeleteAccountSection from "../DeleteAccountSection";

const ready = {
  status: "ready",
  proof: "password",
  email: "me@example.com",
  emailAvailable: true,
  tasksAssignedToOthers: 0,
  lastAdmin: false,
} as const;

const onBusy = jest.fn();
const onLeave = jest.fn();
const onReload = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  flags = { account: { selfDeletion: true } };
  mockInfo.mockResolvedValue(ready);
  mockSignOut.mockResolvedValue(undefined);
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const FINAL = "Delete my account permanently";

async function open(info: Record<string, unknown> = {}) {
  mockInfo.mockResolvedValue({ ...ready, ...info });
  const utils = render(<DeleteAccountSection onBusyChange={onBusy} onLeave={onLeave} onReload={onReload} />);
  fireEvent.click(button("Delete my account"));
  await screen.findByText("This cannot be undone.");
  return utils;
}

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function submit() {
  await act(async () => {
    fireEvent.click(button(FINAL));
  });
}

async function fillAndSubmit() {
  type("Your password", "Secret123");
  type("Type DELETE to confirm", "DELETE");
  await submit();
}

it("is absent when the flag is off", () => {
  flags = {};
  const { container } = render(<DeleteAccountSection />);
  expect(container).toBeEmptyDOMElement();
  expect(mockInfo).not.toHaveBeenCalled();
});

it("starts collapsed and reads nothing", () => {
  render(<DeleteAccountSection />);
  expect(screen.getByRole("heading", { level: 2, name: "Delete account" })).toBeInTheDocument();
  expect(screen.getByText("Permanently delete your account and data.")).toBeInTheDocument();
  expect(button("Delete my account")).toHaveAttribute("aria-expanded", "false");
  expect(mockInfo).not.toHaveBeenCalled();
});

it("focuses the heading on open and says it is checking", async () => {
  mockInfo.mockReturnValue(new Promise(() => {}));
  render(<DeleteAccountSection />);
  fireEvent.click(button("Delete my account"));
  expect(screen.getByRole("heading", { name: "Before you delete" })).toHaveFocus();
  expect(screen.getByText("Checking your account…")).toHaveAttribute("role", "status");
  expect(screen.queryByLabelText("Type DELETE to confirm")).toBeNull();
});

it.each([0, 1, 1234])("lists what is deleted and kept, with %i assigned tasks", async (n) => {
  await open({ tasksAssignedToOthers: n });
  for (const text of [
    "Your profile, topics, notes, subjects, CV, interviews, results and other things you created.",
    "Topics you shared. They disappear for the people you shared them with.",
    `Tasks you created, including tasks assigned to other people: ${n}.`,
    "Your public report card and invite links stop working at once.",
    "Tasks other people assigned to you stay with them, unassigned.",
    "Text other people typed themselves may still mention you.",
    "A few records without your name, address or content.",
    "Copies in our providers' backups and logs, and emails already sent.",
  ]) {
    expect(screen.getByText(text)).toBeInTheDocument();
  }
  for (const name of ["Deleted", "Stays", "Not removed at once"]) {
    expect(screen.getByRole("heading", { name })).toBeInTheDocument();
  }
  expect(screen.getByText("Want a copy first?")).toBeInTheDocument();
  expect(button("Download all my data (.zip)")).toBeEnabled();
});

it.each([["error result"], ["rejection"]])("shows no form after a failed read (%s), and can retry", async (kind) => {
  if (kind === "rejection") mockInfo.mockRejectedValueOnce(new Error("x"));
  else mockInfo.mockResolvedValueOnce({ status: "error" });
  render(<DeleteAccountSection />);
  fireEvent.click(button("Delete my account"));
  expect(
    await screen.findByText("We couldn't check your account, so deletion can't start yet. Nothing was changed."),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("Type DELETE to confirm")).toBeNull();
  fireEvent.click(button("Try again"));
  expect(await screen.findByLabelText("Type DELETE to confirm")).toBeInTheDocument();
});

it("Keep my account clears the fields, closes and focuses the collapsed button", async () => {
  await open();
  type("Your password", "abc");
  type("Type DELETE to confirm", "DEL");
  fireEvent.click(button("Keep my account"));
  expect(button("Delete my account")).toHaveFocus();
  fireEvent.click(button("Delete my account"));
  expect(await screen.findByLabelText("Your password")).toHaveValue("");
  expect(screen.getByLabelText("Type DELETE to confirm")).toHaveValue("");
});

it("the last admin gets a way out and no confirm form", async () => {
  await open({ lastAdmin: true });
  expect(
    screen.getByText("You're the only admin. Make someone else an admin first, then come back here."),
  ).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Manage users" })).toHaveAttribute("href", "/admin/users");
  expect(button("Keep my account")).toBeInTheDocument();
  expect(screen.queryByLabelText("Type DELETE to confirm")).toBeNull();
  expect(screen.queryByLabelText("Your password")).toBeNull();
  expect(screen.queryByRole("button", { name: /Download/ })).toBeNull();
});

it("shows all field errors on an empty press, focuses the first and sends nothing", async () => {
  await open();
  await submit();
  const password = screen.getByLabelText("Your password");
  const word = screen.getByLabelText("Type DELETE to confirm");
  expect(password).toHaveAccessibleDescription("Enter your password.");
  expect(word).toHaveAccessibleDescription("Type DELETE in capital letters.");
  expect(password).toHaveAttribute("aria-invalid", "true");
  expect(password).toHaveFocus();
  expect(mockDelete).not.toHaveBeenCalled();
});

it("refuses a lower-case word and accepts spaces around it", async () => {
  mockDelete.mockReturnValue(new Promise(() => {}));
  await open();
  type("Your password", "Secret123");
  type("Type DELETE to confirm", "delete");
  await submit();
  expect(screen.getByLabelText("Type DELETE to confirm")).toHaveFocus();
  expect(mockDelete).not.toHaveBeenCalled();
  type("Type DELETE to confirm", "  DELETE ");
  await submit();
  expect(mockDelete).toHaveBeenCalledWith({ word: "  DELETE ", password: "Secret123" });
});

it("has the field attributes and a password reset link", async () => {
  await open();
  expect(screen.getByLabelText("Your password")).toHaveAttribute("autocomplete", "current-password");
  const word = screen.getByLabelText("Type DELETE to confirm");
  expect(word).toHaveAttribute("autocomplete", "off");
  expect(word).toHaveAttribute("autocapitalize", "characters");
  expect(word).toHaveAttribute("spellcheck", "false");
  expect(screen.getByRole("link", { name: "Forgot your password?" })).toHaveAttribute("href", "/forgot-password");
});

it("selects a wrong password", async () => {
  mockDelete.mockResolvedValue({ status: "refused", errors: ["password-wrong"] });
  await open();
  await fillAndSubmit();
  const password = screen.getByLabelText("Your password") as HTMLInputElement;
  expect(password).toHaveAccessibleDescription("That password isn't right. Try again.");
  expect(password).toHaveFocus();
  expect(password.selectionStart).toBe(0);
  expect(password.selectionEnd).toBe("Secret123".length);
  expect(mockSignOut).not.toHaveBeenCalled();
  expect(onBusy).toHaveBeenLastCalledWith(false);
});

it.each([
  ["password-limited", "Too many tries. Wait a while, then try again."],
  ["last-admin", "You're the only admin. Make someone else an admin first, then come back here."],
  ["failed", "Deletion didn't start and nothing was changed. Try again."],
])("shows the form error for %s and focuses it", async (error, text) => {
  mockDelete.mockResolvedValue({ status: "refused", errors: [error] });
  await open();
  await fillAndSubmit();
  expect(screen.getByRole("alert")).toHaveTextContent(text);
  expect(screen.getByRole("alert")).toHaveFocus();
  expect(button(FINAL)).toBeEnabled();
});

it("disables send and delete when the flag was turned off meanwhile", async () => {
  mockDelete.mockResolvedValue({ status: "refused", errors: ["off"] });
  await open();
  await fillAndSubmit();
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Account deletion isn't available right now. Nothing was changed.",
  );
  expect(button(FINAL)).toBeDisabled();
  expect(button("Keep my account")).toBeEnabled();
});

describe("emailed code", () => {
  const codeInfo = { proof: "code" };
  async function send(status = "sent") {
    mockSend.mockResolvedValueOnce({ status });
    await act(async () => {
      fireEvent.click(button(/Email me a code|Send a new code/));
    });
  }

  it("offers to send, then shows the focused field, then says when it resends", async () => {
    await open(codeInfo);
    expect(screen.getByText(/To check it's you, we'll email a code to/)).toHaveTextContent(
      "To check it's you, we'll email a code to me@example.com.",
    );
    expect(screen.queryByLabelText("Code from the email")).toBeNull();
    expect(screen.queryByLabelText("Your password")).toBeNull();
    await send();
    const field = screen.getByLabelText("Code from the email");
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute("inputmode", "numeric");
    expect(field).toHaveAttribute("autocomplete", "one-time-code");
    expect(screen.getByText(/We sent a code to/)).toHaveTextContent(
      "We sent a code to me@example.com. It works for 15 minutes.",
    );
    await send();
    expect(screen.getByText(/We sent a new code/)).toHaveTextContent(
      "We sent a new code to me@example.com. Only the newest code works.",
    );
  });

  it("disables the button while sending", async () => {
    mockSend.mockReturnValue(new Promise(() => {}));
    await open(codeInfo);
    fireEvent.click(button("Email me a code"));
    expect(button("Sending…")).toBeDisabled();
  });

  it.each([
    ["failed", "We couldn't send the code, so nothing was changed. Try again in a few minutes.", false],
    [
      "not-configured",
      "denotes can't send email right now, so we can't check it's you. Nothing was changed. Contact the person who runs this site.",
      false,
    ],
    ["limited", "You've asked for too many codes. Use the last one we sent, or try again in an hour.", true],
  ])("says why a send was %s", async (status, text, field) => {
    await open(codeInfo);
    await send(status as string);
    expect(screen.getByText(text as string)).toBeInTheDocument();
    expect(Boolean(screen.queryByLabelText("Code from the email"))).toBe(field);
  });

  it("says at once when email is not set up", async () => {
    await open({ ...codeInfo, emailAvailable: false });
    expect(screen.getByText(/denotes can't send email right now/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Email me a code" })).toBeNull();
  });

  it("asks for a code first", async () => {
    await open(codeInfo);
    type("Type DELETE to confirm", "DELETE");
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent("Ask for a code first, then enter it here.");
    expect(button("Email me a code")).toHaveFocus();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("requires the code, and submits it without sending another", async () => {
    mockDelete.mockReturnValue(new Promise(() => {}));
    await open(codeInfo);
    await send();
    type("Type DELETE to confirm", "DELETE");
    await submit();
    expect(screen.getByLabelText("Code from the email")).toHaveAccessibleDescription(
      "Enter the code from the email.",
    );
    type("Code from the email", "123456");
    await submit();
    expect(mockDelete).toHaveBeenCalledWith({ word: "DELETE", code: "123456" });
    expect(mockSend).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["code-wrong", "That code isn't right. Check the email, or send a new code."],
    ["code-expired", "That code no longer works. Send a new code."],
    ["code-tries", "Too many wrong tries. Send a new code."],
  ])("shows %s under the code field", async (error, text) => {
    mockDelete.mockResolvedValue({ status: "refused", errors: [error] });
    await open(codeInfo);
    await send();
    type("Code from the email", "000000");
    type("Type DELETE to confirm", "DELETE");
    await submit();
    expect(screen.getByLabelText("Code from the email")).toHaveAccessibleDescription(text);
    expect(screen.getByLabelText("Code from the email")).toHaveFocus();
  });
});

describe("in progress and after", () => {
  it("disables everything, explains, warns on unload and has no cancel", async () => {
    mockDelete.mockReturnValue(new Promise(() => {}));
    await open();
    await fillAndSubmit();
    expect(button("Deleting…")).toBeDisabled();
    expect(button("Keep my account")).toBeDisabled();
    expect(button("Download all my data (.zip)")).toBeDisabled();
    expect(screen.getByLabelText("Your password")).toBeDisabled();
    const status = screen.getByText("Deleting your account. Keep this page open.").closest('[role="status"]');
    expect(status).toHaveFocus();
    expect(
      within(status as HTMLElement).getByText(
        "This can take a minute. If you close it, you can't use the account again, and any unfinished part is done later.",
      ),
    ).toBeInTheDocument();
    expect(onBusy).toHaveBeenLastCalledWith(true);
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it.each(["done", "pending", "unfinished"])("signs out, then opens the result page for %s", async (status) => {
    mockDelete.mockResolvedValue({ status });
    const prevented: boolean[] = [];
    onLeave.mockImplementation(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      prevented.push(event.defaultPrevented);
    });
    await open();
    await fillAndSubmit();
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith(`/account-deleted?state=${status}`));
    expect(mockSignOut).toHaveBeenCalledWith({ redirect: false });
    expect(mockSignOut.mock.invocationCallOrder[0]).toBeLessThan(onLeave.mock.invocationCallOrder[0]);
    expect(prevented).toEqual([false]);
    expect(onBusy).toHaveBeenLastCalledWith(true);
  });

  it("still leaves when signing out fails", async () => {
    mockDelete.mockResolvedValue({ status: "done" });
    mockSignOut.mockRejectedValue(new Error("x"));
    await open();
    await fillAndSubmit();
    await waitFor(() => expect(onLeave).toHaveBeenCalledWith("/account-deleted?state=done"));
  });

  it("goes to sign-in when the session had already ended", async () => {
    mockDelete.mockResolvedValue({ status: "signed-out" });
    await open();
    await fillAndSubmit();
    expect(mockPush).toHaveBeenCalledWith("/login");
  });

  it("admits not knowing when the reply is lost", async () => {
    mockDelete.mockRejectedValue(new Error("network"));
    await open();
    await fillAndSubmit();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "We lost the connection, so we don't know if deletion started. Reload this page. If you're asked to sign in, deletion has started.",
    );
    fireEvent.click(button("Reload"));
    expect(onReload).toHaveBeenCalled();
    expect(onBusy).toHaveBeenLastCalledWith(true);
  });
});
