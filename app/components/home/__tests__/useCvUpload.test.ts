import { act, renderHook, waitFor } from "@testing-library/react";
import { STALL_MS, useCvUpload, validateCvFile } from "../useCvUpload";
import type { JobReadyView } from "@/lib/jobReady/types";

const view = (generation: JobReadyView["generation"], over: Partial<JobReadyView> = {}): JobReadyView => ({
  enabled: true,
  aiConfigured: true,
  hasCv: true,
  dismissed: false,
  skippedCount: 0,
  generation,
  feedbackAppend: true,
  ...over,
});

const runningView = view({ status: "running", done: 0, total: 5, failed: 0 });
const storedView = view(null);
const ok = (v: JobReadyView) => ({ ok: true, json: async () => ({ view: v }) });
const pdf = () => new File(["%PDF-"], "cv.pdf", { type: "application/pdf" });

beforeEach(() => {
  global.fetch = jest.fn() as unknown as typeof fetch;
});

describe("validateCvFile", () => {
  it("accepts pdf and docx within 5 MB and rejects others", () => {
    expect(validateCvFile(pdf())).toBeNull();
    expect(validateCvFile(new File(["x"], "cv.DOCX"))).toBeNull();
    expect(validateCvFile(new File(["x"], "cv.txt"))).toMatch(/PDF or DOCX/);
    expect(validateCvFile(new File(["x"], "cv.doc"))).toMatch(/PDF or DOCX/);
    const big = new File(["x"], "cv.pdf");
    Object.defineProperty(big, "size", { value: 6 * 1024 * 1024 });
    expect(validateCvFile(big)).toMatch(/too large/);
  });
});

describe("useCvUpload", () => {
  it("does not call the server for an invalid file", async () => {
    const { result } = renderHook(() => useCvUpload(null));
    await act(async () => {
      await result.current.upload(new File(["x"], "cv.txt"));
    });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/PDF or DOCX/);
  });

  it("uploads, then loops generate until the plan is done", async () => {
    const onChange = jest.fn();
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce(ok(view({ status: "planned", done: 0, total: 5, failed: 0 })))
      .mockResolvedValueOnce(ok(view({ status: "running", done: 3, total: 5, failed: 0 })))
      .mockResolvedValueOnce(ok(view({ status: "done", done: 5, total: 5, failed: 0 })));
    const { result } = renderHook(() => useCvUpload(null, onChange));
    await act(async () => {
      await result.current.upload(pdf());
    });
    const urls = (global.fetch as jest.Mock).mock.calls.map((c) => c[0]);
    expect(urls).toEqual(["/api/job-ready/cv", "/api/job-ready/cv/generate", "/api/job-ready/cv/generate"]);
    expect(result.current.view?.generation?.status).toBe("done");
    expect(result.current.phase).toBe("idle");
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("stops on partial so the card can offer Try again", async () => {
    (global.fetch as jest.Mock).mockResolvedValue(ok(view({ status: "partial", done: 2, total: 5, failed: 3 })));
    const { result } = renderHook(() => useCvUpload(runningView));
    await waitFor(() => expect(result.current.view?.generation?.status).toBe("partial"));
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("shows the server's message for rate limits and keeps the view", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, json: async () => ({ error: "Please wait 12 seconds before uploading again." }) });
    const { result } = renderHook(() => useCvUpload(null));
    await act(async () => {
      await result.current.upload(pdf());
    });
    expect(result.current.error).toContain("12 seconds");
    expect(result.current.phase).toBe("idle");
  });

  it("reports a network failure", async () => {
    (global.fetch as jest.Mock).mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useCvUpload(null));
    await act(async () => {
      await result.current.upload(pdf());
    });
    expect(result.current.error).toMatch(/reach the server/);
  });

  it("start runs the generate route for a CV stored elsewhere", async () => {
    (global.fetch as jest.Mock).mockResolvedValue(ok(view({ status: "done", done: 4, total: 4, failed: 0 })));
    const { result } = renderHook(() => useCvUpload(storedView));
    await act(async () => {
      await result.current.start();
    });
    expect(global.fetch).toHaveBeenCalledWith("/api/job-ready/cv/generate", {
      method: "POST",
      signal: expect.any(AbortSignal),
    });
    expect(result.current.view?.generation?.status).toBe("done");
  });
});

const UNREACHABLE = "Couldn't reach the server. Check your connection and try again.";
const mockFetch = () => global.fetch as jest.Mock;
const running = (done: number, failed = 0) => view({ status: "running", done, total: 6, failed });
// `initial` keeps its identity between renders, as in the app.
const atStart = running(0);
const atTwo = running(2);
const doneView = view({ status: "done", done: 6, total: 6, failed: 0 });
const urls = () => mockFetch().mock.calls.map((c) => c[0]);

