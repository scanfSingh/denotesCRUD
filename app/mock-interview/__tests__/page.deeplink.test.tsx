import React from "react";
import { render, screen } from "@testing-library/react";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("../../interview-actions", () => ({
  submitInterviewAnswer: jest.fn(),
  endInterviewEarly: jest.fn(),
  getMyInterviewSessions: jest.fn().mockResolvedValue([]),
  getMyInterviewDetail: jest.fn(),
  getLearningInsights: jest.fn().mockResolvedValue(null),
  generateMyLearningInsights: jest.fn(),
}));
jest.mock("../../interview-learning-plan-actions", () => ({
  getMyLearningPlan: jest.fn().mockResolvedValue({ plan: null, completedSessionCount: 0, stale: false }),
  generateMyLearningPlan: jest.fn(),
  setLearningPlanItemDone: jest.fn(),
}));
jest.mock("../../interview-progress-actions", () => ({
  getMyInterviewProgress: jest.fn().mockResolvedValue({ trend: [], topics: [], suggestions: [], hasAnswerData: false }),
  getMyRevisionTip: jest.fn(),
}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/AudioRecorder", () => ({ __esModule: true, default: () => <div /> }));

let flags: { interview: Record<string, boolean> };
jest.mock("../../components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

import MockInterviewPage from "../MockInterviewApp";

beforeEach(() => {
  Element.prototype.scrollTo = jest.fn();
  global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => null }) as unknown as typeof fetch;
  flags = { interview: { enabled: true, progressTracking: true, learningPlan: true } };
});
afterEach(() => window.history.pushState({}, "", "/"));

const open = (qs: string) => {
  window.history.pushState({}, "", `/mock-interview${qs}`);
  render(<MockInterviewPage />);
};

describe("?tab= deep link", () => {
  it("opens the Progress tab", () => {
    open("?tab=progress");
    expect(screen.getByRole("tab", { name: "Progress" })).toHaveAttribute("aria-selected", "true");
  });

  it("opens the Learning Plan tab", () => {
    open("?tab=learningPlan");
    expect(screen.getByRole("tab", { name: "Learning Plan" })).toHaveAttribute("aria-selected", "true");
  });

  it("falls back to Interview for an unknown tab", () => {
    open("?tab=bogus");
    expect(screen.getByRole("tab", { name: "Interview" })).toHaveAttribute("aria-selected", "true");
  });

  it("falls back to Interview when the tab's flag is off", () => {
    flags = { interview: { enabled: true, progressTracking: false, learningPlan: false } };
    open("?tab=progress");
    expect(screen.getByRole("tab", { name: "Interview" })).toHaveAttribute("aria-selected", "true");
  });

  it("defaults to Interview with no query", () => {
    open("");
    expect(screen.getByRole("tab", { name: "Interview" })).toHaveAttribute("aria-selected", "true");
  });
});
