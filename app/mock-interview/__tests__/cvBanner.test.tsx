import { render, screen, waitFor } from "@testing-library/react";
import CvBanner from "../CvBanner";
import { getJobReadyState } from "@/app/job-ready-actions";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));
jest.mock("@/app/job-ready-actions", () => ({ getJobReadyState: jest.fn() }));

const getState = getJobReadyState as jest.Mock;

const view = { enabled: true, aiConfigured: true, hasCv: false, dismissed: true, skippedCount: 0, generation: null };

beforeEach(() => {
  jest.clearAllMocks();
  flags = { interview: { enabled: true }, jobReady: { cvOnboarding: true }, topics: { enabled: true } };
  getState.mockResolvedValue(view);
});

describe("CvBanner", () => {
  it("shows when interview is on, no CV is stored and the prompt was dismissed", async () => {
    render(<CvBanner />);
    expect(await screen.findByText("Get job ready: add your CV")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Profile CV section/ })).toHaveAttribute("href", "/profile");
  });

  it.each([
    ["a CV is stored", { ...view, hasCv: true }],
    ["the prompt was not dismissed", { ...view, dismissed: false }],
    ["the feature is disabled server-side", { ...view, enabled: false }],
    ["AI is not configured", { ...view, aiConfigured: false }],
  ])("is hidden when %s", async (_n, v) => {
    getState.mockResolvedValue(v);
    const { container } = render(<CvBanner />);
    await waitFor(() => expect(getState).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("is hidden and does not fetch when the interview or job ready flag is off", () => {
    flags.interview.enabled = false;
    const first = render(<CvBanner />);
    expect(first.container).toBeEmptyDOMElement();
    first.unmount();
    flags = { interview: { enabled: true }, jobReady: { cvOnboarding: false }, topics: { enabled: true } };
    const second = render(<CvBanner />);
    expect(second.container).toBeEmptyDOMElement();
    expect(getState).not.toHaveBeenCalled();
  });

  it("is hidden when the state fetch fails", async () => {
    getState.mockRejectedValue(new Error("x"));
    const { container } = render(<CvBanner />);
    await waitFor(() => expect(getState).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
