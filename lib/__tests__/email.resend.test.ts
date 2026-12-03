/** @jest-environment node */
import fs from "fs";
import path from "path";

const mockLogError = jest.fn();
const mockInfo = jest.fn();
const mockWarn = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logger: { info: (...a: unknown[]) => mockInfo(...a), warn: (...a: unknown[]) => mockWarn(...a) },
}));
const mockSendMail = jest.fn();
const mockCreateTransport = jest.fn();
jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: (...a: unknown[]) => mockCreateTransport(...a) },
}));

import { sendEmail } from "../email";

const OPTS = { to: "victim@example.com", subject: "Hi", html: "<p>Hello</p>" };
const ENV_KEYS = ["RESEND_API_KEY", "EMAIL_FROM_RESEND", "EMAIL_FROM", "EMAIL_PASSWORD", "EMAIL_APP_PASSWORD"];
const saved: Record<string, string | undefined> = {};
const mockFetch = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of ENV_KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  mockCreateTransport.mockReturnValue({ sendMail: mockSendMail });
  mockSendMail.mockResolvedValue({ messageId: "m1" });
  (global as any).fetch = mockFetch;
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const res = (status: number, body: unknown = {}) => ({ status, ok: status < 300, json: async () => body });

describe("Resend branch", () => {
  beforeEach(() => {
    process.env.RESEND_API_KEY = "re_KEY_SENTINEL";
    process.env.EMAIL_FROM_RESEND = "noreply@denotes.co.in";
    process.env.EMAIL_FROM = "gmail@example.org";
  });

  it("posts to Resend with bearer auth and returns true on 200", async () => {
    mockFetch.mockResolvedValue(res(200, { id: "abc" }));
    expect(await sendEmail(OPTS)).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_KEY_SENTINEL");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ from: "Denotes App <noreply@denotes.co.in>", to: ["victim@example.com"], subject: "Hi", html: "<p>Hello</p>" });
    expect(body.text).toBe("Hello");
    expect(mockCreateTransport).not.toHaveBeenCalled();
  });

  it("returns false on 4xx/5xx and on network errors", async () => {
    mockFetch.mockResolvedValue(res(422));
    expect(await sendEmail(OPTS)).toBe(false);
    mockFetch.mockResolvedValue(res(500));
    expect(await sendEmail(OPTS)).toBe(false);
    mockFetch.mockRejectedValue(new Error("net"));
    expect(await sendEmail(OPTS)).toBe(false);
  });

  it("falls back to EMAIL_FROM for the sender", async () => {
    delete process.env.EMAIL_FROM_RESEND;
    mockFetch.mockResolvedValue(res(200, {}));
    expect(await sendEmail(OPTS)).toBe(true);
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).from).toBe("Denotes App <gmail@example.org>");
  });

  it("returns false with no sender configured", async () => {
    delete process.env.EMAIL_FROM_RESEND;
    delete process.env.EMAIL_FROM;
    expect(await sendEmail(OPTS)).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("never logs the key or the recipient", async () => {
    mockFetch.mockResolvedValue({ status: 422, ok: false, json: async () => ({ message: "bad victim@example.com" }), text: async () => "victim@example.com" });
    await sendEmail(OPTS);
    mockFetch.mockRejectedValue(new Error("fail for victim@example.com"));
    await sendEmail(OPTS);
    mockFetch.mockResolvedValue(res(200, { id: "x" }));
    await sendEmail(OPTS);
    const dump = JSON.stringify([mockLogError.mock.calls.map((c) => c.slice(1).map((x: unknown) => (x instanceof Error ? x.name : x))), mockInfo.mock.calls, mockWarn.mock.calls]);
    expect(dump).not.toContain("re_KEY_SENTINEL");
    expect(dump).not.toContain("victim@example.com");
  });
});

describe("Gmail branch", () => {
  it("uses nodemailer with EMAIL_FROM when RESEND_API_KEY is unset", async () => {
    process.env.EMAIL_FROM = "gmail@example.org";
    process.env.EMAIL_PASSWORD = "pw-SECRET";
    expect(await sendEmail(OPTS)).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockCreateTransport).toHaveBeenCalledWith({ service: "gmail", auth: { user: "gmail@example.org", pass: "pw-SECRET" } });
    expect(mockSendMail.mock.calls[0][0].from).toBe('"Denotes App" <gmail@example.org>');
  });

  it("has no default sender", async () => {
    process.env.EMAIL_PASSWORD = "pw-SECRET";
    expect(await sendEmail(OPTS)).toBe(false);
    expect(mockCreateTransport).not.toHaveBeenCalled();
    expect(String(mockLogError.mock.calls[0][1].message)).toMatch(/EMAIL_FROM/);
    const src = fs.readFileSync(path.join(__dirname, "..", "email.ts"), "utf8");
    expect(src).not.toContain("scanfvaibhav");
  });
});
