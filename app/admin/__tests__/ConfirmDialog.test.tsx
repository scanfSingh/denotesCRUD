import { useRef, useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConfirmDialog from "../components/ConfirmDialog";

function Harness({
  tone = "default",
  pending = false,
  onConfirm = jest.fn(),
  unmountOpener = false,
}: {
  tone?: "default" | "danger";
  pending?: boolean;
  onConfirm?: () => void;
  unmountOpener?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [everOpened, setEverOpened] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <div>
      <h1 tabIndex={-1}>Section</h1>
      {unmountOpener && everOpened ? null : (
        <button ref={ref} onClick={() => {
            setOpen(true);
            setEverOpened(true);
          }}>
          Open
        </button>
      )}
      <ConfirmDialog
        open={open}
        tone={tone}
        pending={pending}
        title="Sure?"
        description="This does a thing."
        confirmLabel="Do it"
        onConfirm={onConfirm}
        onCancel={() => setOpen(false)}
        returnFocusRef={ref}
      />
    </div>
  );
}

describe("ConfirmDialog", () => {
  it("renders a labelled, described, modal dialog and focuses Cancel", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const dlg = screen.getByRole("dialog", { name: "Sure?" });
    expect(dlg).toHaveAttribute("aria-modal", "true");
    expect(dlg).toHaveAccessibleDescription("This does a thing.");
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("uses alertdialog for the danger tone", async () => {
    render(<Harness tone="danger" />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("traps Tab and Shift+Tab", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    const cancel = screen.getByRole("button", { name: "Cancel" });
    const confirm = screen.getByRole("button", { name: "Do it" });
    await userEvent.tab();
    expect(confirm).toHaveFocus();
    await userEvent.tab();
    expect(cancel).toHaveFocus(); // wrapped from last to first
    await userEvent.tab({ shift: true });
    expect(confirm).toHaveFocus(); // wrapped from first to last
  });

  it("Escape closes and returns focus to the opener", async () => {
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open" });
    await userEvent.click(opener);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("backdrop click closes, clicking inside the panel does not", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.click(screen.getByText("This does a thing."));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("dialog-backdrop"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("confirm calls onConfirm only on click", async () => {
    const onConfirm = jest.fn();
    render(<Harness onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(onConfirm).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Do it" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("ignores Escape and backdrop while pending", async () => {
    render(<Harness pending />);
    // open via a non-pending render path: open state is internal, so click opener first.
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    fireEvent.keyDown(document, { key: "Escape" });
    await userEvent.click(screen.getByTestId("dialog-backdrop"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("falls back to the h1 when the opener unmounted", async () => {
    render(<Harness unmountOpener />);
    await userEvent.click(screen.getByRole("button", { name: "Open" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });
});

it("uses a custom cancel label", () => {
  render(
    <ConfirmDialog open title="Leave?" description="d" confirmLabel="Leave" cancelLabel="Stay" onConfirm={jest.fn()} onCancel={jest.fn()} />
  );
  expect(screen.getByRole("button", { name: "Stay" })).toHaveFocus();
  expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
});