describe("AC-2.1 onFinished", () => {
  it.each(["done", "partial"] as const)("is called once when a run ends %s, right after onChange", async (status) => {
    const calls: string[] = [];
    const last = view({ status, done: 4, total: 6, failed: status === "done" ? 0 : 2 });
    mockFetch().mockResolvedValueOnce(ok(running(3))).mockResolvedValueOnce(ok(last));
    const onFinished = jest.fn(() => calls.push("finished"));
    renderHook(() => useCvUpload(atStart, (v) => calls.push(v.generation!.status), onFinished));
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(onFinished).toHaveBeenCalledWith(last);
    expect(calls).toEqual(["running", status, "finished"]);
  });

  it("is called when the upload reply is already done", async () => {
    mockFetch().mockResolvedValue(ok(doneView));
    const onFinished = jest.fn();
    const { result } = renderHook(() => useCvUpload(storedView, undefined, onFinished));
    await act(async () => {
      await result.current.upload(pdf());
    });
    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(urls()).toEqual(["/api/job-ready/cv"]);
  });

  it("AC-2.2 is not called for a view loaded as done, nor for a refused upload that returns that view", async () => {
    mockFetch().mockResolvedValue({ ok: false, json: async () => ({ view: doneView, error: "Please wait." }) });
    const onFinished = jest.fn();
    const { result } = renderHook(() => useCvUpload(doneView, undefined, onFinished));
    await act(async () => {
      await result.current.upload(pdf());
    });
    expect(result.current.error).toBe("Please wait.");
    expect(onFinished).not.toHaveBeenCalled();
  });
});

describe("AC-2.5 an error part-way", () => {
  it.each([
    ["server", () => mockFetch().mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ error: "Server said no." }) }), "Server said no."],
    ["network", () => mockFetch().mockRejectedValueOnce(new Error("offline")), UNREACHABLE],
    ["daily limit", () => mockFetch().mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({ error: "Daily limit." }) }), "Daily limit."],
  ])("%s: stops with the message, keeps the count, and retry continues the plan", async (_name, fail, text) => {
    mockFetch().mockResolvedValueOnce(ok(running(3)));
    fail();
    const { result } = renderHook(() => useCvUpload(atStart));
    await waitFor(() => expect(result.current.error).toBe(text));
    expect(result.current.phase).toBe("idle");
    expect(result.current.stalled).toBe(false);
    expect(result.current.view?.generation).toMatchObject({ status: "running", done: 3 });

    mockFetch().mockResolvedValueOnce(ok(doneView));
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.view?.generation?.status).toBe("done");
    expect(new Set(urls())).toEqual(new Set(["/api/job-ready/cv/generate"]));
  });
});

describe("AC-2.6 no progress for 3 minutes", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const advance = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  const deferred = () => {
    let resolve!: (v: unknown) => void;
    const promise = new Promise((r) => (resolve = r));
    return { promise, resolve };
  };

  it("stops asking at 3 minutes, not before, when the counts stay the same", async () => {
    mockFetch().mockImplementation(async () => ok(running(2)));
    const { result } = renderHook(() => useCvUpload(atTwo));
    await advance(STALL_MS - 1);
    expect(result.current).toMatchObject({ phase: "generating", stalled: false });
    await advance(1);
    expect(result.current).toMatchObject({ phase: "idle", stalled: true, error: null });
    const asked = mockFetch().mock.calls.length;
    await advance(STALL_MS);
    expect(mockFetch()).toHaveBeenCalledTimes(asked);
  });

  it.each([
    ["done", running(3)],
    ["failed", running(2, 1)],
  ])("a change of the %s count restarts the time", async (_name, moved) => {
    let current = running(2);
    mockFetch().mockImplementation(async () => ok(current));
    const { result } = renderHook(() => useCvUpload(atTwo));
    await advance(STALL_MS - 10_000);
    current = moved;
    await advance(10_000);
    expect(result.current.stalled).toBe(false);
    await advance(STALL_MS - 10_001);
    expect(result.current.stalled).toBe(false);
    await advance(10_001);
    expect(result.current.stalled).toBe(true);
  });

  it("covers a request that never answers; a late reply changes nothing; retry continues", async () => {
    const late = deferred();
    mockFetch().mockReturnValueOnce(late.promise);
    const onChange = jest.fn();
    const onFinished = jest.fn();
    const { result } = renderHook(() => useCvUpload(atTwo, onChange, onFinished));
    await advance(STALL_MS);
    expect(result.current).toMatchObject({ phase: "idle", stalled: true });
    expect(mockFetch().mock.calls[0][1].signal.aborted).toBe(true);
    await act(async () => late.resolve(ok(doneView)));
    expect(onChange).not.toHaveBeenCalled();
    expect(onFinished).not.toHaveBeenCalled();
    expect(result.current).toMatchObject({ phase: "idle", stalled: true });

    const next = deferred();
    mockFetch().mockReturnValueOnce(next.promise);
    act(() => void result.current.retry());
    expect(result.current).toMatchObject({ phase: "generating", stalled: false });
    await act(async () => next.resolve(ok(doneView)));
    expect(result.current.view?.generation?.status).toBe("done");
    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(urls()).toEqual(["/api/job-ready/cv/generate", "/api/job-ready/cv/generate"]);
  });

  it("an upload that never answers gives the connection error", async () => {
    mockFetch().mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useCvUpload(storedView));
    act(() => void result.current.upload(pdf()));
    await advance(STALL_MS - 1);
    expect(result.current.phase).toBe("uploading");
    await advance(1);
    expect(result.current).toMatchObject({ phase: "idle", stalled: false, error: UNREACHABLE });
    expect(mockFetch().mock.calls[0][1].signal.aborted).toBe(true);
  });

  it("leaving the page stops the timer without cancelling the request", async () => {
    mockFetch().mockReturnValue(new Promise(() => {}));
    const { unmount } = renderHook(() => useCvUpload(atTwo));
    unmount();
    expect(jest.getTimerCount()).toBe(0);
    expect(mockFetch().mock.calls[0][1].signal.aborted).toBe(false);
  });

  it("a newly loaded view without a plan clears the stalled state", async () => {
    mockFetch().mockReturnValue(new Promise(() => {}));
    const { result, rerender } = renderHook(({ v }) => useCvUpload(v), { initialProps: { v: running(2) } });
    await advance(STALL_MS);
    expect(result.current.stalled).toBe(true);
    rerender({ v: storedView });
    expect(result.current.stalled).toBe(false);
  });
});

