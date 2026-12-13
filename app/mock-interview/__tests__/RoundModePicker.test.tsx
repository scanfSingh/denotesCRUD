import React, { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RoundModePicker from "../RoundModePicker";
import type { InterviewMode, InterviewRound } from "@/lib/interview/rounds";

function Harness() {
  const [round, setRound] = useState<InterviewRound>("technical");
  const [mode, setMode] = useState<InterviewMode>("practice");
  return <RoundModePicker round={round} mode={mode} onRoundChange={setRound} onModeChange={setMode} />;
}

describe("RoundModePicker", () => {
  it("renders the round group with Technical selected and descriptions", () => {
    render(<Harness />);
    const group = screen.getByRole("group", { name: "Which round?" });
    expect(group.tagName).toBe("FIELDSET");
    expect(screen.getAllByRole("radio")).toHaveLength(6);
    expect(screen.getByRole("radio", { name: /technical round/i })).toBeChecked();
    expect(screen.getByRole("radio", { name: /behavioral round/i })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: /system design round/i })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /HR round/i })).toBeInTheDocument();
    expect(screen.getByText(/STAR|past experience/i)).toBeInTheDocument();
  });

  it("renders the mode group with Practice selected", () => {
    render(<Harness />);
    expect(screen.getByRole("group", { name: "How do you want to practise?" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /practice mode/i })).toBeChecked();
    expect(screen.getByRole("radio", { name: /real interview/i })).not.toBeChecked();
    expect(screen.getByText(/feedback after every answer/i)).toBeInTheDocument();
  });

  it("changes the selection", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("radio", { name: /behavioral round/i }));
    expect(screen.getByRole("radio", { name: /behavioral round/i })).toBeChecked();
    expect(screen.getByRole("radio", { name: /technical round/i })).not.toBeChecked();
    await user.click(screen.getByRole("radio", { name: /real interview/i }));
    expect(screen.getByRole("radio", { name: /real interview/i })).toBeChecked();
  });
});
