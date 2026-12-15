/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() } }));
import { javaFetch, JavaApiNotSent, JavaApiUnavailable, JavaApiHttpError } from "../client";

const SECRET = "dummy-secret-dummy-secret-dummy-secret-0000";
const fetchMock = jest.fn();
const resp = (status: number, body?: unknown) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => {
    if (body === undefined) throw new Error("no body");
    return body;
  },
});

beforeEach(() => {
  fetchMock.mockReset();
  (global as any).fetch = fetchMock;
  Object.assign(process.env, { JAVA_API_TOPICS: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
  delete process.env.JAVA_API_TIMEOUT_MS;
});

const opts = { method: "GET" as const, path: "/api/v1/topics", userId: "507f1f77bcf86cd799439011" };

describe("javaFetch", () => {
  it("sends a bearer token and parses json", async () => {
    fetchMock.mockResolvedValue(resp(200, [1]));
    expect(await javaFetch(opts)).toEqual([1]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://x.example/api/v1/topics");
    expect(init.headers.Authorization).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
  });
  it("returns null on 204", async () => {
    fetchMock.mockResolvedValue(resp(204));
    expect(await javaFetch({ ...opts, method: "PUT" })).toBeNull();
  });
  it("throws NotSent when disabled without fetching", async () => {
    delete process.env.JAVA_API_TOPICS;
    await expect(javaFetch(opts)).rejects.toBeInstanceOf(JavaApiNotSent);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("maps 5xx, network errors and 401 to Unavailable", async () => {
    fetchMock.mockResolvedValueOnce(resp(503));
    await expect(javaFetch(opts)).rejects.toBeInstanceOf(JavaApiUnavailable);
    fetchMock.mockRejectedValueOnce(new Error("boom"));
    await expect(javaFetch(opts)).rejects.toBeInstanceOf(JavaApiUnavailable);
    fetchMock.mockResolvedValueOnce(resp(401));
    await expect(javaFetch(opts)).rejects.toBeInstanceOf(JavaApiUnavailable);
  });
  it("maps 4xx to HttpError with the server message", async () => {
    fetchMock.mockResolvedValue(resp(404, { error: "Topic not found" }));
    await expect(javaFetch(opts)).rejects.toMatchObject({ status: 404, message: "Topic not found" });
    fetchMock.mockResolvedValue(resp(400));
    await expect(javaFetch(opts)).rejects.toBeInstanceOf(JavaApiHttpError);
  });
  it("aborts on timeout", async () => {
    process.env.JAVA_API_TIMEOUT_MS = "20";
    fetchMock.mockImplementation(
      (_u: string, init: any) =>
        new Promise((_res, rej) => init.signal.addEventListener("abort", () => rej(new Error("aborted"))))
    );
    await expect(javaFetch(opts)).rejects.toBeInstanceOf(JavaApiUnavailable);
  });
  it("never puts the secret in thrown messages", async () => {
    fetchMock.mockResolvedValue(resp(503));
    await javaFetch(opts).catch((e) => expect(String(e.message)).not.toContain(SECRET));
  });
});

describe("javaFetch slice option", () => {
  it("uses the notes switch when slice is notes", async () => {
    delete process.env.JAVA_API_TOPICS;
    process.env.JAVA_API_NOTES = "true";
    fetchMock.mockResolvedValue(resp(200, []));
    await javaFetch({ ...opts, path: "/api/v1/notes", slice: "notes" });
    expect(fetchMock.mock.calls[0][0]).toBe("https://x.example/api/v1/notes");
    await expect(javaFetch(opts)).rejects.toBeInstanceOf(JavaApiNotSent);
    delete process.env.JAVA_API_NOTES;
  });
  it("notes slice is NotSent when only topics is on", async () => {
    await expect(javaFetch({ ...opts, slice: "notes" })).rejects.toBeInstanceOf(JavaApiNotSent);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("dailyPractice slice follows only its own switch", async () => {
    delete process.env.JAVA_API_TOPICS;
    await expect(javaFetch({ ...opts, slice: "dailyPractice" })).rejects.toBeInstanceOf(JavaApiNotSent);
    process.env.JAVA_API_DAILY_PRACTICE = "true";
    fetchMock.mockResolvedValue(resp(200, {}));
    await javaFetch({ ...opts, path: "/api/v1/daily-practice/days/2026-12-15", slice: "dailyPractice" });
    expect(fetchMock.mock.calls[0][0]).toBe("https://x.example/api/v1/daily-practice/days/2026-12-15");
    await expect(javaFetch(opts)).rejects.toBeInstanceOf(JavaApiNotSent);
    delete process.env.JAVA_API_DAILY_PRACTICE;
  });
});
