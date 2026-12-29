import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AnswerFeedbackPanel from "../AnswerFeedbackPanel";

const fb = { score: 7, right: ["Clear idea"], missing: ["Edge cases"], strong: ["Mention indexes"] };

describe("AnswerFeedbackPanel", () => {
  it("renders the polite region with score, lists, note and buttons", async () => {
    const onRetry = jest.fn();
    const onNext = jest.fn();
    const user = userEvent.setup();
    render(<AnswerFeedbackPanel feedback={fb} onRetry={onRetry} onNext={onNext} />);
    const region = screen.getByRole("region", { name: "Feedback on this answer" });
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(screen.getByText("7 / 10")).toBeInTheDocument();
    expect(screen.getByText("What you got right")).toBeInTheDocument();
    expect(screen.getByText("What was missing")).toBeInTheDocument();
    expect(screen.getByText("A strong answer would cover")).toBeInTheDocument();
    expect(screen.getByText("Edge cases")).toBeInTheDocument();
    expect(screen.getByText("Your best attempt is the one that counts.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry this question" }));
    await user.click(screen.getByRole("button", { name: "Next question" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("shows the unavailable message with only Next when feedback is null", () => {
    render(<AnswerFeedbackPanel feedback={null} onRetry={jest.fn()} onNext={jest.fn()} />);
    expect(screen.getByText("Feedback unavailable for this answer")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry this question" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next question" })).toBeInTheDocument();
  });

  it("focuses the heading (tabIndex -1) when mounted", () => {
    render(<AnswerFeedbackPanel feedback={fb} onRetry={jest.fn()} onNext={jest.fn()} />);
    const heading = screen.getByRole("heading", { name: "Feedback on this answer" });
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(heading).toHaveFocus();
  });

  it("shows the best score only when showBest and a score are given", () => {
    const { rerender } = render(
      <AnswerFeedbackPanel feedback={fb} bestScore={7} showBest={false} onRetry={jest.fn()} onNext={jest.fn()} />
    );
    expect(screen.queryByText(/Best score so far/)).not.toBeInTheDocument();
    rerender(<AnswerFeedbackPanel feedback={fb} bestScore={8} showBest onRetry={jest.fn()} onNext={jest.fn()} />);
    expect(screen.getByText("Best score so far: 8 / 10")).toBeInTheDocument();
  });

  it("renders an optional error as an alert", () => {
    render(<AnswerFeedbackPanel feedback={fb} error="Time is up" onRetry={jest.fn()} onNext={jest.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Time is up");
  });

  it("keeps its buttons focusable but inactive while busy, and can hide them", async () => {
    const onNext = jest.fn();
    const { rerender } = render(<AnswerFeedbackPanel feedback={fb} busy onRetry={onNext} onNext={onNext} />);
    for (const name of ["Retry this question", "Next question"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveAttribute("aria-disabled", "true");
      await userEvent.click(button);
    }
    expect(onNext).not.toHaveBeenCalled();
    rerender(<AnswerFeedbackPanel feedback={fb} hideActions onRetry={onNext} onNext={onNext} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Edge cases")).toBeInTheDocument();
  });
});
