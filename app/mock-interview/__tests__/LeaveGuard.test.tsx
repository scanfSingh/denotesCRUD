import { useRef } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));

import LeaveGuard from "../LeaveGuard";
import { confirmLeave } from "../../components/leaveGuard";
import { MESSAGES } from "@/lib/interview/messages";

const linkHandler = jest.fn((e: React.MouseEvent) => e.preventDefault());

function Page({ active, menu = true }: { active: boolean; menu?: boolean }) {
  const box = useRef<HTMLTextAreaElement>(null);
  return (
    <>
      {menu && (
        <a href="/topics?x=1" onClick={linkHandler}>
          <span>Topics</span>
        </a>
      )}
      <a href="/reports/interview/1" target="_blank" onClick={linkHandler}>Report</a>
      <a href="/file" download onClick={linkHandler}>File</a>
      <a href="/mock-interview?tab=progress" onClick={linkHandler}>Same page</a>
      <a href="https://example.com/" onClick={linkHandler}>Other site</a>
      <textarea ref={box} aria-label="Answer" defaultValue="typed" />
      <LeaveGuard active={active} fallbackFocusRef={box} />
    </>
  );
}

const unloadPrevented = () => {
  const e = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};
const dialog = () => screen.queryByRole("dialog", { name: MESSAGES.leaveTitle });

beforeEach(() => {
  mockPush.mockClear();
  linkHandler.mockClear();
  window.history.pushState({}, "", "/mock-interview");
});

it("asks before a link acts; Stay keeps the page and returns focus to the link", async () => {
  const user = userEvent.setup();
  render(<Page active />);
  await user.click(screen.getByText("Topics"));
  expect(dialog()).toHaveAccessibleDescription(MESSAGES.leaveBody);
  expect(linkHandler).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Stay" })).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "Stay" }));
  expect(dialog()).toBeNull();
  expect(mockPush).not.toHaveBeenCalled();
  expect(screen.getByRole("link", { name: "Topics" })).toHaveFocus();
  expect(screen.getByLabelText("Answer")).toHaveValue("typed");
  expect(unloadPrevented()).toBe(true);
});

it("Leave navigates once and switches the browser dialog off; Enter on a link asks too", async () => {
  const user = userEvent.setup();
  render(<Page active />);
  screen.getByRole("link", { name: "Topics" }).focus();
  await user.keyboard("{Enter}");
  await user.click(screen.getByRole("button", { name: "Leave" }));
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith("/topics?x=1");
  expect(unloadPrevented()).toBe(false);
});

it("Escape stays, and focus goes to the answer box when the menu has closed", async () => {
  const user = userEvent.setup();
  const { rerender } = render(<Page active />);
  await user.click(screen.getByRole("link", { name: "Topics" }));
  rerender(<Page active menu={false} />);
  await user.keyboard("{Escape}");
  expect(dialog()).toBeNull();
  expect(screen.getByLabelText("Answer")).toHaveFocus();
});

it("does not ask for modified clicks, new tabs, downloads, the same page or other sites", () => {
  render(<Page active />);
  const topics = screen.getByRole("link", { name: "Topics" });
  for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
    fireEvent.click(topics, init);
  }
  for (const name of ["Report", "File", "Same page", "Other site"]) fireEvent.click(screen.getByRole("link", { name }));
  expect(dialog()).toBeNull();
  expect(linkHandler).toHaveBeenCalledTimes(9);
});

it("does nothing while inactive", async () => {
  render(<Page active={false} />);
  fireEvent.click(screen.getByRole("link", { name: "Topics" }));
  expect(dialog()).toBeNull();
  expect(linkHandler).toHaveBeenCalledTimes(1);
  expect(unloadPrevented()).toBe(false);
  await expect(confirmLeave()).resolves.toBe(true);
});

it("confirmLeave waits for the answer", async () => {
  const user = userEvent.setup();
  render(<Page active />);
  let first!: Promise<boolean>;
  act(() => void (first = confirmLeave()));
  await user.click(await screen.findByRole("button", { name: "Stay" }));
  await expect(first).resolves.toBe(false);
  let second!: Promise<boolean>;
  act(() => void (second = confirmLeave()));
  await user.click(await screen.findByRole("button", { name: "Leave" }));
  await expect(second).resolves.toBe(true);
  expect(unloadPrevented()).toBe(false);
  expect(mockPush).not.toHaveBeenCalled();
});

it("closes the dialog when the interview finishes, and answers a waiting sign-out with no", async () => {
  const { rerender } = render(<Page active />);
  let asked!: Promise<boolean>;
  act(() => void (asked = confirmLeave()));
  await waitFor(() => expect(dialog()).not.toBeNull());
  rerender(<Page active={false} />);
  expect(dialog()).toBeNull();
  await expect(asked).resolves.toBe(false);
});
