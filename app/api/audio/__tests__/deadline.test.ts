/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "u1" } }) }));
jest.mock("@/lib/aiLimits/guard", () => ({
  ...jest.requireActual("@/lib/aiLimits/guard"),
  enforceAiUse: jest.fn().mockResolvedValue({ exempt: true }),
}));
const mockTranscriptionSpend = jest.fn();
const mockTokenSpend = jest.fn();
jest.mock("@/lib/ai/spend", () => ({
  recordTranscriptionSpend: (...a: unknown[]) => mockTranscriptionSpend(...a),
  recordTokenSpend: (...a: unknown[]) => mockTokenSpend(...a),
}));
const mockFetch = jest.fn();
// The real client with its own retries; only the network is replaced.
jest.mock("@/lib/audio/openaiClient", () => ({
  getOpenAIClient: () => {
    const OpenAI = jest.requireActual("openai").default;
    return new OpenAI({ apiKey: "dummy", fetch: (...a: unknown[]) => mockFetch(...a) });
  },
}));

import { NextRequest } from "next/server";
import { POST as processAudio } from "../process/route";
import { POST as transcribe } from "../transcribe/route";

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const after = (ms: number, res: () => Response) => () => new Promise((done) => setTimeout(() => done(res()), ms));
/** Like a real request: it only ends when it is aborted. */
const stall = (_url: unknown, init: { signal?: AbortSignal }) =>
  new Promise((_done, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))));

const audioRequest = () => {
  const form = new FormData();
  form.set("audio", new File([new Uint8Array(10)], "a.webm", { type: "audio/webm" }));
  return { headers: new Headers(), formData: async () => form } as unknown as NextRequest;
};

/** Moves the clock in small steps, letting real stream work finish in between. */
async function advance(ms: number) {
  for (let left = ms; left > 0; left -= 500) {
    for (let i = 0; i < 3; i += 1) await new Promise((done) => setImmediate(done));
    await jest.advanceTimersByTimeAsync(Math.min(500, left));
  }
}

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
  [mockFetch, mockTranscriptionSpend, mockTokenSpend].forEach((m) => m.mockReset());
  process.env.OPENAI_API_KEY = "dummy";
});
afterEach(() => jest.useRealTimers());

it.each([
  ["the client's own retries", 503, 3],
  ["the second model", 404, 2],
])("transcription ends after 45 seconds, %s included", async (_name, status, calls) => {
  mockFetch.mockImplementation(stall);
  for (let i = 1; i < calls; i += 1) {
    mockFetch.mockImplementationOnce(after(15_000, () => reply({ error: { message: "x" } }, status)));
  }
  let res: Response | undefined;
  void transcribe(audioRequest()).then((r) => { res = r; });
  await advance(44_500);
  expect(res).toBeUndefined();
  expect(mockFetch).toHaveBeenCalledTimes(calls);
  await advance(1_500);
  expect(res?.status).toBe(500);
  expect(await res?.json()).toEqual({ error: "Failed to transcribe audio" });
  await advance(20_000);
  expect(mockFetch).toHaveBeenCalledTimes(calls);
  expect(mockTranscriptionSpend).not.toHaveBeenCalled();
});

it("returns the basic note when processing never answers", async () => {
  mockFetch.mockImplementation(stall);
  let res: Response | undefined;
  void processAudio({ json: async () => ({ transcription: "hello world" }) } as unknown as NextRequest).then((r) => { res = r; });
  await advance(44_500);
  expect(res).toBeUndefined();
  await advance(1_500);
  expect(res?.status).toBe(200);
  expect(await res?.json()).toMatchObject({ aiProcessed: false, note: { content: "hello world" } });
  expect(mockTokenSpend).not.toHaveBeenCalled();
});
