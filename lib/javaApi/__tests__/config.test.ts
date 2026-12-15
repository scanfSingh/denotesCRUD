/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() } }));
import { getJavaApiConfig, isJavaTopicsEnabled } from "../config";

const DUMMY = "dummy-secret-dummy-secret-dummy-secret-0000";
const keys = ["JAVA_API_TOPICS", "JAVA_API_URL", "JAVA_API_SECRET", "JAVA_API_TIMEOUT_MS"];
beforeEach(() => keys.forEach((k) => delete process.env[k]));

function set(o: Record<string, string>) {
  Object.assign(process.env, o);
}

describe("isJavaTopicsEnabled", () => {
  it("is off by default", () => expect(isJavaTopicsEnabled()).toBe(false));
  it("is off unless the switch is exactly true", () => {
    set({ JAVA_API_TOPICS: "1", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: DUMMY });
    expect(isJavaTopicsEnabled()).toBe(false);
  });
  it("is on with https url and long secret", () => {
    set({ JAVA_API_TOPICS: "true", JAVA_API_URL: "https://x.example/", JAVA_API_SECRET: DUMMY });
    expect(getJavaApiConfig()).toEqual({ baseUrl: "https://x.example", secret: DUMMY, timeoutMs: 5000 });
  });
  it("allows http only for localhost", () => {
    set({ JAVA_API_TOPICS: "true", JAVA_API_SECRET: DUMMY, JAVA_API_URL: "http://localhost:8080" });
    expect(isJavaTopicsEnabled()).toBe(true);
    set({ JAVA_API_URL: "http://api.example.com" });
    expect(isJavaTopicsEnabled()).toBe(false);
  });
  it("is off with a missing or short secret or bad url", () => {
    set({ JAVA_API_TOPICS: "true", JAVA_API_URL: "https://x.example" });
    expect(isJavaTopicsEnabled()).toBe(false);
    set({ JAVA_API_SECRET: "short" });
    expect(isJavaTopicsEnabled()).toBe(false);
    set({ JAVA_API_SECRET: DUMMY, JAVA_API_URL: "not a url" });
    expect(isJavaTopicsEnabled()).toBe(false);
  });
  it("honours timeout override", () => {
    set({ JAVA_API_TOPICS: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: DUMMY, JAVA_API_TIMEOUT_MS: "1200" });
    expect(getJavaApiConfig()?.timeoutMs).toBe(1200);
  });
});
