/** @jest-environment node */
const mockSendMail = jest.fn();
const mockInfo = jest.fn();
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logger: { info: (...a: unknown[]) => mockInfo(...a) },
}));
jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: () => ({ sendMail: (...a: unknown[]) => mockSendMail(...a) }) },
}));

import { isEmailConfigured, sendInviteEmail } from "../email";

const INVITEE = "invitee.person@secret-corp.com";
const URL_OK = "https://denotes.test/invite/abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ";
const sent = () => mockSendMail.mock.calls[0][0] as { to: string; subject: string; html: string; text: string };
const OLD = { ...process.env };

beforeEach(() => {
  jest.clearAllMocks();
  mockSendMail.mockResolvedValue({ messageId: "m" });
  process.env = { ...OLD, EMAIL_PASSWORD: "pw", EMAIL_FROM: "sender@example.org" };
  delete process.env.EMAIL_APP_PASSWORD;
});
afterAll(() => {
  process.env = OLD;
});

describe("isEmailConfigured", () => {
  it("reflects the SMTP password env vars", () => {
    expect(isEmailConfigured()).toBe(true);
    delete process.env.EMAIL_PASSWORD;
    expect(isEmailConfigured()).toBe(false);
    process.env.EMAIL_APP_PASSWORD = "x";
    expect(isEmailConfigured()).toBe(true);
  });
});

describe("sendInviteEmail", () => {
  it("sends to the invitee and returns true", async () => {
    expect(await sendInviteEmail(INVITEE, "Alice", URL_OK)).toBe(true);
    expect(sent().to).toBe(INVITEE);
    expect(sent().subject).toBe("Alice invited you to Denotes");
    expect(sent().html).toContain(URL_OK);
  });

  it("escapes the inviter name in the body", async () => {
    await sendInviteEmail(INVITEE, "<img src=x onerror=1>", URL_OK);
    expect(sent().html).not.toContain("<img src=x");
    expect(sent().html).toContain("&lt;img src=x onerror=1&gt;");
  });

  it("flattens newlines and control characters in the subject", async () => {
    await sendInviteEmail(INVITEE, "Eve\r\nBcc: attacker@evil.co\u0000", URL_OK);
    expect(sent().subject).not.toMatch(/[\r\n\u0000]/);
    expect(sent().subject).toContain("Eve Bcc:");
  });

  it("a quote in the URL cannot break out of the href", async () => {
    await sendInviteEmail(INVITEE, "Alice", 'https://x.test/i/a"><script>alert(1)</script>');
    const { html } = sent();
    expect(html).not.toContain('"><script>');
    expect(html).not.toContain("<script>alert");
    expect(html).toContain("&quot;&gt;&lt;script&gt;");
  });

  it("never includes the invited address in subject, html or text", async () => {
    await sendInviteEmail(INVITEE, "Alice", URL_OK);
    const m = sent();
    for (const part of [m.subject, m.html, m.text]) {
      expect(part).not.toContain("invitee.person");
      expect(part).not.toContain("secret-corp");
    }
  });

  it("falls back to a generic name when empty", async () => {
    await sendInviteEmail(INVITEE, "", URL_OK);
    expect(sent().subject).toBe("A friend invited you to Denotes");
  });

  it("returns false (no throw) when SMTP is not configured or sending fails", async () => {
    delete process.env.EMAIL_PASSWORD;
    expect(await sendInviteEmail(INVITEE, "Alice", URL_OK)).toBe(false);
    expect(mockSendMail).not.toHaveBeenCalled();
    process.env.EMAIL_PASSWORD = "pw";
    mockSendMail.mockRejectedValueOnce(new Error("smtp down"));
    expect(await sendInviteEmail(INVITEE, "Alice", URL_OK)).toBe(false);
  });

  it("logs no address or token", async () => {
    await sendInviteEmail(INVITEE, "Alice", URL_OK);
    mockSendMail.mockRejectedValueOnce(new Error("smtp down"));
    await sendInviteEmail(INVITEE, "Alice", URL_OK);
    const logged = JSON.stringify([mockInfo.mock.calls, mockLogError.mock.calls.map((c) => [c[0], c[2]])]);
    expect(logged).not.toContain("secret-corp");
    expect(logged).not.toContain("abcdefghijklmnop");
  });
});
