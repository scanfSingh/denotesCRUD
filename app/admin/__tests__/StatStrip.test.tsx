import { render, screen } from "@testing-library/react";
import StatStrip from "../components/StatStrip";

describe("StatStrip", () => {
  it("shows five labelled values with separators and a verified percentage", () => {
    const { container } = render(
      <StatStrip stats={{ totalUsers: 128, verifiedUsers: 112, totalTopics: 1240, totalNotes: 860, totalTasks: 412 }} />
    );
    expect(container.querySelector("dl")).not.toBeNull();
    expect(container.querySelectorAll("dt")).toHaveLength(5);
    expect(screen.getByText("Total users").nextSibling).toHaveTextContent("128");
    expect(screen.getByText("Verified").nextSibling).toHaveTextContent("112 88%");
    expect(screen.getByText("Topics").nextSibling).toHaveTextContent("1,240");
    expect(screen.getByText("Notes").nextSibling).toHaveTextContent("860");
    expect(screen.getByText("Tasks").nextSibling).toHaveTextContent("412");
  });

  it("shows 0% with no users (no NaN)", () => {
    const { container } = render(
      <StatStrip stats={{ totalUsers: 0, verifiedUsers: 0, totalTopics: 0, totalNotes: 0, totalTasks: 0 }} />
    );
    expect(container.textContent).toContain("0%");
    expect(container.textContent).not.toContain("NaN");
  });
});
