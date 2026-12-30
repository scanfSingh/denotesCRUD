/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";

jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
  sendVerificationEmail: jest.fn().mockResolvedValue(true),
  sendAccountExistsEmail: jest.fn().mockResolvedValue(true),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: { hash: async () => "hashed" } }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/headers", () => ({ headers: async () => ({ get: () => null }) }));
jest.mock("@/lib/security/authRateLimit", () => ({
  getAuthStore: async () => fake.db.collection("auth_rate_limits"),
  consumeAuthLimit: async () => ({ allowed: true, count: 1 }),
  hashKey: (v: string) => v,
}));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { social: { invites: true }, analytics: { enabled: true } } }));
const trackEvent = jest.fn();
jest.mock("@/lib/analytics/events", () => ({ trackEvent: (...a: unknown[]) => trackEvent(...a) }));

let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => fake.db }) },
}));

import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { registerUser } from "../actions";

const ROOT = path.resolve(__dirname, "../..");
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), "utf8");

function form() {
  const fd = new FormData();
  fd.set("email", "new@example.com");
  fd.set("password", "Password1");
  fd.set("name", "New");
  return fd;
}

beforeEach(() => {
  jest.clearAllMocks();
  trackEvent.mockResolvedValue(undefined);
  fake = createFakeDb({});
});

describe("analytics instrumentation", () => {
  it("registerUser tracks signup with the new user id and keeps its response", async () => {
    const res = await registerUser(form());
    expect(res).toEqual({ success: true, emailSent: true });
    expect(trackEvent).toHaveBeenCalledTimes(1);
    expect(trackEvent).toHaveBeenCalledWith(fake.data.users[0]._id.toString(), "signup");
  });

  it.each([
    ["lib/account/googleAccount.ts", 'void trackEvent(userId, "signup")'],
    ["app/api/job-ready/cv/route.ts", 'void trackEvent(userId, "cv_uploaded")'],
    ["app/api/interview/start/route.ts", 'void trackEvent(userId, "cv_uploaded")'],
    ["app/report-card-actions.ts", 'void trackEvent(userId, "report_card_shared")'],
    ["app/daily-practice-actions.ts", 'void trackEvent(userId, "daily_practice_answered")'],
    ["app/actions.ts", 'void trackEvent(result.created._id.toString(), "signup")'],
  ])("%s fires the event without awaiting it", (file, call) => {
    const src = read(file);
    expect(src).toContain(call);
    expect(src).not.toMatch(/await trackEvent/);
  });

  it("the other interview code is not instrumented", () => {
    for (const f of ["lib/interview/generator.ts", "app/interview-actions.ts", "lib/interview/store.ts"]) {
      expect(read(f)).not.toContain("trackEvent");
    }
  });
});
