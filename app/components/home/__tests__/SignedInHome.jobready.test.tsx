import { render, screen } from "@testing-library/react";
import SignedInHome from "../SignedInHome";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));
jest.mock("../../InterviewProgressWidget", () => ({ __esModule: true, default: () => null }));

const mockHome = jest.fn();
jest.mock("../useHomeData", () => ({ useHomeData: (...a: unknown[]) => mockHome(...a) }));
jest.mock("../useCvUpload", () => ({
  useCvUpload: (initial: unknown) => ({ view: initial, phase: "idle", error: null, upload: jest.fn(), retry: jest.fn(), start: jest.fn() }),
}));
jest.mock("@/app/job-ready-actions", () => ({ dismissCvPrompt: jest.fn() }));
jest.mock("@/app/actions", () => ({ toggleTask: jest.fn() }));

const src = (status: string, data: unknown) => ({ status, data, reload: jest.fn() });
const view = {
  enabled: true,
  aiConfigured: true,
  hasCv: false,
  dismissed: false,
  skippedCount: 0,
  generation: null,
};

function home(jobReady: { status: string; data: unknown }) {
  mockHome.mockReturnValue({
    topics: src("ready", []),
    subjects: src("ready", []),
    tasks: src("ready", []),
    setTasks: jest.fn(),
    shared: src("ready", []),
    interview: src("idle", []),
    jobReady: { ...jobReady, reload: jest.fn() },
    setJobReady: jest.fn(),
    reloadTopics: jest.fn(),
  });
}

beforeEach(() => {
  flags = {
    jobReady: { cvOnboarding: true },
    topics: { enabled: true },
    notes: { tasks: true },
    social: { sharedTopics: true },
    interview: { enabled: false },
  };
  mockHome.mockReset();
});

describe("SignedInHome with the job ready card", () => {
  it("renders the card above the stat tiles", () => {
    home({ status: "ready", data: view });
    render(<SignedInHome name="Sam" />);
    const card = screen.getByRole("heading", { name: "Get job ready: upload your CV" });
    const tasks = screen.getByRole("heading", { name: "Open tasks" });
    expect(card.compareDocumentPosition(tasks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const children = Array.from(screen.getByRole("main").children);
    const cardIndex = children.findIndex((c) => c.textContent?.includes("Get job ready"));
    // The stat tiles link to /shared-topics; the card must come before them.
    const tilesIndex = children.findIndex((c) => c.querySelector('a[href="/shared-topics"]') !== null);
    expect(tilesIndex).toBeGreaterThan(cardIndex);
  });

  it("asks useHomeData to load the card only when flags allow", () => {
    home({ status: "ready", data: view });
    render(<SignedInHome name="Sam" />);
    expect(mockHome.mock.calls[0][0].enabled.jobReady).toBe(true);
    flags.jobReady.cvOnboarding = false;
    render(<SignedInHome name="Sam" />);
    expect(mockHome.mock.calls[1][0].enabled.jobReady).toBe(false);
  });

  it("does not render the card when the flag or topics flag is off", () => {
    flags.topics.enabled = false;
    home({ status: "idle", data: view });
    render(<SignedInHome name="Sam" />);
    expect(screen.queryByText(/Get job ready/)).toBeNull();
  });

  it("keeps the rest of the dashboard while the card is loading", () => {
    home({ status: "loading", data: view });
    render(<SignedInHome name="Sam" />);
    expect(screen.getByTestId("job-ready-skeleton")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Open tasks" })).toBeInTheDocument();
  });

  it("keeps the rest of the dashboard when the card state fails to load", () => {
    home({ status: "error", data: view });
    render(<SignedInHome name="Sam" />);
    expect(screen.queryByText(/Get job ready/)).toBeNull();
    expect(screen.getByRole("heading", { name: "Open tasks" })).toBeInTheDocument();
  });
});
