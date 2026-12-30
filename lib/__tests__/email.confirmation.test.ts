/** @jest-environment node */
const mockSendMail = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logger: { info: jest.fn(), warn: jest.fn() } }));
jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: () => ({ sendMail: (...a: unknown[]) => mockSendMail(...a) }) },
}));

import { sendVerificationEmail } from "../email";

const LINK = "https://denotes.test/verify-email?token=abc";
const sent = () => mockSendMail.mock.calls[0][0] as { to: string; subject: string; html: string; text: string };
const OLD = { ...process.env };

beforeEach(async () => {
  jest.clearAllMocks();
  mockSendMail.mockResolvedValue({ messageId: "m" });
  process.env = { ...OLD, EMAIL_PASSWORD: "pw", EMAIL_FROM: "sender@example.org", NEXTAUTH_URL: "https://denotes.test" };
  delete process.env.RESEND_API_KEY;
  expect(await sendVerificationEmail("ada@example.com", "Ada", "abc")).toBe(true);
});
afterAll(() => {
  process.env = OLD;
});

it("AC-2.2 links to the confirmation page, in the HTML and as text", () => {
  expect(sent()).toMatchObject({ to: "ada@example.com", subject: "Confirm your email - Denotes" });
  expect(sent().html).toContain(`href="${LINK}"`);
  expect(sent().html.replace(/href="[^"]*"/g, "")).toContain(LINK);
  expect(sent().text).toContain(LINK);
});

it.each([
  "Confirm your email",
  "Hi Ada,",
  "Welcome to Denotes! Confirm your email address and choose a password to finish your account.",
  "Confirm and choose a password",
  "Or copy and paste this link into your browser:",
  "This link will expire in 24 hours. If you asked for more than one, only the newest works.",
  "If you didn't sign up for Denotes, you can ignore this email.",
])("AC-2.2 says %j in the text version", (line) => {
  expect(sent().text.replace(/\s+/g, " ")).toContain(line);
});
