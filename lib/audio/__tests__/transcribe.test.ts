/** @jest-environment node */
import type OpenAI from "openai";
import { transcribeAudio, isModelNotFound, PRIMARY_TRANSCRIBE_MODEL, FALLBACK_TRANSCRIBE_MODEL } from "../transcribe";

const create = jest.fn();
const client = { audio: { transcriptions: { create } } } as unknown as OpenAI;
const run = () => transcribeAudio(client, Buffer.from("abc"), "audio.webm", "audio/webm");

beforeEach(() => jest.clearAllMocks());

describe("isModelNotFound", () => {
  it("detects 404 and model_not_found only", () => {
    expect(isModelNotFound({ status: 404 })).toBe(true);
    expect(isModelNotFound({ code: "model_not_found" })).toBe(true);
    expect(isModelNotFound({ status: 429 })).toBe(false);
    expect(isModelNotFound(null)).toBe(false);
  });
});

describe("transcribeAudio", () => {
  it("uses the primary model", async () => {
    create.mockResolvedValue({ text: " hello " });
    expect(await run()).toEqual({ text: "hello", model: PRIMARY_TRANSCRIBE_MODEL });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].model).toBe(PRIMARY_TRANSCRIBE_MODEL);
  });

  it("retries once with whisper-1 on 404", async () => {
    create.mockRejectedValueOnce({ status: 404 }).mockResolvedValueOnce({ text: "ok" });
    expect(await run()).toEqual({ text: "ok", model: FALLBACK_TRANSCRIBE_MODEL });
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1][0].model).toBe(FALLBACK_TRANSCRIBE_MODEL);
  });

  it.each([429, 500, 400])("does not retry on %s", async (status) => {
    create.mockRejectedValue({ status });
    await expect(run()).rejects.toEqual({ status });
    expect(create).toHaveBeenCalledTimes(1);
  });
});

describe("transcribeAudio with the real openai client", () => {
  const mockFetch = jest.fn();
  const requests: { url: string; method?: string; contentType: string | null; body: string }[] = [];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const field = (body: string, name: string) =>
    new RegExp(`name="${name}"[^\\r\\n]*\\r\\n(?:[^\\r\\n]+\\r\\n)*\\r\\n([^\\r\\n]*)`).exec(body)?.[1];

  beforeEach(() => {
    requests.length = 0;
    mockFetch.mockReset();
  });

  async function transcribe() {
    // Read the body while the request is open, as a real fetch would.
    const fetchStub = async (url: string, init: { method?: string; headers: HeadersInit; body: AsyncIterable<Uint8Array> }) => {
      const chunks: Uint8Array[] = [];
      for await (const chunk of init.body) chunks.push(chunk);
      const contentType = new Headers(init.headers).get("content-type");
      requests.push({ url: String(url), method: init.method, contentType, body: Buffer.concat(chunks).toString("latin1") });
      return mockFetch();
    };
    const { default: RealOpenAI } = jest.requireActual<typeof import("openai")>("openai");
    const realClient = new RealOpenAI({ apiKey: "dummy", maxRetries: 0, fetch: fetchStub as never });
    return transcribeAudio(realClient, Buffer.from("fake-audio"), "note.webm", "audio/webm");
  }

  it("sends a multipart upload with the file name, type, bytes and model", async () => {
    mockFetch.mockResolvedValueOnce(json({ text: " hello " }));
    expect(await transcribe()).toEqual({ text: "hello", model: PRIMARY_TRANSCRIBE_MODEL });

    expect(requests).toHaveLength(1);
    const [req] = requests;
    expect(req.url).toBe("https://api.openai.com/v1/audio/transcriptions");
    expect(req.method?.toUpperCase()).toBe("POST");
    expect(req.contentType).toMatch(/^multipart\/form-data; ?boundary=/);
    expect(req.body).toMatch(/name="file"; filename="note\.webm"/);
    expect(req.body).toMatch(/Content-Type: audio\/webm/i);
    expect(field(req.body, "file")).toBe("fake-audio");
    expect(field(req.body, "model")).toBe(PRIMARY_TRANSCRIBE_MODEL);
  });

  it("retries once with the fallback model on a 404", async () => {
    mockFetch
      .mockResolvedValueOnce(json({ error: { message: "no access", code: "model_not_found" } }, 404))
      .mockResolvedValueOnce(json({ text: "ok" }));
    expect(await transcribe()).toEqual({ text: "ok", model: FALLBACK_TRANSCRIBE_MODEL });
    expect(requests.map((r) => field(r.body, "model"))).toEqual([PRIMARY_TRANSCRIBE_MODEL, FALLBACK_TRANSCRIBE_MODEL]);
    expect(field(requests[1].body, "file")).toBe("fake-audio");
  });
});
