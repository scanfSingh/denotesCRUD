import { render, screen } from "@testing-library/react";
import RagChatWidget from "../RagChatWidget";

let mockPath = "/";
let mockStatus: "authenticated" | "unauthenticated" = "authenticated";
let mockRagEnabled = true;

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
    messages: [],
    input: "",
    setInput: jest.fn(),
    loading: false,
    error: null,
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
