import { DEFAULT_LIMITS, getAiLimit } from "../config";

const ENV = "AI_LIMIT_RAG_PER_DAY";
const original = process.env[ENV];

afterEach(() => {
  if (original === undefined) delete process.env[ENV];
  else process.env[ENV] = original;
});

describe("getAiLimit", () => {
  it("has the documented defaults", () => {
    expect(DEFAULT_LIMITS).toEqual({ interview: 60, cv: 20, rag: 50, audio: 30 });
    delete process.env[ENV];
    expect(getAiLimit("rag")).toBe(50);
  });

  it("uses the env override, read at call time", () => {
    process.env[ENV] = "5";
    expect(getAiLimit("rag")).toBe(5);
    process.env[ENV] = "7";
    expect(getAiLimit("rag")).toBe(7);
  });

  it.each(["abc", "0", "-3", "", "NaN"])("falls back to the default for %p", (value) => {
    process.env[ENV] = value;
    expect(getAiLimit("rag")).toBe(50);
  });
});
