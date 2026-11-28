import { act, render, screen } from "@testing-library/react";
import useIsDesktop from "@/app/topics/components/useIsDesktop";

function Probe() {
  return <p>{useIsDesktop() ? "desktop" : "phone"}</p>;
}

describe("useIsDesktop", () => {
  afterEach(() => {
    // @ts-expect-error restore the jsdom default (no matchMedia)
    delete window.matchMedia;
  });

  it("defaults to desktop when matchMedia is missing", () => {
    render(<Probe />);
    expect(screen.getByText("desktop")).toBeInTheDocument();
  });

  it("follows matches, queries the lg breakpoint, reacts to change and cleans up", () => {
    let handler: ((e: { matches: boolean }) => void) | null = null;
    const remove = jest.fn();
    const matchMedia = jest.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: (_: string, h: (e: { matches: boolean }) => void) => {
        handler = h;
      },
      removeEventListener: remove,
    }));
    Object.defineProperty(window, "matchMedia", { writable: true, configurable: true, value: matchMedia });

    const { unmount } = render(<Probe />);
    expect(matchMedia).toHaveBeenCalledWith("(min-width: 1024px)");
    expect(screen.getByText("phone")).toBeInTheDocument();
    act(() => handler!({ matches: true }));
    expect(screen.getByText("desktop")).toBeInTheDocument();
    unmount();
    expect(remove).toHaveBeenCalled();
  });
});
