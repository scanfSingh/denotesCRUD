import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import DailyPracticeCard from "../DailyPracticeCard";
import { getTodayPractice, submitDailyPractice } from "@/app/daily-practice-actions";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));
jest.mock("@/app/daily-practice-actions", () => ({ getTodayPractice: jest.fn(), submitDailyPractice: jest.fn() }));

let recorderProps: { disabled?: boolean } = {};
jest.mock("../../AudioRecorder", () => ({
  __esModule: true,
  default: (props: { onTranscriptionComplete: (t: string) => void; onError?: (m: string) => void; disabled?: boolean }) => {
    recorderProps = props;
    return (
      <div data-testid="recorder">
        <button onClick={() => props.onTranscriptionComplete("hello")}>say hello</button>
        <button onClick={() => props.onTranscriptionComplete("y".repeat(50))}>say long</button>
        <button onClick={() => props.onError?.("Mic denied")}>fail mic</button>
      </div>
    );
  },
}));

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

  describe("voice", () => {
    const voiceFlags = () => ({ dailyPractice: { enabled: true, reminders: true, voice: true }, audioNotes: { enabled: true } });
    const box = () => screen.getByLabelText("Your answer") as HTMLTextAreaElement;
    const speak = async () => {
      render(<DailyPracticeCard />);
      await screen.findByText("Explain Redis");
      fireEvent.click(screen.getByRole("button", { name: "Speak" }));
    };
    beforeEach(() => {
      flags = voiceFlags();
    });

    it("shows the toggle with Type pressed and no recorder", async () => {
      render(<DailyPracticeCard />);
      await screen.findByText("Explain Redis");
      const group = screen.getByRole("group", { name: "Answer mode" });
      expect(group).toBeInTheDocument();
      const type = screen.getByRole("button", { name: "Type" });
      const sp = screen.getByRole("button", { name: "Speak" });
      expect(type).toHaveAttribute("aria-pressed", "true");
      expect(sp).toHaveAttribute("aria-pressed", "false");
      expect(type.className).toContain("min-h-[36px]");
      expect(sp.className).toContain("min-h-[36px]");
      expect(screen.queryByTestId("recorder")).toBeNull();
    });
    it("Speak shows the recorder and Type hides it", async () => {
      await speak();
      expect(screen.getByTestId("recorder")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Speak" })).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(screen.getByRole("button", { name: "Type" }));
      expect(screen.queryByTestId("recorder")).toBeNull();
    });
    it("appends transcripts with one space and stays editable", async () => {
      await speak();
      fireEvent.click(screen.getByText("say hello"));
      expect(box().value).toBe("hello");
      fireEvent.click(screen.getByText("say hello"));
      expect(box().value).toBe("hello hello");
      fireEvent.change(box(), { target: { value: "edited" } });
      expect(box().value).toBe("edited");
    });
    it("truncates to 2000 with a notice that clears on edit", async () => {
      await speak();
      fireEvent.change(box(), { target: { value: "x".repeat(1990) } });
      fireEvent.click(screen.getByText("say long"));
      expect(box().value).toHaveLength(2000);
      expect(screen.getByText("Your answer was trimmed to 2000 characters.")).toBeInTheDocument();
      fireEvent.change(box(), { target: { value: "x".repeat(30) } });
      expect(screen.queryByText(/trimmed to/)).toBeNull();
    });
    it("clears the notice when a later append fits", async () => {
      await speak();
      fireEvent.change(box(), { target: { value: "x".repeat(1990) } });
      fireEvent.click(screen.getByText("say long"));
      expect(screen.getByText(/trimmed to/)).toBeInTheDocument();
      fireEvent.change(box(), { target: { value: "" } });
      fireEvent.click(screen.getByText("say hello"));
      expect(screen.queryByText(/trimmed to/)).toBeNull();
    });
    it("shows recorder errors in the alert line", async () => {
      await speak();
      fireEvent.click(screen.getByText("fail mic"));
      expect(screen.getByRole("alert")).toHaveTextContent("Mic denied");
    });
    it("disables toggle and recorder while submitting", async () => {
      submit.mockReturnValue(new Promise(() => {}));
      await speak();
      fireEvent.change(box(), { target: { value: "x".repeat(30) } });
      fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Type" })).toBeDisabled());
      expect(screen.getByRole("button", { name: "Speak" })).toBeDisabled();
      expect(recorderProps.disabled).toBe(true);
    });
    it("hides toggle and recorder once answered", async () => {
      get.mockResolvedValue({ ...view, status: "completed", score: 7, feedback: "ok" });
      render(<DailyPracticeCard />);
      await screen.findByText("Score 7 out of 10");
      expect(screen.queryByRole("group", { name: "Answer mode" })).toBeNull();
      expect(screen.queryByTestId("recorder")).toBeNull();
    });
    it("submits exactly the textarea text", async () => {
      submit.mockResolvedValue({ success: false, error: "nope" });
      await speak();
      fireEvent.click(screen.getByText("say hello"));
      fireEvent.change(box(), { target: { value: "hello world, this is edited text" } });
      fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));
      await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
      expect(submit).toHaveBeenCalledWith("hello world, this is edited text");
    });
    it("toggle and recorder buttons never submit the form", async () => {
      await speak();
      fireEvent.click(screen.getByText("say long"));
      fireEvent.click(screen.getByText("fail mic"));
      fireEvent.click(screen.getByRole("button", { name: "Type" }));
      fireEvent.click(screen.getByRole("button", { name: "Speak" }));
      expect(submit).not.toHaveBeenCalled();
    });
    it("recorder is rendered outside the form", async () => {
      await speak();
      expect(screen.getByTestId("recorder").closest("form")).toBeNull();
    });
    it("hides the toggle when voice is off and typing works", async () => {
      for (const f of [
        { dailyPractice: { enabled: true, reminders: true, voice: false }, audioNotes: { enabled: true } },
        { dailyPractice: { enabled: true, reminders: true, voice: false }, audioNotes: { enabled: false } },
      ]) {
        flags = f;
        const { unmount } = render(<DailyPracticeCard />);
        await screen.findByText("Explain Redis");
        expect(screen.queryByRole("group", { name: "Answer mode" })).toBeNull();
        fireEvent.change(box(), { target: { value: "typed" } });
        expect(box().value).toBe("typed");
        unmount();
      }
    });
    it("shows the toggle when voice is on even if audioNotes is off", async () => {
      flags = { dailyPractice: { enabled: true, reminders: true, voice: true }, audioNotes: { enabled: false } };
      render(<DailyPracticeCard />);
      await screen.findByText("Explain Redis");
      expect(screen.getByRole("group", { name: "Answer mode" })).toBeTruthy();
    });
  });
});

