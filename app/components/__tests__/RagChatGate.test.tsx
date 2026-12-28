import { render, screen } from "@testing-library/react";
import RagChatGate from "../RagChatGate";

let mockStatus = "authenticated";
let mockEnabled = true;

jest.mock("next-auth/react", () => ({ useSession: () => ({ status: mockStatus }) }));
jest.mock("../FeatureFlagsProvider", () => ({ useFeatureFlags: () => ({ ragChat: { enabled: mockEnabled } }) }));
const mockLoad = jest.fn();
jest.mock("next/dynamic", () => ({
  __esModule: true,
  default: () =>
    function Widget() {
      mockLoad();
      return <div data-testid="widget" />;
    },
}));

beforeEach(() => {
  mockStatus = "authenticated";
  mockEnabled = true;
  mockLoad.mockClear();
});

describe("RagChatGate", () => {
  it("renders the widget when signed in and the flag is on", () => {
    render(<RagChatGate />);
    expect(screen.getByTestId("widget")).toBeInTheDocument();
  });

  it.each([
    ["signed out", "unauthenticated", true],
    ["loading", "loading", true],
    ["flag off", "authenticated", false],
  ])("never loads the widget when %s", (_name, status, enabled) => {
    mockStatus = status;
    mockEnabled = enabled;
    const { container } = render(<RagChatGate />);
    expect(container).toBeEmptyDOMElement();
    expect(mockLoad).not.toHaveBeenCalled();
  });

  it("providers do not import the widget statically", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const src = require("fs").readFileSync(require("path").join(__dirname, "../../providers.tsx"), "utf8");
    expect(src).not.toContain("RagChatWidget");
  });
});
