import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import InterviewProgressWidget from "../InterviewProgressWidget";
import { getMyInterviewProgress } from "../../interview-progress-actions";
import { getMyLearningPlan } from "../../interview-learning-plan-actions";

jest.mock("../../interview-progress-actions", () => ({ getMyInterviewProgress: jest.fn() }));
jest.mock("../../interview-learning-plan-actions", () => ({ getMyLearningPlan: jest.fn() }));

let flags: { interview: Record<string, boolean> };
jest.mock("../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

const mockProgress = getMyInterviewProgress as jest.Mock;
const mockPlan = getMyLearningPlan as jest.Mock;

const pt = (score: number, i: number) => ({
  sessionId: `s${i}`, role: "dev", difficulty: "mid", score, completedAt: "2025-01-01",
});
const topic = (t: string, averageScore: number, answerCount = 2) => ({
  topic: t, averageScore, answerCount, weakCount: 1,
});
const progressFixture = {
  trend: [pt(5, 1), pt(7, 2), pt(8, 3)],
  topics: [topic("React", 6), topic("SQL", 3.5, 1), topic("Node", 4), topic("CSS", 5), topic("Go", 9)],
  suggestions: [
    { topic: "SQL", averageScore: 3.5, weakCount: 1, matchedTopic: { id: "t1", title: "My SQL notes" } },
    { topic: "Node", averageScore: 4, weakCount: 1 },
    { topic: "CSS", averageScore: 5, weakCount: 1 },
    { topic: "React", averageScore: 6, weakCount: 1 },
  ],
  hasAnswerData: true,
};
const planFixture = {
  plan: {
    overallSummary: "",
    topics: [{ done: true }, { done: true }, { done: false }, { done: false }, { done: false }],
    basedOnSessionCount: 3,
    generatedAt: "2025-01-01",
  },
  completedSessionCount: 3,
  stale: false,
};
const emptyProgress = { trend: [], topics: [], suggestions: [], hasAnswerData: false };
const emptyPlan = { plan: null, completedSessionCount: 0, stale: false };

beforeEach(() => {
  flags = { interview: { enabled: true, homeProgress: true, progressTracking: true, learningPlan: true } };
  mockProgress.mockReset().mockResolvedValue(progressFixture);
  mockPlan.mockReset().mockResolvedValue(planFixture);
});

describe("InterviewProgressWidget", () => {
  it("shows an aria-busy skeleton while loading, not the empty state", () => {
    mockProgress.mockReturnValue(new Promise(() => {}));
    mockPlan.mockReturnValue(new Promise(() => {}));
    const { container } = render(<InterviewProgressWidget />);
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByTestId("progress-skeleton")).toBeInTheDocument();
    expect(screen.queryByText(/no interviews completed/i)).toBeNull();
  });

  it("shows the empty state with a CTA", async () => {
    mockProgress.mockResolvedValue(emptyProgress);
    mockPlan.mockResolvedValue(emptyPlan);
    render(<InterviewProgressWidget />);
    expect(await screen.findByText(/no interviews completed/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a mock interview" })).toHaveAttribute("href", "/mock-interview");
  });

  it("shows the latest score and a labelled sparkline with 2+ scored sessions", async () => {
    render(<InterviewProgressWidget />);
    expect(await screen.findByText("Latest")).toBeInTheDocument();
    expect(screen.getByText("8.0")).toBeInTheDocument();
    expect(screen.queryByText("Sessions")).toBeNull();
    expect(screen.queryByText("Weakest topics")).toBeNull();
    expect(screen.getByRole("img", { name: /score trend/i })).toHaveAccessibleName("Score trend: 5, 7, 8");
  });

  it("has a heading with a Details link to the Progress tab", async () => {
    render(<InterviewProgressWidget />);
    await screen.findByText("Latest");
    expect(screen.getByRole("heading", { level: 2, name: "Interview progress" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Interview progress" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Details" })).toHaveAttribute("href", "/mock-interview?tab=progress");
  });

  it("omits the sparkline with a single scored session", async () => {
    mockProgress.mockResolvedValue({ ...progressFixture, trend: [pt(5, 1)] });
    render(<InterviewProgressWidget />);
    expect(await screen.findByText("5.0")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /score trend/i })).toBeNull();
  });

  it("shows up to 3 Revise-next chips, linking to the matched topic when there is one", async () => {
    render(<InterviewProgressWidget />);
    const heading = await screen.findByRole("heading", { name: "Revise next" });
    const items = Array.from(heading.parentElement!.querySelectorAll("li"));
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("SQL · 3.5");
    expect(items[1]).toHaveTextContent("Node · 4.0");
    expect(items[2]).toHaveTextContent("CSS · 5.0");
    const link = screen.getByRole("link", { name: /sql · 3\.5/i });
    expect(link).toHaveAttribute("href", "/topics?mode=view&topicId=t1");
    expect(link).toHaveTextContent("open topic: My SQL notes");
    expect(items[0].querySelector("a")).toBe(link);
    expect(items[1].querySelector("a")).toBeNull();
  });

  it("shows plan completion with a progressbar", async () => {
    render(<InterviewProgressWidget />);
    expect(await screen.findByText("2 of 5 done")).toBeInTheDocument();
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "2");
    expect(bar).toHaveAttribute("aria-valuemax", "5");
    expect(bar).toHaveAccessibleName("Learning plan progress");
  });

  it("prompts to create a plan when there is none", async () => {
    mockPlan.mockResolvedValue(emptyPlan);
    render(<InterviewProgressWidget />);
    const link = await screen.findByRole("link", { name: "Create your plan" });
    expect(link).toHaveAttribute("href", "/mock-interview?tab=learningPlan");
  });

  it("skips the progress action and hides topic sections when progressTracking is off", async () => {
    flags.interview.progressTracking = false;
    render(<InterviewProgressWidget />);
    expect(await screen.findByText("2 of 5 done")).toBeInTheDocument();
    expect(mockProgress).not.toHaveBeenCalled();
    expect(screen.queryByText("Revise next")).toBeNull();
    expect(screen.queryByText("Latest")).toBeNull();
    expect(screen.queryByRole("img", { name: /score trend/i })).toBeNull();
    expect(screen.queryByRole("link", { name: "Details" })).toBeNull();
  });

  it("skips the plan action and hides the plan section when learningPlan is off", async () => {
    flags.interview.learningPlan = false;
    render(<InterviewProgressWidget />);
    await screen.findByText("Latest");
    expect(mockPlan).not.toHaveBeenCalled();
    expect(screen.queryByText("Learning plan")).toBeNull();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("treats missing flag keys as off", async () => {
    flags = { interview: { enabled: true, homeProgress: true } };
    render(<InterviewProgressWidget />);
    await screen.findByRole("heading", { name: "Interview progress" });
    expect(mockProgress).not.toHaveBeenCalled();
    expect(mockPlan).not.toHaveBeenCalled();
  });

  it("shows an alert with Retry when both sources reject, and retries", async () => {
    mockProgress.mockRejectedValueOnce(new Error("x"));
    mockPlan.mockRejectedValueOnce(new Error("y"));
    render(<InterviewProgressWidget />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/couldn't load/i);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("2 of 5 done")).toBeInTheDocument();
    expect(mockProgress).toHaveBeenCalledTimes(2);
    expect(mockPlan).toHaveBeenCalledTimes(2);
  });

  it("renders the successful section when only the plan rejects", async () => {
    mockPlan.mockRejectedValue(new Error("y"));
    render(<InterviewProgressWidget />);
    expect(await screen.findByText("Latest")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/learning plan/i);
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("renders the plan when only progress rejects", async () => {
    mockProgress.mockRejectedValue(new Error("x"));
    render(<InterviewProgressWidget />);
    expect(await screen.findByText("2 of 5 done")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/score progress/i);
  });

  it("links to the Progress and Learning Plan tabs", async () => {
    render(<InterviewProgressWidget />);
    expect(await screen.findByRole("link", { name: "View progress" })).toHaveAttribute("href", "/mock-interview?tab=progress");
    expect(screen.getByRole("link", { name: "Open learning plan" })).toHaveAttribute("href", "/mock-interview?tab=learningPlan");
  });

  it("hides each link when its flag is off", async () => {
    flags.interview.progressTracking = false;
    const { unmount } = render(<InterviewProgressWidget />);
    await screen.findByText("2 of 5 done");
    expect(screen.queryByRole("link", { name: "View progress" })).toBeNull();
    expect(screen.getByRole("link", { name: "Open learning plan" })).toBeInTheDocument();
    unmount();
    flags.interview.progressTracking = true;
    flags.interview.learningPlan = false;
    render(<InterviewProgressWidget />);
    await waitFor(() => expect(screen.getByRole("link", { name: "View progress" })).toBeInTheDocument());
    expect(screen.queryByRole("link", { name: "Open learning plan" })).toBeNull();
  });
});

describe("hideRevise", () => {
  it("hides only the Revise next chips; trend and plan remain", async () => {
    const { unmount } = render(<InterviewProgressWidget />);
    await screen.findByText("Revise next");
    unmount();

    render(<InterviewProgressWidget hideRevise />);
    await screen.findByText("Learning plan");
    expect(screen.queryByText("Revise next")).toBeNull();
    expect(screen.getByText("Latest")).toBeInTheDocument();
    expect(screen.getByText("2 of 5 done")).toBeInTheDocument();
  });
});

describe("InterviewProgressWidget job ready verdict", () => {
  const five = [9, 9, 9, 9, 9].map(pt);

  beforeEach(() => {
    flags.interview.jobReadyVerdict = true;
    mockProgress.mockResolvedValue({ ...progressFixture, trend: five });
  });

  it("drops the sparkline and renders the verdict when nothing else shows it", async () => {
    render(<InterviewProgressWidget />);
    expect(await screen.findByText("Job ready")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /score trend/i })).toBeNull();
    expect(screen.getAllByRole("img")).toHaveLength(1);
    expect(screen.getByText("Latest")).toBeInTheDocument();
    expect(screen.getAllByTestId("job-ready-verdict")).toHaveLength(1);
  });

  it("shows the insufficient state for fewer than 5 interviews", async () => {
    mockProgress.mockResolvedValue({ ...progressFixture, trend: [pt(5, 1), pt(7, 2), pt(8, 3)] });
    render(<InterviewProgressWidget />);
    expect(await screen.findByText(/\(3 of 5 done\)/)).toBeInTheDocument();
  });

  it("renders no verdict when verdictElsewhere, and still no sparkline", async () => {
    render(<InterviewProgressWidget verdictElsewhere />);
    await screen.findByText("Latest");
    expect(screen.queryByTestId("job-ready-verdict")).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("keeps the empty state unchanged with no interviews", async () => {
    mockProgress.mockResolvedValue(emptyProgress);
    mockPlan.mockResolvedValue(emptyPlan);
    render(<InterviewProgressWidget />);
    expect(await screen.findByText(/no interviews completed/i)).toBeInTheDocument();
    expect(screen.queryByTestId("job-ready-verdict")).toBeNull();
  });

  it("flag off: sparkline stays and there is no verdict", async () => {
    flags.interview.jobReadyVerdict = false;
    render(<InterviewProgressWidget />);
    await screen.findByText("Latest");
    expect(screen.getByRole("img", { name: /score trend/i })).toBeInTheDocument();
    expect(screen.queryByTestId("job-ready-verdict")).toBeNull();
  });

  it("no verdict without progressTracking", async () => {
    flags.interview.progressTracking = false;
    render(<InterviewProgressWidget />);
    await screen.findByText("2 of 5 done");
    expect(screen.queryByTestId("job-ready-verdict")).toBeNull();
  });
});

describe("InterviewProgressWidget fed by the dashboard", () => {
  type St = "idle" | "loading" | "ready" | "error";
  const mk = (status: St, data: unknown) => ({ status, data, reload: jest.fn() });
  const sources = (p: ReturnType<typeof mk>, l: ReturnType<typeof mk>) =>
    ({ progress: p, plan: l }) as unknown as NonNullable<React.ComponentProps<typeof InterviewProgressWidget>>["sources"];

  it("renders score, revise chips and plan progress without calling the actions", () => {
    render(<InterviewProgressWidget sources={sources(mk("ready", progressFixture), mk("ready", planFixture))} />);
    expect(screen.getByText("8.0")).toBeInTheDocument();
    expect(screen.getByText(/SQL · 3.5/)).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Learning plan progress" })).toHaveAttribute("aria-valuenow", "2");
    expect(mockProgress).not.toHaveBeenCalled();
    expect(mockPlan).not.toHaveBeenCalled();
  });

  it("shows the skeleton while a requested source loads", () => {
    render(<InterviewProgressWidget sources={sources(mk("ready", progressFixture), mk("loading", null))} />);
    expect(screen.getByTestId("progress-skeleton")).toBeInTheDocument();
  });

  it("ignores idle sources: only the requested one decides the status", () => {
    render(<InterviewProgressWidget sources={sources(mk("ready", progressFixture), mk("idle", null))} />);
    expect(screen.queryByTestId("progress-skeleton")).toBeNull();
    expect(screen.getByText("8.0")).toBeInTheDocument();
  });

  it("shows a partial error when one source fails", () => {
    render(<InterviewProgressWidget sources={sources(mk("ready", progressFixture), mk("error", null))} />);
    expect(screen.getByText("Couldn't load your learning plan.")).toBeInTheDocument();
    expect(screen.getByText("8.0")).toBeInTheDocument();
  });

  it("shows the error with Retry that reloads only the errored sources", () => {
    const p = mk("error", null);
    const l = mk("error", null);
    render(<InterviewProgressWidget sources={sources(p, l)} />);
    expect(screen.getByText(/Couldn't load your interview progress/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(p.reload).toHaveBeenCalledTimes(1);
    expect(l.reload).toHaveBeenCalledTimes(1);
    expect(mockProgress).not.toHaveBeenCalled();
  });
});

