/** @jest-environment node */
const mockSendMail = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn() },
}));
jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: () => ({ sendMail: (...a: unknown[]) => mockSendMail(...a) }) },
}));

import { sendAccountExistsEmail } from "../email";

const EMAIL = "ada.person@example.com";
const BASE = "https://denotes.test";
const sent = () => mockSendMail.mock.calls[0][0] as { to: string; subject: string; html: string; text: string };
const OLD = { ...process.env };

beforeEach(() => {
  jest.clearAllMocks();
  mockSendMail.mockResolvedValue({ messageId: "m" });
  process.env = { ...OLD, EMAIL_PASSWORD: "pw", EMAIL_FROM: "sender@example.org", NEXTAUTH_URL: BASE };
  delete process.env.RESEND_API_KEY;
});
afterAll(() => {
  process.env = OLD;
});

it("AC-3.5 sends one email with the subject to the address", async () => {
  expect(await sendAccountExistsEmail(EMAIL)).toBe(true);
  expect(mockSendMail).toHaveBeenCalledTimes(1);
  expect(sent().to).toBe(EMAIL);
  expect(sent().subject).toBe("You already have an account - Denotes");
});

it("AC-3.5 has the sign-in and reset links in the HTML and the text", async () => {
  await sendAccountExistsEmail(EMAIL);
  const { html, text } = sent();
  expect(html).toContain(`href="${BASE}/login"`);
  expect(html).toContain(`href="${BASE}/forgot-password"`);
  for (const part of [html, text]) {
    expect(part.replace(/href="[^"]*"/g, "")).toContain(`${BASE}/login`);
    expect(part.replace(/href="[^"]*"/g, "")).toContain(`${BASE}/forgot-password`);
  }
});

it.each([
  "You already have an account",
  "Hello,",
  "Someone used this email address to sign up for Denotes. It already has an account, so nothing has changed.",
  "Or copy and paste this link into your browser:",
  "Forgot your password? Reset it here:",
  "When you sign in or reset your password, type your address exactly as you signed up, including any capital letters.",
  "If you normally sign in with Google, choose Sign in with Google on the sign-in page.",
  "If this wasn't you, you can ignore this email.",
  "This is an automated message, please do not reply to this email.",
])("AC-3.5 says %j in the text version", async (line) => {
  await sendAccountExistsEmail(EMAIL);
  expect(sent().text.replace(/\s+/g, " ")).toContain(line);
});

it("AC-3.5 has no verification link, address or name", async () => {
  await sendAccountExistsEmail(EMAIL);
  const { subject, html, text } = sent();
  for (const part of [subject, html, text]) {
    expect(part).not.toMatch(/verify|token|ada/i);
  }
});

it("AC-3.3 returns false when the email cannot be sent", async () => {
  mockSendMail.mockRejectedValueOnce(new Error("down"));
  expect(await sendAccountExistsEmail(EMAIL)).toBe(false);
});
