import { render, screen, act, fireEvent } from "@testing-library/react";
import RagChatWidget, { OPEN_RAG_CHAT_EVENT } from "../RagChatWidget";

let mockPath = "/";
let mockStatus: "authenticated" | "unauthenticated" = "authenticated";
let mockRagEnabled = true;
let mockError: string | null = null;
let mockLoading = false;
let mockMessages: Array<{ role: string; content: string; sources?: Array<{ title: string; url: string }> }> = [];

jest.mock("next/navigation", () => ({ usePathname: () => mockPath }));
jest.mock("next-auth/react", () => ({
  useSession: () => ({
    data: mockStatus === "authenticated" ? { user: { name: "Test" } } : null,
    status: mockStatus,
  }),
}));
jest.mock("../FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({ ragChat: { enabled: mockRagEnabled } }),
}));
jest.mock("@/lib/useRagChat", () => ({
  useRagChat: () => ({
    messages: mockMessages,
    input: "",
    setInput: jest.fn(),
    loading: mockLoading,
    error: mockError,
    syncing: false,
    syncStatus: null,
    sendMessage: jest.fn(),
    syncMyNotes: jest.fn(),
    resetChat: jest.fn(),
  }),
}));

beforeEach(() => {
  mockPath = "/topics";
  mockStatus = "authenticated";
  mockRagEnabled = true;
  mockMessages = [];
  mockError = null;
  mockLoading = false;
  Element.prototype.scrollTo = jest.fn();
});

describe("RagChatWidget visibility", () => {
  it("renders nothing on the home page, even when enabled and signed in", () => {
    mockPath = "/";
    const { container } = render(<RagChatWidget />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the floating button on other pages", () => {
    render(<RagChatWidget />);
    expect(screen.getByRole("button")).toBeInTheDocument();
  });

  it("renders nothing when the flag is off", () => {
    mockRagEnabled = false;
    const { container } = render(<RagChatWidget />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when signed out", () => {
    mockStatus = "unauthenticated";
    const { container } = render(<RagChatWidget />);
    expect(container).toBeEmptyDOMElement();
  });
});

it("announces an error under the messages", () => {
  mockError = "Notes chat is switched off right now.";
  render(<RagChatWidget />);
  act(() => void window.dispatchEvent(new Event(OPEN_RAG_CHAT_EVENT)));
  expect(screen.getByRole("alert")).toHaveTextContent(mockError);
});

describe("RagChatWidget source links", () => {
  function openWithSources(sources: Array<{ title: string; url: string }>) {
    mockMessages = [{ role: "assistant", content: "Answer", sources }];
    const view = render(<RagChatWidget />);
    act(() => {
      window.dispatchEvent(new Event(OPEN_RAG_CHAT_EVENT));
    });
    return view;
  }

  it("links http, https and relative sources with rel noopener noreferrer", () => {
    openWithSources([
      { title: "Web", url: "https://example.com/doc" },
      { title: "Plain http", url: "http://example.com/x" },
      { title: "Topic", url: "/topics?topicId=1" },
    ]);
    for (const [name, href] of [["Web", "https://example.com/doc"], ["Plain http", "http://example.com/x"], ["Topic", "/topics?topicId=1"]]) {
      const a = screen.getByRole("link", { name });
      expect(a).toHaveAttribute("href", href);
      expect(a).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "vbscript:x",
    "data:text/html;base64,AAAA",
    "//evil.example/x",
  ])("renders %j as plain text without an href", (url) => {
    const { container } = openWithSources([{ title: "Bad source", url }]);
    expect(screen.getByText("Bad source")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Bad source" })).toBeNull();
    expect(container.querySelector("a[href]")).toBeNull();
    expect(screen.getByText("Bad source").tagName).toBe("SPAN");
  });
});

it("keeps the question box focusable while waiting for an answer", () => {
  mockLoading = true;
  render(<RagChatWidget />);
  act(() => {
    window.dispatchEvent(new Event(OPEN_RAG_CHAT_EVENT));
  });
  const box = screen.getByPlaceholderText("Ask a question...");
  expect(box).toHaveAttribute("readonly");
  expect(box).toBeEnabled();
});

it("marks the widget only while the panel is closed, and keeps it fixed", () => {
  const { container } = render(<RagChatWidget />);
  const widget = container.firstElementChild;
  expect(widget).toHaveAttribute("data-rag-chat-closed");
  expect(widget).toHaveClass("fixed", "bottom-6", "right-6");
  act(() => void window.dispatchEvent(new Event(OPEN_RAG_CHAT_EVENT)));
  expect(widget).not.toHaveAttribute("data-rag-chat-closed");
  expect(widget).toHaveClass("fixed", "bottom-6", "right-6");
  fireEvent.click(screen.getByTitle("Close"));
  expect(widget).toHaveAttribute("data-rag-chat-closed");
});

it("scrolls to a new error, and does not cut text in the box", () => {
  const { rerender } = render(<RagChatWidget />);
  act(() => void window.dispatchEvent(new Event(OPEN_RAG_CHAT_EVENT)));
  expect(screen.getByPlaceholderText("Ask a question...")).not.toHaveAttribute("maxlength");
  (Element.prototype.scrollTo as jest.Mock).mockClear();
  mockError = "Your message is too long";
  rerender(<RagChatWidget />);
  expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(1);
});

it("scrolls to the message again when the same text is sent again", () => {
  mockError = "Your message is too long";
  render(<RagChatWidget />);
  act(() => void window.dispatchEvent(new Event(OPEN_RAG_CHAT_EVENT)));
  (Element.prototype.scrollTo as jest.Mock).mockClear();
  fireEvent.submit(screen.getByPlaceholderText("Ask a question...").closest("form")!);
  expect(Element.prototype.scrollTo).toHaveBeenCalledTimes(1);
});
