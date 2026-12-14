import { render, screen } from "@testing-library/react";
import SignedInHome from "../SignedInHome";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));
type WidgetProps = { hideRevise?: boolean; verdictElsewhere?: boolean; sources?: unknown };
const mockWidget = jest.fn((_props: WidgetProps) => null as unknown);
jest.mock("../../InterviewProgressWidget", () => ({
  __esModule: true,
  default: (props: WidgetProps) => mockWidget(props),
}));

const mockHome = jest.fn();
jest.mock("../useHomeData", () => ({ useHomeData: (...a: unknown[]) => mockHome(...a) }));
jest.mock("../useCvUpload", () => ({
  useCvUpload: (initial: unknown) => ({ view: initial, phase: "idle", error: null, upload: jest.fn(), retry: jest.fn(), start: jest.fn() }),
}));
jest.mock("@/app/job-ready-actions", () => ({ dismissCvPrompt: jest.fn() }));
jest.mock("@/app/actions", () => ({ toggleTask: jest.fn() }));
jest.mock("@/app/daily-practice-actions", () => ({ getTodayPractice: jest.fn().mockResolvedValue(null), submitDailyPractice: jest.fn() }));

const src = (status: string, data: unknown) => ({ status, data, reload: jest.fn() });
const view = {
  enabled: true,
  aiConfigured: true,
  hasCv: false,
  dismissed: false,
  skippedCount: 0,
  generation: null,
  feedbackAppend: true,
};

