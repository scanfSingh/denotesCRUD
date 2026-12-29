/** @jest-environment node */
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "507f1f77bcf86cd799439011" } }) }));

const topics = { insertOne: jest.fn(), updateOne: jest.fn() };
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => topics }) }) },
}));
jest.mock("@/lib/db/indexes", () => ({ ensureAppIndexes: jest.fn() }));
jest.mock("mongodb", () => ({ ObjectId: class { constructor(public id?: string) {} toString() { return String(this.id); } } }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: {} }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
  sendVerificationEmail: jest.fn(),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
jest.mock("@/lib/jobReady/stateStore", () => ({ addDismissedCvKey: jest.fn() }));

import { createTopic, updateTopic } from "../actions";

const TID = "507f1f77bcf86cd799439099";
const fetchMock = jest.fn();
const form = (o: Record<string, string>) => {
  const f = new FormData();
  Object.entries(o).forEach(([k, v]) => f.set(k, v));
  return f;
};

const PADDED = "\u00a0\u3000Go\ufeff";
// Sanitising drops the script and leaves the newline before it.
const DESCRIPTION = "\u00a0<p>a</p>\n<script>x()</script>";

beforeEach(() => {
  jest.clearAllMocks();
  (global as unknown as { fetch: jest.Mock }).fetch = fetchMock;
  topics.insertOne.mockResolvedValue({ insertedId: "m1" });
  topics.updateOne.mockResolvedValue({ matchedCount: 1 });
  for (const k of ["JAVA_API_ENABLED", "JAVA_API_TOPICS", "JAVA_API_URL", "JAVA_API_SECRET"]) delete process.env[k];
});

describe("Mongo path", () => {
  const run = {
    create: async (o: Record<string, string>) => {
      const res = await createTopic(form(o));
      return { res, written: topics.insertOne.mock.calls[0]?.[0] };
    },
    update: async (o: Record<string, string>) => {
      const res = await updateTopic(TID, form(o));
      return { res, written: topics.updateOne.mock.calls[0]?.[1].$set };
    },
  };

  describe.each(["create", "update"] as const)("%s", (op) => {
    it("stores trimmed title, description and subject", async () => {
      const { written } = await run[op]({ title: PADDED, description: DESCRIPTION, subjectId: "\u3000s1\u00a0" });
      expect(written).toMatchObject({ title: "Go", description: "<p>a</p>", subjectId: "s1" });
    });

    it("rejects a whitespace-only title without writing", async () => {
      const { res } = await run[op]({ title: "\u00a0\ufeff " });
      expect(res).toEqual({ success: false, error: "Title is required" });
      expect(topics.insertOne).not.toHaveBeenCalled();
      expect(topics.updateOne).not.toHaveBeenCalled();
    });

    it("does not write a whitespace-only subject", async () => {
      const { written } = await run[op]({ title: "t", subjectId: "\u00a0" });
      expect(written).not.toHaveProperty("subjectId");
    });

    it("stores a subject that JavaScript does not trim", async () => {
      const { written } = await run[op]({ title: "t", subjectId: "\u001c" });
      expect(written.subjectId).toBe("\u001c");
    });
  });

  it("clears the subject with an empty string on update", async () => {
    const { written } = await run.update({ title: "t", subjectId: "" });
    expect(written.subjectId).toBeNull();
  });
});

describe("Java path", () => {
  beforeEach(() => {
    Object.assign(process.env, {
      JAVA_API_TOPICS: "true",
      JAVA_API_URL: "https://x.example",
      JAVA_API_SECRET: "dummy-secret-dummy-secret-dummy-secret-0000",
    });
  });

  const run = {
    create: (o: Record<string, string>) => {
      fetchMock.mockResolvedValue({ status: 201, ok: true, json: async () => ({ id: "j1" }) });
      return createTopic(form(o));
    },
    update: (o: Record<string, string>) => {
      fetchMock.mockResolvedValue({ status: 204, ok: true, json: async () => undefined });
      return updateTopic(TID, form(o));
    },
  };
  const sent = () => JSON.parse(fetchMock.mock.calls[0][1].body);

  describe.each(["create", "update"] as const)("%s", (op) => {
    it("sends trimmed title, description and subject", async () => {
      expect(await run[op]({ title: PADDED, description: DESCRIPTION, subjectId: "\u3000s1\u00a0" })).toMatchObject({
        success: true,
      });
      expect(sent()).toMatchObject({ title: "Go", description: "<p>a</p>", subjectId: "s1" });
    });

    it("rejects a whitespace-only title without calling Java or Mongo", async () => {
      expect(await run[op]({ title: "\u00a0\ufeff " })).toEqual({ success: false, error: "Title is required" });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(topics.insertOne).not.toHaveBeenCalled();
      expect(topics.updateOne).not.toHaveBeenCalled();
    });

    it("leaves a whitespace-only subject out of the request", async () => {
      await run[op]({ title: "t", subjectId: "\u00a0" });
      expect(sent()).not.toHaveProperty("subjectId");
    });

    it("sends an empty subject as is", async () => {
      await run[op]({ title: "t", subjectId: "" });
      expect(sent().subjectId).toBe("");
    });
  });
});
