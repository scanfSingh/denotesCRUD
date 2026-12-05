/** @jest-environment node */
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn() },
}));
const mockSendMail = jest.fn();
jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: () => ({ sendMail: (...a: unknown[]) => mockSendMail(...a) }) },
}));

import { sendEmail, sendPracticeReminderEmail } from "../email";

const KEYS = ["RESEND_API_KEY", "EMAIL_FROM_RESEND", "EMAIL_FROM", "EMAIL_PASSWORD", "EMAIL_APP_PASSWORD"];
const saved: Record<string, string | undefined> = {};
const mockFetch = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  for (const k of KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
  mockSendMail.mockResolvedValue({ messageId: "m" });
  mockFetch.mockResolvedValue({ status: 200, json: async () => ({ id: "1" }) });
  (global as unknown as { fetch: unknown }).fetch = mockFetch;
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const headers = { "List-Unsubscribe": "<https://x/u>", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };

describe("email headers", () => {
  it("passes headers in the Resend body", async () => {
    process.env.RESEND_API_KEY = "k";
    process.env.EMAIL_FROM = "a@b.co";
    await sendEmail({ to: "t@example.com", subject: "s", html: "<p>x</p>", headers });
    expect(JSON.parse(mockFetch.mock.calls[0][1].body).headers).toEqual(headers);
  });
  it("passes headers to nodemailer", async () => {
    process.env.EMAIL_FROM = "a@b.co";
    process.env.EMAIL_PASSWORD = "p";
    await sendEmail({ to: "t@example.com", subject: "s", html: "<p>x</p>", headers });
    expect(mockSendMail.mock.calls[0][0].headers).toEqual(headers);
  });
  it("omits headers when not given", async () => {
    process.env.RESEND_API_KEY = "k";
    process.env.EMAIL_FROM = "a@b.co";
    await sendEmail({ to: "t@example.com", subject: "s", html: "<p>x</p>" });
    expect("headers" in JSON.parse(mockFetch.mock.calls[0][1].body)).toBe(false);
  });
  it("sendPracticeReminderEmail sends List-Unsubscribe headers", async () => {
    process.env.RESEND_API_KEY = "k";
    process.env.EMAIL_FROM = "a@b.co";
    await expect(sendPracticeReminderEmail("t@example.com", "tok.sig")).resolves.toBe(true);
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.headers["List-Unsubscribe"]).toContain("tok.sig");
    expect(body.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(body.html).toContain("tok.sig");
  });
});
