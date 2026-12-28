import { render, screen, fireEvent, within } from "@testing-library/react";
import TopicReader from "@/app/topics/components/TopicReader";

let mockDownloads = false;
jest.mock("@/app/components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({ downloads: { enabled: mockDownloads } }),
}));

const t = (id: string, title: string, extra = {}) => ({ _id: id, title, description: "", linkedTopics: [] as string[], ...extra });
const topics = [
  t("a", "Root A"),
  t("b", "Child B", {
    parentTopicId: "a",
    description: "<p>Full <em>html</em></p>",
    linkedTopics: ["a", "c"],
    createdAt: new Date("2024-01-02"),
    updatedAt: new Date("2024-02-03"),
  }),
  t("c", "Linked C"),
];
const subject = { _id: "s1", title: "Math", description: "", color: "#123456" };

const mockMatchMedia = (matches: boolean) =>
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({ matches, media: query, addEventListener: jest.fn(), removeEventListener: jest.fn() }),
  });

function setup(topic: (typeof topics)[number] | null = topics[1], extra: Partial<React.ComponentProps<typeof TopicReader>> = {}) {
  const h = {
    onPrev: jest.fn(),
    onNext: jest.fn(),
    onClose: jest.fn(),
    onRequestEdit: jest.fn(),
    onSelectTopic: jest.fn(),
    onSelectSubject: jest.fn(),
  };
  const props = { topic, topics, subject, prevId: "a" as string | null, nextId: "c" as string | null, ...h, ...extra };
  const utils = render(<TopicReader {...props} />);
  return { ...h, ...utils, props };
}

afterEach(() => {
  // @ts-expect-error restore the jsdom default (no matchMedia)
  delete window.matchMedia;
  mockDownloads = false;
  document.body.style.overflow = "";
});

