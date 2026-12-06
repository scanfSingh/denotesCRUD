import { render, screen } from "@testing-library/react";
import JobMatchCard from "../JobMatchCard";

const flags = { jobMatch: { enabled: true }, navigation: { jobMatch: true } };
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

beforeEach(() => {
  flags.jobMatch.enabled = true;
  flags.navigation.jobMatch = true;
});

describe("JobMatchCard", () => {
  it("links to /job-match when flags are on", () => {
    render(<JobMatchCard />);
    expect(screen.getByRole("link", { name: "Open Job Match" })).toHaveAttribute("href", "/job-match");
  });
  it("renders nothing when either flag is off", () => {
    flags.jobMatch.enabled = false;
    const { container, rerender } = render(<JobMatchCard />);
    expect(container).toBeEmptyDOMElement();
    flags.jobMatch.enabled = true;
    flags.navigation.jobMatch = false;
    rerender(<JobMatchCard />);
    expect(container).toBeEmptyDOMElement();
  });
});
