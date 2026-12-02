import { geminiHeaders, geminiUrl, redactSecret } from "../gemini";

describe("gemini helpers", () => {
  it("builds a URL without any key", () => {
    const url = geminiUrl("gemini-x");
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent");
    expect(url).not.toContain("key=");
  });

  it("sends the key as x-goog-api-key", () => {
    expect(geminiHeaders("SECRET")).toEqual({ "Content-Type": "application/json", "x-goog-api-key": "SECRET" });
  });

  it("redacts every occurrence and tolerates an empty secret", () => {
    expect(redactSecret("a SECRET b SECRET", "SECRET")).toBe("a [REDACTED] b [REDACTED]");
    expect(redactSecret("text", "")).toBe("text");
    expect(redactSecret("text", undefined)).toBe("text");
  });
});