describe("TopicReader (desktop)", () => {
  it("is a region with breadcrumb, h2 title, dates line, HTML description and no dialog or Back/Close", () => {
    setup();
    const region = within(screen.getByRole("region", { name: "Selected topic" }));
    expect(region.getByRole("heading", { level: 2, name: "Child B" })).toBeInTheDocument();
    expect(region.getByText("html").tagName).toBe("EM");
    expect(region.getByText(`Updated ${new Date("2024-02-03").toLocaleDateString()} · Created ${new Date("2024-01-02").toLocaleDateString()}`)).toBeInTheDocument();
    expect(within(region.getByRole("navigation", { name: "Parent topics" })).getByRole("button", { name: "Root A" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Back to topics" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("omits each missing date part", () => {
    setup(t("b2", "Only created", { createdAt: new Date("2024-01-02") }));
    expect(screen.getByText(`Created ${new Date("2024-01-02").toLocaleDateString()}`)).toBeInTheDocument();
    expect(screen.queryByText(/Updated/)).toBeNull();
  });

  it("caps the article at 860px and shows 'No description' for an empty one", () => {
    const { container } = setup(topics[0]);
    expect(container.querySelector('article[class*="max-w-[860px]"]')).not.toBeNull();
    expect(screen.getByText("No description")).toBeInTheDocument();
  });

  it("renders the Linked topics chips; clicking selects, Edit and Previous/Next fire handlers", () => {
    const h = setup();
    expect(screen.getByRole("heading", { name: "Linked topics", level: 3 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Linked C" }));
    expect(h.onSelectTopic).toHaveBeenCalledWith("c");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(h.onRequestEdit).toHaveBeenCalledWith("b");
    fireEvent.click(screen.getByRole("button", { name: "Previous topic" }));
    expect(h.onPrev).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Next topic" }));
    expect(h.onNext).toHaveBeenCalled();
  });

  it("disables Previous/Next when there is no neighbour", () => {
    setup(topics[1], { prevId: null, nextId: null });
    expect(screen.getByRole("button", { name: "Previous topic" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next topic" })).toBeDisabled();
  });

  it("subject breadcrumb calls onSelectSubject; no Linked section without links", () => {
    const h = setup(topics[0]);
    fireEvent.click(screen.getByRole("button", { name: "Math" }));
    expect(h.onSelectSubject).toHaveBeenCalledWith("s1");
    expect(screen.queryByText("Linked topics")).toBeNull();
  });

  it("shows a placeholder when nothing is selected", () => {
    setup(null);
    expect(screen.getByRole("status")).toHaveTextContent("Select a topic to read it here.");
    expect(screen.queryByRole("region", { name: "Selected topic" })).toBeNull();
  });

  it("Escape does nothing on desktop", () => {
    const h = setup();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(h.onClose).not.toHaveBeenCalled();
  });
});

describe("TopicReader (phone dialog)", () => {
  beforeEach(() => mockMatchMedia(false));

  it("is a modal dialog with Back, Edit, breadcrumb, h2 and a bottom bar with Previous, chips and Next", () => {
    setup();
    const dialog = screen.getByRole("dialog", { name: "Topic reader" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.className).toContain("z-[60]");
    const d = within(dialog);
    expect(d.getByRole("button", { name: "Back to topics" })).toBeInTheDocument();
    expect(d.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(d.getByRole("navigation", { name: "Parent topics" })).toBeInTheDocument();
    expect(d.getByRole("heading", { level: 2, name: "Child B" })).toBeInTheDocument();
    expect(d.getByRole("button", { name: "Previous topic" })).toBeInTheDocument();
    expect(d.getByRole("button", { name: "Linked C" })).toBeInTheDocument();
    expect(d.getByRole("button", { name: "Next topic" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Selected topic" })).toBeNull();
  });

  it("every button has a 44px touch target class", () => {
    setup();
    screen.getAllByRole("button").forEach((b) => expect(b.className).toContain("min-h-11"));
  });

  it("moves focus to the heading on open", () => {
    setup();
    expect(screen.getByRole("heading", { level: 2, name: "Child B" })).toHaveFocus();
  });

  it("traps Tab: from the last control to the first, and Shift+Tab back", () => {
    setup();
    const dialog = screen.getByRole("dialog");
    const buttons = within(dialog).getAllByRole("button").filter((b) => !(b as HTMLButtonElement).disabled);
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
  });

  it("Escape and Back call onClose", () => {
    const h = setup();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(h.onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Back to topics" }));
    expect(h.onClose).toHaveBeenCalledTimes(2);
  });

  it("locks body scroll while open and restores it on close", () => {
    document.body.style.overflow = "auto";
    const { rerender, props } = setup();
    expect(document.body.style.overflow).toBe("hidden");
    rerender(<TopicReader {...props} topic={null} />);
    expect(document.body.style.overflow).toBe("auto");
  });

  it("restores body scroll on unmount", () => {
    const { unmount } = setup();
    unmount();
    expect(document.body.style.overflow).toBe("");
  });

  it("renders nothing when no topic is selected", () => {
    setup(null);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText(/Select a topic/)).toBeNull();
  });

  it("refocuses the heading after a chip selection but not away from Next", () => {
    const { rerender, props } = setup();
    const next = screen.getByRole("button", { name: "Next topic" });
    next.focus();
    rerender(<TopicReader {...props} topic={topics[2]} />);
    expect(screen.getByRole("button", { name: "Next topic" })).toHaveFocus();
    (document.activeElement as HTMLElement).blur();
    rerender(<TopicReader {...props} topic={topics[0]} />);
    expect(screen.getByRole("heading", { level: 2, name: "Root A" })).toHaveFocus();
  });
});

describe("TopicReader description sanitising", () => {
  const { XSS_CORPUS, PRAISE } = require("@/lib/security/__tests__/xssCorpus") as typeof import("@/lib/security/__tests__/xssCorpus");

  it.each(XSS_CORPUS.map((p) => [p.name, p.html]))("neutralises %s", (_n, html) => {
    setup(t("x", "Hostile", { description: PRAISE + html }));
    const container = screen.getByText("Hello").closest(".prose") as HTMLElement;
    expect(container).not.toBeNull();
    expect(container.querySelector("script, iframe, object, embed, form, style, svg, math")).toBeNull();
    expect(container.querySelector("[onerror], [onclick], [onload], [onfocus], [ontoggle]")).toBeNull();
    expect(container.querySelector('a[href^="javascript" i], a[href^="vbscript" i]')).toBeNull();
    expect(container.querySelector("p strong")?.textContent).toBe("x");
  });

  it("renders legitimate formatting, links with rel, and job-ready feedback markup unchanged", () => {
    const { container } = setup(
      t("f", "Feedback", {
        description:
          '<p>Body <a href="https://e.com" target="_blank">link</a></p><hr><h2>Interview feedback</h2><h3>Mock interview, 5 Mar 2024 (ref 0123456789ab)</h3><ul><li><p>Feedback: ok</p></li></ul>',
      })
    );
    expect(screen.getByRole("heading", { level: 2, name: "Interview feedback" })).toBeInTheDocument();
    expect(container.querySelector("hr")).not.toBeNull();
    expect(container.querySelector("h3")?.textContent).toContain("ref 0123456789ab");
    expect(container.querySelector("ul li p")?.textContent).toBe("Feedback: ok");
    expect(container.querySelector("a")?.getAttribute("rel")).toContain("noopener");
  });

  it.each(["", "<p></p>", "<script>x</script>", "<p></p>\n", "<svg onload=alert(1)>"])("shows 'No description' for %j", (d) => {
    setup(t("e", "Empty", { description: d }));
    expect(screen.getByText("No description")).toBeInTheDocument();
  });
});

describe("TopicReader download", () => {
  it.each([true, false])("offers Download when the flag is on (desktop: %s)", (desktop) => {
    mockMatchMedia(desktop);
    mockDownloads = true;
    setup();
    expect(screen.getByRole("button", { name: "Download" })).toBeInTheDocument();
  });

  it("offers nothing while the flag is off", () => {
    setup();
    expect(screen.queryByRole("button", { name: "Download" })).toBeNull();
  });
});
