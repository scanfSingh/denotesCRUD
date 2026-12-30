import { render, screen, within } from "@testing-library/react";
import GuestHome from "../GuestHome";

jest.mock("@/lib/interview/jobReadyVerdict", () => ({ JOB_READY_THRESHOLD: 9, JOB_READY_WINDOW: 3, MIN_ANSWERS_FOR_VERDICT: 7 }));
jest.mock("../../FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({
    topics: { enabled: true, sharing: true },
    notes: { tasks: true },
    social: { friends: true, sharedTopics: true },
    interview: { enabled: true, progressTracking: true, jobReadyVerdict: true },
    jobReady: { cvOnboarding: true, interviewFeedback: true },
  }),
}));

describe("GuestHome derives numbers from the verdict constants", () => {
  it("shows need 9.0 and a 1.8 gap, and the changed window in steps and FAQ", () => {
    render(<GuestHome />);
    const fig = screen.getByRole("img", { name: /job-ready verdict not reached yet/i });
    expect(within(fig).getByText("Average 7.2, need 9.0 (1.8 to go)")).toBeInTheDocument();
    expect(screen.getByText(/Average 9 or more across your last 3 interviews/)).toBeInTheDocument();
    expect(screen.getByText(/last 3 completed mock interviews is 9 or more/)).toBeInTheDocument();
    expect(screen.getByText(/new interviews need at least 7 answers\./)).toBeInTheDocument();
  });
});