describe("DailyPracticeCard fed by the dashboard", () => {
  const src = (status: "idle" | "loading" | "ready" | "error", data: unknown, setData = jest.fn()) =>
    ({ status, data, setData }) as unknown as NonNullable<React.ComponentProps<typeof DailyPracticeCard>>["source"];

  it("renders from the source without calling getTodayPractice", () => {
    render(<DailyPracticeCard source={src("ready", view)} />);
    expect(screen.getByText("Explain Redis")).toBeInTheDocument();
    expect(screen.getByText(/Current streak 2 days, best 5/)).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });
  it("shows the loading text while the dashboard is loading", () => {
    render(<DailyPracticeCard source={src("loading", null)} />);
    expect(screen.getByText(/Loading today's question/)).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });
  it.each(["idle", "error"] as const)("renders nothing when the source is %s", (status) => {
    const { container } = render(<DailyPracticeCard source={src(status, null)} />);
    expect(container).toBeEmptyDOMElement();
    expect(get).not.toHaveBeenCalled();
  });
  it("renders nothing for a null result and when the flag is off", () => {
    const { container, rerender } = render(<DailyPracticeCard source={src("ready", null)} />);
    expect(container).toBeEmptyDOMElement();
    flags = { dailyPractice: { enabled: false, reminders: true } };
    rerender(<DailyPracticeCard source={src("ready", view)} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("hands the submit result to source.setData", async () => {
    const done = { ...view, status: "completed", score: 8, feedback: "Nice.", current: 3, best: 5 };
    submit.mockResolvedValue({ success: true, view: done });
    const setData = jest.fn();
    render(<DailyPracticeCard source={src("ready", view, setData)} />);
    fireEvent.change(screen.getByLabelText("Your answer"), { target: { value: "x".repeat(30) } });
    fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    await waitFor(() => expect(setData).toHaveBeenCalledWith(done));
  });
  it("shows the completed score when the source holds a completed view", () => {
    render(<DailyPracticeCard source={src("ready", { ...view, status: "completed", score: 8, feedback: "Nice." })} />);
    expect(screen.getByText("Score 8 out of 10")).toBeInTheDocument();
  });
});

