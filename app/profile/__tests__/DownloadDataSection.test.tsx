import { render, screen, waitFor } from "@testing-library/react";

const mockPlan = jest.fn();
const mockCard = jest.fn();
jest.mock("@/app/components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({ interview: { learningPlan: true } }),
}));
jest.mock("@/app/interview-learning-plan-actions", () => ({ getMyLearningPlan: () => mockPlan() }));
jest.mock("@/app/report-card-actions", () => ({ getMyReportCardState: () => mockCard() }));

import DownloadDataSection from "../DownloadDataSection";

beforeEach(() => {
  jest.clearAllMocks();
  mockPlan.mockResolvedValue({ plan: {} });
  mockCard.mockResolvedValue({ shared: true });
});

it("offers both ZIPs and links the reports that exist", async () => {
  render(<DownloadDataSection />);
  expect(screen.getByRole("button", { name: "Download all notes (.zip)" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Download all my data (.zip)" })).toBeInTheDocument();
  expect(await screen.findByRole("link", { name: "Learning plan (PDF)" })).toHaveAttribute("href", "/reports/learning-plan");
  expect(screen.getByRole("link", { name: "Report card (PDF)" })).toHaveAttribute("href", "/reports/report-card");
  expect(screen.queryByRole("link", { name: /notes.*pdf/i })).toBeNull();
});

it("links no report that does not exist", async () => {
  mockPlan.mockResolvedValue({ plan: null });
  mockCard.mockResolvedValue({ shared: false });
  render(<DownloadDataSection />);
  await waitFor(() => expect(mockCard).toHaveBeenCalled());
  expect(screen.queryByRole("link")).toBeNull();
});

it("says what the download leaves out", () => {
  render(<DownloadDataSection />);
  expect(screen.getByText(/It doesn't include friends, shares, invites, settings or sign-in dates\./)).toBeInTheDocument();
});
