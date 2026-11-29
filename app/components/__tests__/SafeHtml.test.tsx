import { render } from "@testing-library/react";
import SafeHtml from "../SafeHtml";
import { XSS_CORPUS, ALLOWED_DATA_IMAGES, BLOCKED_DATA_IMAGES, PRAISE } from "@/lib/security/__tests__/xssCorpus";

describe("SafeHtml", () => {
  it("renders editor formatting and applies className and test id", () => {
    const { getByTestId } = render(
      <SafeHtml html="<h2>T</h2><p>a <strong>b</strong></p><ul><li><p>x</p></li></ul>" className="prose" data-testid="d" />
    );
    const el = getByTestId("d");
    expect(el).toHaveClass("prose");
    expect(el.querySelector("h2")?.textContent).toBe("T");
    expect(el.querySelector("strong")?.textContent).toBe("b");
    expect(el.querySelectorAll("li")).toHaveLength(1);
  });

  it.each(XSS_CORPUS.map((p) => [p.name, p.html]))("strips payload: %s", (_n, html) => {
    const { container } = render(<SafeHtml html={PRAISE + html} />);
    expect(container.querySelector("script, iframe, object, embed, form, style, svg")).toBeNull();
    expect(container.querySelector("[onerror], [onclick], [onload], [onfocus], [ontoggle]")).toBeNull();
    expect(container.querySelector('a[href^="javascript" i], a[href^="vbscript" i]')).toBeNull();
    expect(container.textContent).toContain("Hello");
  });

  it("allows raster data images and blocks the rest", () => {
    for (const p of ALLOWED_DATA_IMAGES) {
      const { container, unmount } = render(<SafeHtml html={p.html} />);
      expect(container.querySelector("img")).not.toBeNull();
      unmount();
    }
    for (const p of BLOCKED_DATA_IMAGES) {
      const { container, unmount } = render(<SafeHtml html={p.html} />);
      expect(container.querySelector("img")).toBeNull();
      unmount();
    }
  });

  it("renders nothing harmful for non-string input", () => {
    const { container } = render(<SafeHtml html={undefined as unknown as string} />);
    expect(container.firstElementChild?.innerHTML).toBe("");
  });
});
