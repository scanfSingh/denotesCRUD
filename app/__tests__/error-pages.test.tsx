import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockRefresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mockRefresh }) }));

import ErrorPage from "../error";
import GlobalError from "../global-error";
import ErrorContent from "../components/ErrorContent";

const TEXT =
  "This page didn't load properly. Please try again. If it keeps happening, come back in a few minutes.";
const failure = (message = "secret-host refused") => Object.assign(new Error(message), { digest: "digest-123" });

let logs: jest.SpyInstance[];
const fetchMock = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = fetchMock as unknown as typeof fetch;
  logs = (["error", "warn", "log", "info"] as const).map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
});
afterEach(() => jest.restoreAllMocks());

const heading = (root = document.body) =>
  within(root).getByRole("heading", { level: 1, name: "Something went wrong" });

function expectContent(root = document.body) {
  expect(heading(root)).toHaveAccessibleDescription(TEXT);
  expect(within(root).getByText(TEXT)).toBeInTheDocument();
  expect(within(root).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  expect(within(root).getByRole("link", { name: "Go to home" })).toHaveAttribute("href", "/");
}

function expectNothingLeaked(doc = document) {
  expect(doc.documentElement.outerHTML).not.toMatch(/secret-host|digest-123|error-pages\.test/);
  for (const log of logs) expect(log).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
}

describe("error page", () => {
  it("shows the text, button and link, focuses the heading and leaks nothing", () => {
    render(<ErrorPage error={failure()} reset={jest.fn()} />);
    expect(screen.getByRole("main")).toContainElement(heading());
    expectContent();
    expect(heading()).toHaveFocus();
    expectNothingLeaked();
  });

  it("fetches the page again and resets it, by keyboard", async () => {
    const reset = jest.fn();
    const user = userEvent.setup();
    render(<ErrorPage error={failure()} reset={reset} />);
    await user.tab();
    expect(screen.getByRole("button", { name: "Try again" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);
    expect(mockRefresh.mock.invocationCallOrder[0]).toBeLessThan(reset.mock.invocationCallOrder[0]);
  });

  it("focuses the heading again when the page fails again", () => {
    const { rerender } = render(<ErrorPage error={failure()} reset={jest.fn()} />);
    act(() => screen.getByRole("button", { name: "Try again" }).focus());
    rerender(<ErrorPage error={failure("again")} reset={jest.fn()} />);
    expect(heading()).toHaveFocus();
  });
});

describe("while trying again", () => {
  it("says so, keeps focus on the button and ignores more clicks", () => {
    const onRetry = jest.fn();
    const error = failure();
    const { rerender } = render(<ErrorContent error={error} onRetry={onRetry} />);
    const button = screen.getByRole("button", { name: "Try again" });
    act(() => button.focus());
    rerender(<ErrorContent error={error} onRetry={onRetry} pending />);
    expect(button).toHaveTextContent("Trying again...");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveFocus();
    fireEvent.click(button);
    expect(onRetry).not.toHaveBeenCalled();
  });
});

describe("global error page", () => {
  it("has the same content in its own document, without router or providers, and Try again reloads the page", () => {
    // It renders <html>, so it gets a document of its own.
    const doc = document.body.appendChild(document.createElement("iframe")).contentDocument!;
    render(<GlobalError error={failure()} />, { container: doc as unknown as HTMLElement });
    expect(doc.documentElement).toHaveAttribute("lang", "en");
    expect(doc.title).toBe("Something went wrong");
    expect(doc.body.style.backgroundColor).not.toBe("");
    expect(doc.body.style.color).not.toBe("");
    expectContent(doc.body);
    expect(heading(doc.body)).toHaveFocus();
    expectNothingLeaked(doc);

    // jsdom can't reload: it reports the attempt instead.
    fireEvent.click(within(doc.body).getByRole("button", { name: "Try again" }));
    expect(mockRefresh).not.toHaveBeenCalled();
    expect(logs[0]).toHaveBeenCalledTimes(1);
    expect(String(logs[0].mock.calls[0][0])).toContain("navigation");
  });
});
