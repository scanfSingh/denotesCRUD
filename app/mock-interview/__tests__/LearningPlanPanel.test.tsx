import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("../../interview-learning-plan-actions", () => ({
  getMyLearningPlan: jest.fn(),
  generateMyLearningPlan: jest.fn(),
  setLearningPlanItemDone: jest.fn(),
}));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

import * as planActions from "../../interview-learning-plan-actions";
import LearningPlanPanel from "../LearningPlanPanel";

const a = planActions as unknown as Record<string, jest.Mock>;

const item = (over: Record<string, unknown>) => ({
  topic: "T",
  reason: "because",
  priority: "medium",
  topicKey: "t",
  steps: [],
  done: false,
  ...over,
});

const plan = {
  overallSummary: "Overall summary",
  basedOnSessionCount: 2,
  generatedAt: "2025-01-01T00:00:00Z",
  topics: [
    item({ topic: "Low one", topicKey: "low one", priority: "low" }),
    item({
      topic: "Docker",
      topicKey: "docker",
      priority: "high",
      steps: ["Read docs", "Build an image"],
      averageScore: 3.5,
      answerCount: 4,
      matchedTopic: { id: "t1", title: "Docker notes" },
    }),
    item({ topic: "Med one", topicKey: "med one", priority: "medium" }),
  ],
};

beforeEach(() => jest.resetAllMocks());

describe("LearningPlanPanel", () => {
  it("does not load until active", () => {
    render(<LearningPlanPanel active={false} />);
    expect(a.getMyLearningPlan).not.toHaveBeenCalled();
  });

  it("shows an empty state without a Generate button when no interviews", async () => {
    a.getMyLearningPlan.mockResolvedValue({ plan: null, completedSessionCount: 0, stale: false });
    render(<LearningPlanPanel />);
    expect(await screen.findByText(/Finish a mock interview first/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /generate/i })).toBeNull();
  });

  it("generates a plan after a click, showing loading text", async () => {
    a.getMyLearningPlan.mockResolvedValue({ plan: null, completedSessionCount: 2, stale: false });
    let resolve: (v: unknown) => void = () => {};
    a.generateMyLearningPlan.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<LearningPlanPanel />);
    await userEvent.click(await screen.findByRole("button", { name: "Generate plan" }));
    expect(screen.getByRole("button", { name: /Generating/ })).toBeDisabled();
    resolve({ success: true, plan, completedSessionCount: 2, stale: false });
    expect(await screen.findByText("Overall summary")).toBeInTheDocument();
  });

  it("renders items ordered by priority with steps, score and topic link", async () => {
    a.getMyLearningPlan.mockResolvedValue({ plan, completedSessionCount: 2, stale: false });
    render(<LearningPlanPanel />);
    await screen.findByText("Overall summary");
    const boxes = screen.getAllByRole("checkbox").map((c) => c.getAttribute("aria-label"));
    expect(boxes).toEqual(["Mark done: Docker", "Mark done: Med one", "Mark done: Low one"]);
    expect(screen.getByText("Read docs")).toBeInTheDocument();
    expect(screen.getByText(/3\.5\/10 avg · 4 answers/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Docker notes/ })).toHaveAttribute("href", "/topics?mode=view&topicId=t1");
    expect(screen.getByText("0 of 3 done")).toBeInTheDocument();
  });

  it("persists done toggles and updates the count", async () => {
    a.getMyLearningPlan.mockResolvedValue({ plan, completedSessionCount: 2, stale: false });
    a.setLearningPlanItemDone.mockResolvedValue({ success: true });
    render(<LearningPlanPanel />);
    await userEvent.click(await screen.findByRole("checkbox", { name: "Mark done: Docker" }));
    expect(a.setLearningPlanItemDone).toHaveBeenCalledWith("docker", true);
    expect(screen.getByText("1 of 3 done")).toBeInTheDocument();
  });

  it("reverts the toggle when saving fails", async () => {
    a.getMyLearningPlan.mockResolvedValue({ plan, completedSessionCount: 2, stale: false });
    a.setLearningPlanItemDone.mockResolvedValue({ success: false, error: "nope" });
    render(<LearningPlanPanel />);
    await userEvent.click(await screen.findByRole("checkbox", { name: "Mark done: Docker" }));
    await waitFor(() => expect(screen.getByText("0 of 3 done")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent("nope");
  });

  it("shows the stale notice with Regenerate only when stale", async () => {
    a.getMyLearningPlan.mockResolvedValue({ plan, completedSessionCount: 3, stale: true });
    const { unmount } = render(<LearningPlanPanel />);
    expect(await screen.findByText("New interviews since this plan")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Regenerate plan" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Refresh" })).toBeNull();
    unmount();

    a.getMyLearningPlan.mockResolvedValue({ plan, completedSessionCount: 2, stale: false });
    render(<LearningPlanPanel />);
    await screen.findByText("Overall summary");
    expect(screen.queryByText("New interviews since this plan")).toBeNull();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
  });

  it("renders legacy plans without steps", async () => {
    const legacy = { ...plan, topics: [item({ topic: "Old", topicKey: "old" })] };
    a.getMyLearningPlan.mockResolvedValue({ plan: legacy, completedSessionCount: 1, stale: false });
    render(<LearningPlanPanel />);
    expect(await screen.findByText("Old")).toBeInTheDocument();
    expect(screen.getByText("0 of 1 done")).toBeInTheDocument();
  });

  it("keeps the old plan and shows an error when regeneration fails", async () => {
    a.getMyLearningPlan.mockResolvedValue({ plan, completedSessionCount: 2, stale: false });
    a.generateMyLearningPlan.mockResolvedValue({ success: false, error: "LLM down" });
    render(<LearningPlanPanel />);
    await userEvent.click(await screen.findByRole("button", { name: "Refresh" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("LLM down");
    expect(screen.getByText("Overall summary")).toBeInTheDocument();
  });

  it("shows a general text when the reply is lost", async () => {
    a.getMyLearningPlan.mockResolvedValue({ plan, completedSessionCount: 2, stale: false });
    a.generateMyLearningPlan.mockRejectedValue(new Error("An unexpected response was received from the server."));
    render(<LearningPlanPanel />);
    await userEvent.click(await screen.findByRole("button", { name: "Refresh" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "We couldn't create your learning plan just now. Please try again in a few minutes."
    );
  });
});
