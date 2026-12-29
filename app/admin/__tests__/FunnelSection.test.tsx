import { render, screen } from "@testing-library/react";
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));

import FunnelSection from "../components/FunnelSection";
import { buildFunnel, DISABLED_FUNNEL } from "@/lib/analytics/funnel";

const NOW = new Date("2026-12-06T12:00:00Z");
const d = (n: number) => new Date(NOW.getTime() - n * 86400000);

describe("FunnelSection", () => {
  it("renders both windows with captions and conversion", () => {
    const funnel = buildFunnel(
      { signup: [d(1), d(2)], cv_uploaded: [d(1)], interview_started: [], interview_completed: [] },
      NOW
    );
    render(<FunnelSection funnel={funnel} />);
    expect(screen.getByRole("heading", { name: "Growth funnel" })).toBeInTheDocument();
    expect(screen.getByText("Last 7 days")).toBeInTheDocument();
    expect(screen.getByText("Last 30 days")).toBeInTheDocument();
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.getAllByText("50%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("CV uploaded")).toHaveLength(2);
  });
  it("AC-4.4 shows zeros and n/a for zero denominators", () => {
    render(<FunnelSection funnel={buildFunnel({ signup: [], cv_uploaded: [], interview_started: [], interview_completed: [] }, NOW)} />);
    expect(screen.getAllByText("n/a").length).toBeGreaterThan(0);
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.getAllByRole("cell", { name: "0" })).toHaveLength(8);
    expect(screen.queryByText(/Couldn't load/)).toBeNull();
  });
  it("AC-4.3 a failed read shows the message under the heading, with no table, count or percentage", () => {
    const { container } = render(<FunnelSection funnel={{ enabled: true, windows: [], failed: true }} />);
    expect(screen.getByRole("heading", { name: "Growth funnel" })).toBeInTheDocument();
    expect(screen.getByText("Couldn't load the growth funnel. Reload the page to try again.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(container.textContent).not.toMatch(/\d|%|n\/a/);
  });
  it("says Analytics is off when disabled", () => {
    render(<FunnelSection funnel={DISABLED_FUNNEL} />);
    expect(screen.getByText("Analytics is off")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
