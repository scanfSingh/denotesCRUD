/** @jest-environment node */
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("mongodb", () => ({
  ObjectId: class {
    constructor(public id?: string) {}
    toString() {
      return String(this.id);
    }
  },
}));
jest.mock("bcryptjs", () => ({
  __esModule: true,
  default: { hash: async () => "hashed", compare: async () => true },
}));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/headers", () => ({ headers: async () => ({ get: () => null }) }));
jest.mock("@/lib/security/authRateLimit", () => ({
  getAuthStore: async () => ({ findOneAndUpdate: async () => ({ userId: "x" }), deleteOne: async () => ({}) }),
  consumeAuthLimit: async () => ({ allowed: true, count: 1 }),
  hashKey: (v: string) => v,
}));
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
  sendVerificationEmail: jest.fn().mockResolvedValue(true),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));

const mockInsertOne = jest.fn().mockResolvedValue({ insertedId: "x" });
const mockUpdateOne = jest.fn().mockResolvedValue({ matchedCount: 1 });
const mockFindOne = jest.fn().mockResolvedValue(null);
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({
      db: () => ({
        collection: () => ({
          findOne: mockFindOne,
          find: () => ({ toArray: async () => [] }),
          insertOne: mockInsertOne,
          updateOne: mockUpdateOne,
        }),
      }),
    }),
  },
}));

import { MAX_NAME_LENGTH, clampName } from "@/lib/privacy/publicUser";
import { registerUser, updateUserProfile } from "../actions";

const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockFindOne.mockResolvedValue(null);
  mockAuth.mockResolvedValue({ user: { id: "000000000000000000000001" } });
});

describe("name length cap at write time", () => {
  const long = "a".repeat(500);

  it("updateUserProfile stores a clamped over-long name", async () => {
    const res = await updateUserProfile(form({ name: long }));
    expect(res.success).toBe(true);
    const stored = mockUpdateOne.mock.calls[0][1].$set.name;
    expect(stored).toBe(clampName(long));
    expect(stored).toHaveLength(MAX_NAME_LENGTH);
  });

  it("updateUserProfile trims surrounding whitespace", async () => {
    await updateUserProfile(form({ name: "   Alice Smith   " }));
    expect(mockUpdateOne.mock.calls[0][1].$set.name).toBe("Alice Smith");
  });

  it("registerUser stores a clamped over-long name", async () => {
    const res = await registerUser(form({ email: "a@b.com", password: "pw", name: long }));
    expect(res.success).toBe(true);
    const stored = mockInsertOne.mock.calls[0][0].name;
    expect(stored).toBe(clampName(long));
    expect(stored).toHaveLength(MAX_NAME_LENGTH);
  });

  it("registerUser trims whitespace and still falls back to the email", async () => {
    await registerUser(form({ email: "a@b.com", password: "pw", name: "  Bob  " }));
    expect(mockInsertOne.mock.calls[0][0].name).toBe("Bob");
    await registerUser(form({ email: "a@b.com", password: "pw", name: "   " }));
    expect(mockInsertOne.mock.calls[1][0].name).toBe("a@b.com");
  });
});
