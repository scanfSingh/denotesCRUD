/** @jest-environment node */
const mockLog = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLog(...a),
  logger: { info: (...a: unknown[]) => mockLog(...a), warn: (...a: unknown[]) => mockLog(...a) },
}));
const mockMayNotify = jest.fn();
jest.mock("@/lib/account/marker", () => ({ mayNotify: (...a: unknown[]) => mockMayNotify(...a) }));

import type { AnnouncementEmailContent } from "@/lib/announcements/email";
import {
  sendAccountDeletionCodeEmail, sendAnnouncementEmail, sendDeletionInProgressEmail, sendFriendRequestEmail,
  sendPracticeReminderEmail, sendTaskAssignedEmail, sendTopicSharedEmail,
} from "../email";

const TO = "owner@example.com";
const saved = { ...process.env };
const mockFetch = jest.fn();
const body = () => JSON.parse(mockFetch.mock.calls[0][1].body);
const content = { subject: "s", html: "<p>x</p>", text: "x", headers: {} } as AnnouncementEmailContent;
const NOTICES: [string, () => Promise<boolean>][] = [
  ["topic shared", () => sendTopicSharedEmail(TO, "O", "S", ["t"])],
  ["friend request", () => sendFriendRequestEmail(TO, "O", "S")],
  ["task assigned", () => sendTaskAssignedEmail(TO, "O", "S", "t")],
  ["practice reminder", () => sendPracticeReminderEmail(TO, "token")],
  ["announcement", () => sendAnnouncementEmail(TO, content)],
];

beforeEach(() => {
  jest.resetAllMocks();
  process.env.RESEND_API_KEY = "k";
  process.env.EMAIL_FROM = "a@example.com";
  mockFetch.mockResolvedValue({ status: 200, json: async () => ({ id: "1" }) });
  (global as unknown as { fetch: unknown }).fetch = mockFetch;
});
afterAll(() => {
  process.env = saved;
});

it.each(NOTICES)("%s: not sent to an account that is being deleted, sent otherwise", async (_n, send) => {
  mockMayNotify.mockResolvedValue(false);
  expect(await send()).toBe(false);
  expect(mockFetch).not.toHaveBeenCalled();
  mockMayNotify.mockResolvedValue(true);
  expect(await send()).toBe(true);
  expect(mockMayNotify).toHaveBeenLastCalledWith(TO);
  expect(body().to).toEqual([TO]);
});

it("the code email holds the code in the body only, and the log has neither code nor address", async () => {
  expect(await sendAccountDeletionCodeEmail(TO, "012345")).toBe(true);
  expect(mockMayNotify).not.toHaveBeenCalled();
  expect(body().subject).not.toContain("012345");
  expect(body().html).toContain("012345");
  expect(body().text).toMatch(/012345[\s\S]*15 minutes/);
  expect(JSON.stringify(mockLog.mock.calls)).not.toMatch(/012345|owner@/);
});

it("the sign-up notice says that deletion is in progress", async () => {
  expect(await sendDeletionInProgressEmail(TO)).toBe(true);
  expect(body().text).toContain("This account is still being deleted. You can't sign up with this address yet. Try again later.");
});
