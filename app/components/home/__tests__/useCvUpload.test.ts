import { act, renderHook, waitFor } from "@testing-library/react";
import { useCvUpload, validateCvFile } from "../useCvUpload";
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
    expect(global.fetch).toHaveBeenCalledWith("/api/job-ready/cv/generate", { method: "POST" });
    expect(result.current.view?.generation?.status).toBe("done");
  });
});