describe("onStopped", () => {
  const onFinished = jest.fn();
  const onStopped = jest.fn();
  const refused = (status: number, error: string) => ({ ok: false, status, json: async () => ({ error }) });
  const start = (initial: JobReadyView = atStart) =>
    renderHook(() => useCvUpload(initial, undefined, onFinished, onStopped));
  const flush = (ms = 0) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
  // Like the browser: an aborted request rejects.
  const untilAborted = (_url: string, init: RequestInit) =>
    new Promise((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))));
  beforeEach(() => {
    jest.useFakeTimers();
    onFinished.mockClear();
    onStopped.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it.each([
    ["an error reply", () => mockFetch().mockResolvedValueOnce(refused(500, "Server said no."))],
    ["the daily limit", () => mockFetch().mockResolvedValueOnce(refused(429, "Daily limit."))],
    ["a lost connection", () => mockFetch().mockRejectedValueOnce(new Error("offline"))],
    ["no progress", () => mockFetch().mockImplementationOnce(untilAborted)],
  ])("is called once when a run ends by %s", async (_name, stop) => {
    mockFetch().mockResolvedValueOnce(ok(running(3)));
    stop();
    const { result } = start();
    await flush(STALL_MS);
    expect(result.current.phase).toBe("idle");
    expect(onStopped).toHaveBeenCalledTimes(1);
    expect(onFinished).not.toHaveBeenCalled();
  });

  it.each(["done", "partial"] as const)("is not called when a run ends %s", async (status) => {
    mockFetch().mockResolvedValue(ok(view({ status, done: 4, total: 6, failed: 2 })));
    start();
    await flush();
    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(onStopped).not.toHaveBeenCalled();
  });

  it.each([
    ["refused", () => mockFetch().mockResolvedValue(refused(429, "Please wait."))],
    ["never answered", () => mockFetch().mockReturnValue(new Promise(() => {}))],
  ])("is not called for an upload that is %s", async (_name, arrange) => {
    arrange();
    const { result } = start(storedView);
    act(() => void result.current.upload(pdf()));
    await flush(STALL_MS);
    expect(result.current.error).not.toBeNull();
    expect(onStopped).not.toHaveBeenCalled();
  });

  it("is not called after the page was left, also when the reply comes later", async () => {
    let answer!: (v: unknown) => void;
    mockFetch().mockReturnValue(new Promise((r) => (answer = r)));
    const { unmount } = start();
    unmount();
    await act(async () => answer(refused(500, "Server said no.")));
    await flush(STALL_MS);
    expect(onStopped).not.toHaveBeenCalled();
  });

  it("is not called when leaving the page aborts the request", async () => {
    mockFetch().mockImplementation(untilAborted);
    const { unmount } = start();
    unmount();
    await flush();
    expect(onStopped).not.toHaveBeenCalled();
  });

  it("is called again when a retry stops again", async () => {
    mockFetch().mockResolvedValue(refused(500, "Server said no."));
    const { result } = start();
    await flush();
    expect(onStopped).toHaveBeenCalledTimes(1);
    await act(async () => void (await result.current.retry()));
    expect(onStopped).toHaveBeenCalledTimes(2);
  });
});
