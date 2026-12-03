/** @jest-environment node */
const mockSendMail = jest.fn().mockResolvedValue({});
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logger: { info: jest.fn() } }));
jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: () => ({ sendMail: (...a: unknown[]) => mockSendMail(...a) }) },
}));

import { sendTopicSharedEmail } from "../email";

it("links the share email CTA to the Shared source in Topics", async () => {
  process.env.EMAIL_PASSWORD = "pw";
  process.env.EMAIL_FROM = "sender@example.org";
  await sendTopicSharedEmail("a@example.com", "Ann", "Bob", ["T1"]);
  const html = String(mockSendMail.mock.calls[0][0].html);
  expect(html).toContain("/topics?mode=view&shared=1");
  expect(html).not.toContain("/shared-topics");
});