function home(
  jobReady: { status: string; data: unknown },
  readiness: { status: string; data: unknown } = { status: "idle", data: {} },
  interview: { status: string; data: unknown } = { status: "idle", data: [] }
) {
  mockHome.mockReturnValue({
    topics: src("ready", []),
    subjects: src("ready", []),
    tasks: src("ready", []),
    setTasks: jest.fn(),
    shared: src("ready", []),
    interview: src(interview.status, interview.data),
    jobReady: { ...jobReady, reload: jest.fn() },
    setJobReady: jest.fn(),
    readiness: { ...readiness, reload: jest.fn() },
    dailyPractice: src("idle", null),
    setDailyPractice: jest.fn(),
    interviewProgress: src("idle", null),
    learningPlan: src("idle", null),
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
  mockWidget.mockClear();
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
    // The stat tiles link into the Shared source in Topics; the card must come before them.
    const tilesIndex = children.findIndex((c) => c.querySelector('a[href="/topics?mode=view&shared=1"]') !== null);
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

describe("SignedInHome with the readiness summary", () => {
  const doneView = { ...view, hasCv: true, generation: { status: "done", done: 5, total: 5, failed: 0 } };
  const readyData = {
    enabled: true,
    totalCvTopics: 5,
    coveredCount: 1,
    weakCount: 1,
    averageScore: 4,
    topics: [],
    nextToRevise: [{ topicId: "t1", title: "React", averageScore: 4, reason: "weak" }],
    hasInterviewData: true,
  };

  beforeEach(() => {
    flags = {
      jobReady: { cvOnboarding: true, readinessSummary: true },
      topics: { enabled: true },
      notes: { tasks: true },
      social: { sharedTopics: true },
      interview: { enabled: true, progressTracking: true, homeProgress: true },
    };
  });

  it("loads readiness only when its flag and the dependencies allow", () => {
    home({ status: "ready", data: doneView }, { status: "ready", data: readyData });
    render(<SignedInHome name="Sam" />);
    expect(mockHome.mock.calls[0][0].enabled.readiness).toBe(true);
    flags.jobReady.readinessSummary = false;
    render(<SignedInHome name="Sam" />);
    expect(mockHome.mock.calls[1][0].enabled.readiness).toBe(false);
    flags.jobReady.readinessSummary = true;
    flags.interview.progressTracking = false;
    render(<SignedInHome name="Sam" />);
    expect(mockHome.mock.calls[2][0].enabled.readiness).toBe(false);
  });

  it("shows the summary and tells the widget to hide its revise chips", () => {
    home({ status: "ready", data: doneView }, { status: "ready", data: readyData });
    render(<SignedInHome name="Sam" />);
    expect(screen.getByRole("heading", { name: "How job-ready am I?" })).toBeInTheDocument();
    expect(mockWidget).toHaveBeenLastCalledWith(expect.objectContaining({ hideRevise: true, verdictElsewhere: true }));
  });

  it("keeps the widget's revise chips while the summary loads, fails or is empty", () => {
    for (const readiness of [
      { status: "loading", data: readyData },
      { status: "error", data: readyData },
      { status: "ready", data: { ...readyData, totalCvTopics: 0 } },
    ]) {
      mockWidget.mockClear();
      home({ status: "ready", data: doneView }, readiness);
      const { unmount } = render(<SignedInHome name="Sam" />);
      expect(mockWidget).toHaveBeenLastCalledWith(expect.objectContaining({ hideRevise: false, verdictElsewhere: false }));
      unmount();
    }
  });

  it("flag off: Phase 1 done state, nothing hidden, readiness not requested", () => {
    flags.jobReady.readinessSummary = false;
    home({ status: "ready", data: doneView });
    render(<SignedInHome name="Sam" />);
    expect(screen.getByRole("heading", { name: "CV topics ready" })).toBeInTheDocument();
    expect(mockHome.mock.calls[0][0].enabled.readiness).toBe(false);
    expect(mockWidget).toHaveBeenLastCalledWith(expect.objectContaining({ hideRevise: false, verdictElsewhere: false }));
  });

  it("an error in the summary does not block the rest of home", () => {
    home({ status: "ready", data: doneView }, { status: "error", data: readyData });
    render(<SignedInHome name="Sam" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load your readiness summary.");
    expect(screen.getByRole("heading", { name: "Open tasks" })).toBeInTheDocument();
  });
});

describe("SignedInHome job ready verdict (exactly one on home)", () => {
  const doneView = { ...view, hasCv: true, generation: { status: "done", done: 5, total: 5, failed: 0 } };
  const readyData = {
    enabled: true,
    totalCvTopics: 5,
    coveredCount: 1,
    weakCount: 1,
    averageScore: 4,
    topics: [],
    nextToRevise: [],
    hasInterviewData: true,
  };
  const trend = [9, 9, 9, 9, 9].map((score, i) => ({
    sessionId: `s${i}`,
    role: "Dev",
    difficulty: "mid",
    score,
    completedAt: new Date(Date.UTC(2025, 0, 1 + i)).toISOString(),
  }));

  // Stand-in for the widget: renders a verdict marker unless told it is shown elsewhere.
  const widgetShowsVerdict = (p: WidgetProps) =>
    p.verdictElsewhere ? null : <div data-testid="job-ready-verdict" data-from="widget" />;

  beforeEach(() => {
    flags = {
      jobReady: { cvOnboarding: true, readinessSummary: true },
      topics: { enabled: true },
      notes: { tasks: true },
      social: { sharedTopics: true },
      interview: { enabled: true, progressTracking: true, homeProgress: true, jobReadyVerdict: true },
    };
    mockWidget.mockImplementation(widgetShowsVerdict);
  });

  it("CV done with summary: the verdict is in the readiness card, not the widget", () => {
    home({ status: "ready", data: doneView }, { status: "ready", data: readyData }, { status: "ready", data: trend });
    render(<SignedInHome name="Sam" />);
    const all = screen.getAllByTestId("job-ready-verdict");
    expect(all).toHaveLength(1);
    expect(all[0]).not.toHaveAttribute("data-from");
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(screen.getByText("Job ready")).toBeInTheDocument();
  });

  it("shows insufficient inside the card with no interviews (0 of 5)", () => {
    home({ status: "ready", data: doneView }, { status: "ready", data: readyData }, { status: "ready", data: [] });
    render(<SignedInHome name="Sam" />);
    expect(screen.getAllByTestId("job-ready-verdict")).toHaveLength(1);
    expect(screen.getByText(/\(0 of 5 done\)/)).toBeInTheDocument();
  });

  it("interview load error shows a Retry inside the card", () => {
    home({ status: "ready", data: doneView }, { status: "ready", data: readyData }, { status: "error", data: [] });
    render(<SignedInHome name="Sam" />);
    expect(screen.getByText("Couldn't load your job ready check.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("no CV: the card shows no verdict and the widget owns the single verdict", () => {
    home({ status: "ready", data: view }, { status: "idle", data: {} }, { status: "ready", data: trend });
    render(<SignedInHome name="Sam" />);
    const all = screen.getAllByTestId("job-ready-verdict");
    expect(all).toHaveLength(1);
    expect(all[0]).toHaveAttribute("data-from", "widget");
    expect(mockWidget).toHaveBeenLastCalledWith(expect.objectContaining({ hideRevise: false, verdictElsewhere: false }));
  });

  it("CV topics not done: the widget owns the verdict", () => {
    const running = { ...view, hasCv: true, generation: { status: "partial", done: 2, total: 5, failed: 3 } };
    home({ status: "ready", data: running }, { status: "idle", data: {} }, { status: "ready", data: trend });
    render(<SignedInHome name="Sam" />);
    expect(screen.getAllByTestId("job-ready-verdict")).toHaveLength(1);
  });

  it("widget off and no readiness card: no verdict on home", () => {
    flags.interview.homeProgress = false;
    home({ status: "ready", data: view }, { status: "idle", data: {} }, { status: "ready", data: trend });
    render(<SignedInHome name="Sam" />);
    expect(screen.queryAllByTestId("job-ready-verdict")).toHaveLength(0);
    expect(mockWidget).not.toHaveBeenCalled();
  });

  it("summary shown while the widget is off: exactly one, in the card", () => {
    flags.interview.homeProgress = false;
    home({ status: "ready", data: doneView }, { status: "ready", data: readyData }, { status: "ready", data: trend });
    render(<SignedInHome name="Sam" />);
    expect(screen.getAllByTestId("job-ready-verdict")).toHaveLength(1);
  });

  it("flag off: the card has no verdict and the widget keeps its sparkline path", () => {
    flags.interview.jobReadyVerdict = false;
    home({ status: "ready", data: doneView }, { status: "ready", data: readyData }, { status: "ready", data: trend });
    render(<SignedInHome name="Sam" />);
    expect(screen.queryByText("Job ready check")).toBeNull();
  });

  it("fetches interview data for the verdict only with progressTracking", () => {
    home({ status: "ready", data: view });
    render(<SignedInHome name="Sam" />);
    expect(mockHome.mock.calls[0][0].enabled.interview).toBe(true);
    flags.interview.progressTracking = false;
    render(<SignedInHome name="Sam" />);
    expect(mockHome.mock.calls[1][0].enabled.interview).toBe(false);
  });
});

describe("SignedInHome request flags for daily practice and the widget", () => {
  const enabledOf = () => mockHome.mock.calls[0][0].enabled;

  it("derives them from the flags", () => {
    flags = {
      ...flags,
      dailyPractice: { enabled: true },
      interview: { enabled: true, homeProgress: true, progressTracking: true, learningPlan: false },
    };
    home({ status: "ready", data: view });
    render(<SignedInHome name="Sam" />);
    expect(enabledOf()).toEqual(
      expect.objectContaining({ dailyPractice: true, interviewProgress: true, learningPlan: false })
    );
  });

  it("requests neither widget source when the widget is off", () => {
    flags = {
      ...flags,
      dailyPractice: { enabled: false },
      interview: { enabled: true, homeProgress: false, progressTracking: true, learningPlan: true },
    };
    home({ status: "ready", data: view });
    render(<SignedInHome name="Sam" />);
    expect(enabledOf()).toEqual(
      expect.objectContaining({ dailyPractice: false, interviewProgress: false, learningPlan: false })
    );
  });
});
