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

let flags: { interview: { enabled: boolean; progressTracking?: boolean } } = { interview: { enabled: true } };
jest.mock("../../components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

import MockInterviewPage from "../MockInterviewApp";

beforeEach(() => {
  Element.prototype.scrollTo = jest.fn();
  global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => null }) as unknown as typeof fetch;
});

describe("Progress tab", () => {
  it("is shown when the flag is on", () => {
    flags = { interview: { enabled: true, progressTracking: true } };
    render(<MockInterviewPage />);
    expect(screen.getByRole("tab", { name: "Progress" })).toBeInTheDocument();
  });

  it("is hidden when the flag is off or missing", () => {
    flags = { interview: { enabled: true, progressTracking: false } };
    const { unmount } = render(<MockInterviewPage />);
    expect(screen.queryByRole("tab", { name: "Progress" })).toBeNull();
    unmount();
    flags = { interview: { enabled: true } };
    render(<MockInterviewPage />);
    expect(screen.queryByRole("tab", { name: "Progress" })).toBeNull();
  });
});
