/** @jest-environment node */
const mockWarn = jest.fn();
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logger: { info: jest.fn(), warn: (...a: unknown[]) => mockWarn(...a) },
}));
const mockSendMail = jest.fn();
const mockCreateTransport = jest.fn();
jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: (...a: unknown[]) => mockCreateTransport(...a) },
}));

import { sendEmail } from "../email";

const OLD_ENV = process.env;
const OLD_FETCH = global.fetch;
const mockFetch = jest.fn();
const send = (to: unknown) => sendEmail({ to: to as string, subject: "Hi", html: "<p>Hello</p>" });

beforeEach(() => {
  jest.clearAllMocks();
  process.env = { ...OLD_ENV, EMAIL_FROM: "sender@example.org", EMAIL_PASSWORD: "dummy" };
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM_RESEND;
  mockCreateTransport.mockReturnValue({ sendMail: mockSendMail });
  mockSendMail.mockResolvedValue({ messageId: "m1" });
  mockFetch.mockResolvedValue({ status: 200, ok: true, json: async () => ({ id: "x" }) });
  global.fetch = mockFetch as unknown as typeof fetch;
});
afterAll(() => {
  process.env = OLD_ENV;
  global.fetch = OLD_FETCH;
});

const providers: [string, () => void, () => unknown][] = [
  ["Resend", () => { process.env.RESEND_API_KEY = "dummy"; }, () => JSON.parse(mockFetch.mock.calls[0][1].body).to],
  ["SMTP", () => {}, () => [mockSendMail.mock.calls[0][0].to]],
];

describe.each(providers)("%s recipient", (_name, setup, sentTo) => {
  beforeEach(setup);

  it.each([
    ["  Ada+Notes@Example.com ", "Ada+Notes@Example.com"],
    ["user@उदाहरण.भारत", "user@उदाहरण.भारत"],
  ])("sends to the parsed address for %j", async (to, expected) => {
    expect(await send(to)).toBe(true);
    expect(sentTo()).toEqual([expected]);
  });

  it.each([
    ["comma", "ada@example.com,bob@example.com"],
    ["semicolon", "ada@example.com; bob@example.com"],
    ["display name", "Ada <ada@example.com>"],
    ["over-long", `${"a".repeat(1000)}@example.com`],
    ["array", ["ada@example.com"]],
    ["missing", undefined],
  ])("returns false without calling a provider: %s", async (_n, to) => {
    expect(await send(to)).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(mockCreateTransport).not.toHaveBeenCalled();
    expect(mockWarn).toHaveBeenCalledTimes(1);
    expect(mockWarn).toHaveBeenCalledWith("lib/email", "Email not sent: recipient is not a single valid address", {
      operation: "send",
    });
    expect(mockLogError).not.toHaveBeenCalled();
  });
});
