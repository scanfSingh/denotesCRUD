import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import InlineConfirm from "../InlineConfirm";
import MessageSlot from "../MessageSlot";

function setup(busy = false) {
  const onConfirm = jest.fn();
  const onCancel = jest.fn();
  render(<InlineConfirm title="Sure?" description="More" confirmLabel="Do it" busy={busy} onConfirm={onConfirm} onCancel={onCancel} />);
  return { onConfirm, onCancel, user: userEvent.setup() };
}

it("names itself, starts on Cancel and confirms once asked", async () => {
  const { user, onConfirm } = setup();
  const strip = screen.getByRole("alertdialog", { name: "Sure?" });
  expect(strip).toHaveAccessibleDescription("More");
  expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  await user.click(screen.getByRole("button", { name: "Do it" }));
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

it("cancels with the button and with Escape", async () => {
  const { user, onCancel, onConfirm } = setup();
  await user.keyboard("{Escape}");
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  expect(onCancel).toHaveBeenCalledTimes(2);
  expect(onConfirm).not.toHaveBeenCalled();
});

it("ignores the confirm button while busy", async () => {
  const { user, onConfirm } = setup(true);
  const confirm = screen.getByRole("button", { name: "Do it" });
  expect(confirm).toHaveAttribute("aria-disabled", "true");
  await user.click(confirm);
  expect(onConfirm).not.toHaveBeenCalled();
});

it("MessageSlot keeps one focusable status element mounted", () => {
  const ref = createRef<HTMLDivElement>();
  const { rerender } = render(<MessageSlot ref={ref} message={null} />);
  const slot = screen.getByRole("status");
  expect(slot).toBeEmptyDOMElement();
  expect(slot).toHaveAttribute("tabindex", "-1");
  rerender(<MessageSlot ref={ref} title="Time's up" message="Saved."><button>Again</button></MessageSlot>);
  expect(screen.getByRole("status")).toBe(slot);
  expect(ref.current).toBe(slot);
  expect(slot).toHaveTextContent("Time's upSaved.");
  expect(slot).not.toContainElement(screen.getByRole("button", { name: "Again" }));
});
