/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logger: { info: jest.fn() },
}));
jest.mock("nodemailer", () => ({
  __esModule: true,
  default: { createTransport: () => ({ sendMail: jest.fn().mockRejectedValue(new Error("smtp down")) }) },
}));

import { sendEmail } from "../email";

it("logs smtp failures without recipient or body and returns false", async () => {
  process.env.EMAIL_PASSWORD = "pw-SECRET";
  process.env.EMAIL_FROM = "sender@example.org";
  const ok = await sendEmail({ to: "victim@example.com", subject: "SUBJ-SENTINEL", html: "<p>BODY-SENTINEL</p>" });
  expect(ok).toBe(false);
  expect(mockLogError).toHaveBeenCalledTimes(1);
  expect(mockLogError.mock.calls[0][2]).toMatchObject({ provider: "smtp" });
  const dump = JSON.stringify(mockLogError.mock.calls);
  for (const s of ["victim@example.com", "SUBJ-SENTINEL", "BODY-SENTINEL"]) expect(dump).not.toContain(s);
});
