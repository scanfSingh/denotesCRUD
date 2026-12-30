/**
 * @jest-environment jsdom
 */
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockSave = jest.fn();
jest.mock("@/app/admin-privacy-actions", () => ({ savePrivacySettingsAction: (v: unknown) => mockSave(v) }));

import PrivacyClient from "../PrivacyClient";

const empty = { operatorName: "", contactEmail: "", cvRetention: "" };
const full = { operatorName: "Operator A", contactEmail: "contact@example.com", cvRetention: "Period A" };
const view = (settings = empty, flagOn = false) => {
  const missing = (Object.keys(settings) as (keyof typeof settings)[]).filter((k) => !settings[k]);
  return { settings, missing, flagOn, published: flagOn && missing.length === 0 };
};
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));
const name = () => screen.getByRole("textbox", { name: "Who runs denotes" });
const email = () => screen.getByRole("textbox", { name: "Contact email" });
const period = () => screen.getByRole("textbox", { name: "How long CVs are kept" });

beforeEach(() => mockSave.mockReset());

it("starts empty without placeholders or length caps, naming what is missing", () => {
  render(<PrivacyClient initial={view()} />);
  for (const field of [name(), email(), period()]) {
    expect(field).toHaveValue("");
    expect(field).not.toHaveAttribute("placeholder");
    expect(field).not.toHaveAttribute("maxlength");
    expect(field).toHaveAccessibleDescription();
  }
  expect(screen.getByText("Not published. Still missing: Who runs denotes, Contact email, How long CVs are kept.")).toBeInTheDocument();
});

it("says to turn on the flag, or that the page is published", () => {
  const { unmount } = render(<PrivacyClient initial={view(full)} />);
  expect(screen.getByText("Not published. Turn on Privacy page in Feature flags to publish it.")).toBeInTheDocument();
  unmount();
  render(<PrivacyClient initial={view(full, true)} />);
  expect(screen.getByText("Published.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View the privacy page" })).toHaveAttribute("href", "/privacy");
});

it("shows Saving, then Saved, and updates the status", async () => {
  let done: (v: unknown) => void = () => {};
  mockSave.mockReturnValue(new Promise((r) => (done = r)));
  render(<PrivacyClient initial={view(empty, true)} />);
  fireEvent.change(name(), { target: { value: " Operator A " } });
  fireEvent.change(email(), { target: { value: full.contactEmail } });
  fireEvent.change(period(), { target: { value: full.cvRetention } });
  save();
  expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
  done({ success: true, view: view(full, true) });
  expect(await screen.findByText("Saved.")).toBeInTheDocument();
  expect(screen.getByText("Published.")).toBeInTheDocument();
  expect(name()).toHaveValue("Operator A");
});

it("keeps typed text and focuses the first bad field", async () => {
  mockSave.mockResolvedValue({ success: false, errors: { contactEmail: "email", cvRetention: "too-long" } });
  render(<PrivacyClient initial={view()} />);
  fireEvent.change(email(), { target: { value: "nobody" } });
  save();
  await waitFor(() => expect(email()).toHaveFocus());
  expect(email()).toHaveValue("nobody");
  expect(email()).toHaveAttribute("aria-invalid", "true");
  expect(email()).toHaveAccessibleDescription(/Enter a valid email address, for example name@example\.com\./);
  expect(period()).toHaveAccessibleDescription(/Use 200 characters or fewer\./);
});

it.each([
  ["a refusal", () => mockSave.mockResolvedValue({ success: false, error: "Couldn't save. Nothing was changed. Try again." })],
  ["no reply", () => mockSave.mockRejectedValue(new Error("network"))],
])("shows an alert after %s", async (_, arrange) => {
  arrange();
  render(<PrivacyClient initial={view()} />);
  save();
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save. Nothing was changed. Try again.");
});
