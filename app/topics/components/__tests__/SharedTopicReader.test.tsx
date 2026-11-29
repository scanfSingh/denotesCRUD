import { render, screen, fireEvent, within } from "@testing-library/react";
import SharedTopicReader from "@/app/topics/components/SharedTopicReader";
import type { SharedTopicItem } from "@/lib/topics/shared";

const mk = (id: string, title: string, extra: Partial<SharedTopicItem> = {}): SharedTopicItem => ({
  _id: id,
  title,
  description: "<p>Body text</p>",
  linkedTopics: [],
  sharedBy: "u1",
  sharedByName: "Ann",
  sharedAt: new Date("2024-03-05T12:00:00Z"),
  ...extra,
});
const t1 = mk("a", "Alpha", { linkedTopics: ["b", "zzz"] });
const t2 = mk("b", "Beta");

const mockMatchMedia = (matches: boolean) =>
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({ matches, media: query, addEventListener: jest.fn(), removeEventListener: jest.fn() }),
  });

const props = () => ({
  topic: t1,
  sharedTopics: [t1, t2],
  prevId: null,
  nextId: "b",
  onPrev: jest.fn(),
  onNext: jest.fn(),
  onClose: jest.fn(),
  onSelectTopic: jest.fn(),
});

beforeEach(() => {
  // @ts-expect-error jsdom has no matchMedia: the hook defaults to desktop
  delete window.matchMedia;
  document.body.style.overflow = "";
});

describe("SharedTopicReader (desktop)", () => {
  it("announces who shared it, when, and read-only", () => {
    render(<SharedTopicReader {...props()} />);
    const notice = screen.getByRole("status");
    expect(notice).toHaveAttribute("data-testid", "shared-notice");
    expect(notice).toHaveTextContent("Shared by Ann");
    expect(notice).toHaveTextContent(new Date("2024-03-05T12:00:00Z").toLocaleDateString());
    expect(notice).toHaveTextContent("read-only");
  });

  it("has no edit, delete, link, share or sub-topic controls and no form fields", () => {
    render(<SharedTopicReader {...props()} />);
    for (const name of [/edit/i, /delete/i, /^link/i, /share/i, /sub-topic/i, /save/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("renders the title and body, and only links to topics in the shared list", () => {
    const p = props();
    render(<SharedTopicReader {...p} />);
    expect(screen.getByRole("heading", { name: "Alpha" })).toBeInTheDocument();
    expect(screen.getByText("Body text")).toBeInTheDocument();
    const chips = screen.getByRole("region", { name: "Selected shared topic" });
    expect(within(chips).getByRole("button", { name: "Beta" })).toBeInTheDocument();
    expect(within(chips).queryByRole("button", { name: /zzz/ })).toBeNull();
    fireEvent.click(within(chips).getByRole("button", { name: "Beta" }));
    expect(p.onSelectTopic).toHaveBeenCalledWith("b");
  });

  it("Previous/Next follow the enabled state and fire handlers", () => {
    const p = props();
    render(<SharedTopicReader {...p} />);
    expect(screen.getByRole("button", { name: "Previous topic" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next topic" }));
    expect(p.onNext).toHaveBeenCalled();
  });

  it("shows a placeholder with no topic and handles missing description", () => {
    const { rerender } = render(<SharedTopicReader {...props()} topic={null} />);
    expect(screen.getByRole("status")).toHaveTextContent("Select a shared topic");
    rerender(<SharedTopicReader {...props()} topic={mk("c", "Gamma", { description: "" })} />);
    expect(screen.getByText("No description")).toBeInTheDocument();
  });
});

describe("SharedTopicReader (phone dialog)", () => {
  beforeEach(() => mockMatchMedia(false));

  it("is a dialog with the notice, Back and Escape close, and scroll lock", () => {
    const p = props();
    const { unmount } = render(<SharedTopicReader {...p} />);
    expect(screen.getByRole("dialog", { name: "Shared topic reader" })).toBeInTheDocument();
    expect(screen.getByTestId("shared-notice")).toHaveTextContent("read-only");
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.click(screen.getByRole("button", { name: "Back to topics" }));
    expect(p.onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(p.onClose).toHaveBeenCalledTimes(2);
    unmount();
    expect(document.body.style.overflow).toBe("");
  });

  it("renders nothing without a topic and has no edit control", () => {
    const { container, rerender } = render(<SharedTopicReader {...props()} topic={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<SharedTopicReader {...props()} />);
    expect(screen.queryByRole("button", { name: /edit/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Beta" }));
  });
});

describe("SharedTopicReader description sanitising (friend-shared path)", () => {
  const { XSS_CORPUS, PRAISE } = require("@/lib/security/__tests__/xssCorpus") as typeof import("@/lib/security/__tests__/xssCorpus");

  it.each(XSS_CORPUS.map((p) => [p.name, p.html]))("neutralises %s", (_n, html) => {
    render(<SharedTopicReader {...props()} topic={mk("x", "Hostile", { description: PRAISE + html })} />);
    const container = screen.getByText("Hello").closest(".prose") as HTMLElement;
    expect(container).not.toBeNull();
    expect(container.querySelector("script, iframe, object, embed, form, style, svg, math")).toBeNull();
    expect(container.querySelector("[onerror], [onclick], [onload], [onfocus], [ontoggle]")).toBeNull();
    expect(container.querySelector('a[href^="javascript" i], a[href^="vbscript" i]')).toBeNull();
    expect(container.querySelector("p strong")?.textContent).toBe("x");
  });

  it("renders legitimate and job-ready feedback markup unchanged", () => {
    const { container } = render(
      <SharedTopicReader
        {...props()}
        topic={mk("f", "Feedback", {
          description: "<p>Body</p><hr><h2>Interview feedback</h2><h3>Mock interview (ref 0123456789ab)</h3><ul><li><p>Tip: x</p></li></ul>",
        })}
      />
    );
    expect(screen.getByRole("heading", { level: 2, name: "Interview feedback" })).toBeInTheDocument();
    expect(container.querySelector("hr")).not.toBeNull();
    expect(container.querySelector("ul li p")?.textContent).toBe("Tip: x");
  });

  it.each(["", "<p></p>", "<script>x</script>"])("shows 'No description' for %j", (d) => {
    render(<SharedTopicReader {...props()} topic={mk("e", "Empty", { description: d })} />);
    expect(screen.getByText("No description")).toBeInTheDocument();
  });
});
