import React from "react";
import { render, screen, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import AudioRecorder from "../AudioRecorder";

class FakeRecognition {
  static instance: FakeRecognition;
  continuous = false;
  interimResults = false;
  lang = "";
  onresult: unknown = null;
  onerror: unknown = null;
  onend: unknown = null;
  start = jest.fn();
  stop = jest.fn();
  abort = jest.fn();
  constructor() {
    FakeRecognition.instance = this;
  }
}

beforeEach(() => {
  (window as unknown as Record<string, unknown>).SpeechRecognition = FakeRecognition;
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).SpeechRecognition;
});

describe("AudioRecorder disabled prop", () => {
  it("disables the start button when disabled", () => {
    render(<AudioRecorder onTranscriptionComplete={jest.fn()} disabled />);
    expect(screen.getByTitle("Start Recording")).toBeDisabled();
  });

  it("enables start when not disabled", () => {
    render(<AudioRecorder onTranscriptionComplete={jest.fn()} />);
    expect(screen.getByTitle("Start Recording")).toBeEnabled();
  });

  it("stops an active recording when it becomes disabled", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AudioRecorder onTranscriptionComplete={jest.fn()} />);
    await user.click(screen.getByTitle("Start Recording"));
    expect(FakeRecognition.instance.start).toHaveBeenCalled();
    expect(screen.getByTitle("Stop Recording")).toBeInTheDocument();
    await act(async () => {
      rerender(<AudioRecorder onTranscriptionComplete={jest.fn()} disabled />);
    });
    expect(FakeRecognition.instance.stop).toHaveBeenCalled();
    expect(screen.getByTitle("Start Recording")).toBeDisabled();
  });
});

describe("AudioRecorder unmount teardown", () => {
  it("nulls handlers, stops and aborts, and never restarts after unmount", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AudioRecorder onTranscriptionComplete={jest.fn()} />);
    await user.click(screen.getByTitle("Start Recording"));
    const rec = FakeRecognition.instance;
    const onendBefore = rec.onend as (() => void) | null;
    expect(onendBefore).toBeTruthy();
    rec.start.mockClear();
    unmount();
    expect(rec.onend).toBeNull();
    expect(rec.onresult).toBeNull();
    expect(rec.onerror).toBeNull();
    expect(rec.stop).toHaveBeenCalled();
    expect(rec.abort).toHaveBeenCalled();
    // A late end event from the browser must not restart the mic.
    onendBefore?.();
    expect(rec.start).not.toHaveBeenCalled();
  });

  it("leaves the recognition stopped when the consumer switches to typing", async () => {
    const user = userEvent.setup();
    function Host() {
      const [speak, setSpeak] = React.useState(true);
      return (
        <>
          <button onClick={() => setSpeak(false)}>Type</button>
          {speak && <AudioRecorder onTranscriptionComplete={jest.fn()} />}
        </>
      );
    }
    render(<Host />);
    await user.click(screen.getByTitle("Start Recording"));
    const rec = FakeRecognition.instance;
    await user.click(screen.getByText("Type"));
    expect(rec.stop).toHaveBeenCalled();
    expect(rec.abort).toHaveBeenCalled();
  });
});

describe("AudioRecorder transcript", () => {
  type Phrase = [text: string, isFinal?: boolean];
  const rec = () => FakeRecognition.instance;
  /** One result event. It lists every phrase of the recognition session so far, as browsers do. */
  const hear = (...phrases: Phrase[]) =>
    act(() => {
      (rec().onresult as (e: unknown) => void)({
        resultIndex: phrases.length - 1,
        results: phrases.map(([transcript, isFinal = true]) => ({ isFinal, 0: { transcript, confidence: 1 } })),
      });
    });
  /** The browser ends recognition by itself. */
  const end = () => act(() => (rec().onend as () => void)());

  async function record() {
    const user = userEvent.setup();
    const onDone = jest.fn();
    const onError = jest.fn();
    render(<AudioRecorder onTranscriptionComplete={onDone} onError={onError} />);
    await user.click(screen.getByTitle("Start Recording"));
    return {
      onDone,
      onError,
      start: () => user.click(screen.getByTitle("Start Recording")),
      stop: () => user.click(screen.getByTitle("Stop Recording")),
    };
  }

  it("contains each phrase once when the events grow", async () => {
    const { onDone, stop } = await record();
    hear(["I built an API"]);
    hear(["I built an API"], [" with Node"]);
    hear(["I built an API"], [" with Node"], [" and MongoDB"]);
    await stop();
    expect(onDone.mock.calls).toEqual([["I built an API with Node and MongoDB"]]);
  });

  it("keeps a phrase that was really said twice", async () => {
    const { onDone, stop } = await record();
    hear(["very good"]);
    hear(["very good"], [" very good"]);
    await stop();
    expect(onDone).toHaveBeenCalledWith("very good very good");
  });

  it("adds the phrase still being recognised once, after the finished ones", async () => {
    const { onDone, stop } = await record();
    hear(["first part"], [" sec", false]);
    hear(["first part"], [" second part", false]);
    await stop();
    expect(onDone).toHaveBeenCalledWith("first part second part");
  });

  it("keeps earlier text when recognition ends and restarts, repeats included", async () => {
    const { onDone, stop } = await record();
    hear(["one"]);
    hear(["one"], [" two"]);
    end();
    expect(rec().start).toHaveBeenCalledTimes(2);
    hear(["two"]);
    hear(["two"], [" three"]);
    end();
    end();
    hear(["four"]);
    await stop();
    expect(onDone).toHaveBeenCalledWith("one two two three four");
  });

  it("keeps a phrase that was still being recognised when recognition ends", async () => {
    const { onDone, stop } = await record();
    hear(["one"], ["two", false]);
    end();
    hear(["three"]);
    await stop();
    expect(onDone).toHaveBeenCalledWith("one two three");
  });

  it("stops at once when the microphone is not allowed and nothing was said", async () => {
    await record();
    rec().start.mockClear();
    jest.spyOn(console, "error").mockImplementation(() => {});
    act(() => (rec().onerror as (e: unknown) => void)({ error: "not-allowed" }));
    end();
    expect(rec().start).not.toHaveBeenCalled();
    expect(screen.getByTitle("Start Recording")).toBeInTheDocument();
  });

  it("keeps spoken text for Stop when the microphone is refused later", async () => {
    const { onDone, stop } = await record();
    hear(["one"]);
    end();
    rec().start.mockClear();
    jest.spyOn(console, "error").mockImplementation(() => {});
    act(() => (rec().onerror as (e: unknown) => void)({ error: "not-allowed" }));
    end();
    expect(rec().start).not.toHaveBeenCalled();
    await stop();
    expect(onDone).toHaveBeenCalledWith("one");
  });

  it("ignores a result that arrives after stop, and starts the next recording empty", async () => {
    const { onDone, onError, start, stop } = await record();
    hear(["first answer"]);
    await stop();
    hear(["first answer"], [" too late"]);
    end();
    expect(rec().start).toHaveBeenCalledTimes(1);
    await start();
    expect(screen.queryByText(/too late|first answer/)).not.toBeInTheDocument();
    await stop();
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith("No speech detected. Please try again and speak clearly.");
  });
});
