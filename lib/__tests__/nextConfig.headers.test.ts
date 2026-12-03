/** @jest-environment node */
const original = process.env.NODE_ENV;
const env = process.env as Record<string, string | undefined>;

async function load(nodeEnv: string) {
  env.NODE_ENV = nodeEnv;
  jest.resetModules();
  const config = require("../../next.config.js");
  const rules = await config.headers();
  return rules;
}
const map = (rule: { headers: { key: string; value: string }[] }) =>
  Object.fromEntries(rule.headers.map((h) => [h.key, h.value]));

afterAll(() => {
  env.NODE_ENV = original;
});

describe("next.config headers", () => {
  it("applies one rule to all paths with the CSP directives", async () => {
    const rules = await load("production");
    expect(rules).toHaveLength(1);
    expect(rules[0].source).toBe("/(.*)");
    const csp = map(rules[0])["Content-Security-Policy"];
    for (const d of [
      "default-src 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
      "worker-src 'self' blob:",
      "media-src",
      "huggingface.co",
      "cdn.jsdelivr.net",
      "form-action 'self' https://accounts.google.com",
      "vitals.vercel-insights.com",
      "upgrade-insecure-requests",
    ]) {
      expect(csp).toContain(d);
    }
  });

  it("sets the other security headers", async () => {
    const h = map((await load("production"))[0]);
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(h["Permissions-Policy"]).toContain("microphone=(self)");
    expect(h["Permissions-Policy"]).toContain("camera=(self)");
  });

  it("allows unsafe-eval only in development", async () => {
    expect(map((await load("production"))[0])["Content-Security-Policy"]).not.toContain("'unsafe-eval'");
    const dev = map((await load("development"))[0])["Content-Security-Policy"];
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).not.toContain("upgrade-insecure-requests");
  });
});
