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
});
