import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import DailyPracticeCard from "../DailyPracticeCard";
import { getTodayPractice, submitDailyPractice } from "@/app/daily-practice-actions";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));
jest.mock("@/app/daily-practice-actions", () => ({ getTodayPractice: jest.fn(), submitDailyPractice: jest.fn() }));

const get = getTodayPractice as jest.Mock;
const submit = submitDailyPractice as jest.Mock;
const view = { day: "2026-12-05", question: "Explain Redis", topic: "Redis", status: "assigned", current: 2, best: 5 };

beforeEach(() => {
  jest.clearAllMocks();
  flags = { dailyPractice: { enabled: true, reminders: true } };
  get.mockResolvedValue(view);
});

describe("DailyPracticeCard", () => {
  it("renders nothing and makes no call when the flag is off", () => {
    flags = { dailyPractice: { enabled: false, reminders: true } };
    const { container } = render(<DailyPracticeCard />);
    expect(container).toBeEmptyDOMElement();
    expect(get).not.toHaveBeenCalled();
  });
  it("shows the question, a labelled answer box and streaks", async () => {
    render(<DailyPracticeCard />);
    expect(await screen.findByText("Explain Redis")).toBeInTheDocument();
    expect(screen.getByLabelText("Your answer")).toBeInTheDocument();
    expect(screen.getByText(/Current streak 2 days, best 5/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit answer" })).toBeDisabled();
  });
  it("submits and switches to the completed state", async () => {
    submit.mockResolvedValue({ success: true, view: { ...view, status: "completed", score: 8, feedback: "Nice.", current: 3, best: 5 } });
    render(<DailyPracticeCard />);
    fireEvent.change(await screen.findByLabelText("Your answer"), { target: { value: "x".repeat(30) } });
    fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(await screen.findByText("Score 8 out of 10")).toBeInTheDocument();
    expect(screen.getByText("Nice.")).toBeInTheDocument();
    expect(screen.getByText(/Come back tomorrow/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Your answer")).toBeNull();
  });
  it("shows the limit message and keeps the form", async () => {
    submit.mockResolvedValue({ success: false, error: "You've reached today's limit.", code: "AI_LIMIT_REACHED" });
    render(<DailyPracticeCard />);
    fireEvent.change(await screen.findByLabelText("Your answer"), { target: { value: "x".repeat(30) } });
    fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("reached today's limit");
    await waitFor(() => expect(screen.getByLabelText("Your answer")).toBeInTheDocument());
  });
  it("renders nothing when there is no view", async () => {
    get.mockResolvedValue(null);
    const { container } = render(<DailyPracticeCard />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
  it("uses no gradient classes and a 44px submit target", async () => {
    const { container } = render(<DailyPracticeCard />);
    await screen.findByText("Explain Redis");
    expect(container.innerHTML).not.toContain("bg-gradient");
    expect(screen.getByRole("button", { name: "Submit answer" }).className).toContain("min-h-[44px]");
  });
});
