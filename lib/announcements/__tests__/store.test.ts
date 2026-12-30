/** @jest-environment node */
import { ObjectId } from "mongodb";

const cols: Record<string, any> = {};
function col(name: string) {
  return (cols[name] ??= {
    find: jest.fn(),
    findOne: jest.fn(),
    countDocuments: jest.fn().mockResolvedValue(0),
    insertOne: jest.fn().mockResolvedValue({ insertedId: new ObjectId() }),
    updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    findOneAndUpdate: jest.fn(),
    deleteOne: jest.fn(),
  });
}
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: (n: string) => col(n) }) }) },
}));
jest.mock("@/lib/db/indexes", () => ({ ensureAppIndexes: jest.fn().mockResolvedValue(undefined) }));

import {
  RECIPIENT_FILTER,
  claimSend,
  countRecipients,
  countUnread,
  getUserReadState,
  listPublished,
  publishById,
  unpublishById,
} from "../store";

const chain = (docs: unknown[]) => {
  const c: any = { sort: () => c, limit: () => c, toArray: async () => docs };
  return c;
};
const UID = "b".repeat(24);

beforeEach(() => {
  for (const k of Object.keys(cols)) delete cols[k];
});

describe("unread math", () => {
  it("counts only published items strictly after lastReadAt", async () => {
    const at = new Date("2026-12-01T00:00:00Z");
    await countUnread(at);
    expect(col("announcements").countDocuments).toHaveBeenCalledWith({ status: "published", publishedAt: { $gt: at } });
  });

  it("falls back to account creation, then epoch, when never read", async () => {
    const created = new Date("2026-11-01T00:00:00Z");
    col("users").findOne.mockResolvedValueOnce({ createdAt: created });
    expect((await getUserReadState(UID)).lastReadAt).toEqual(created);
    col("users").findOne.mockResolvedValueOnce({});
    expect((await getUserReadState(UID)).lastReadAt).toEqual(new Date(0));
    col("users").findOne.mockResolvedValueOnce({ announcementsLastReadAt: new Date(5), createdAt: created, featureEmails: false });
    expect(await getUserReadState(UID)).toEqual({ lastReadAt: new Date(5), featureEmails: false });
  });

  it("marks items unread by timestamp only (equal is read) and queries published only", async () => {
    const at = new Date("2026-12-01T00:00:00Z");
    col("announcements").find.mockReturnValue(
      chain([
        { _id: new ObjectId(), title: "a", summary: "s", label: "new", publishedAt: new Date("2026-12-02T00:00:00Z"), createdAt: at },
        { _id: new ObjectId(), title: "b", summary: "s", label: "fix", publishedAt: at, createdAt: at },
      ])
    );
    const items = await listPublished(at);
    expect(col("announcements").find).toHaveBeenCalledWith({ status: "published" });
    expect(items.map((i) => i.unread)).toEqual([true, false]);
  });
});

describe("recipients", () => {
  it("counts verified users who have not opted out", async () => {
    await countRecipients();
    expect(col("users").countDocuments).toHaveBeenCalledWith(RECIPIENT_FILTER);
    expect(RECIPIENT_FILTER.featureEmails).toEqual({ $ne: false });
    expect(RECIPIENT_FILTER.emailVerified).toEqual({ $exists: true, $nin: [null, false] });
  });
  it("leaves out accounts that are being deleted", () => {
    expect(RECIPIENT_FILTER.deletingAt).toEqual({ $exists: false });
  });
});

describe("transitions", () => {
  const ID = "c".repeat(24);

  it("publish only wins from a non-published state; a lost race is a no-op", async () => {
    col("announcements").findOneAndUpdate.mockResolvedValueOnce(null);
    expect(await publishById(ID, { status: "none" })).toBe(false);
    expect(col("announcements").findOneAndUpdate.mock.calls[0][0].status).toEqual({ $ne: "published" });
    expect(col("announcements").updateOne).not.toHaveBeenCalled();
  });

  it("publish sets publishedAt (kept on republish) and arms the email", async () => {
    col("announcements").findOneAndUpdate.mockResolvedValueOnce({ _id: new ObjectId(ID) });
    expect(await publishById(ID, { status: "queued", targetCount: 7 })).toBe(true);
    const pipeline = col("announcements").findOneAndUpdate.mock.calls[0][1];
    expect(pipeline[0].$set.publishedAt.$ifNull[0]).toBe("$publishedAt");
    expect(col("announcements").updateOne.mock.calls[0][1].$set).toMatchObject({
      "email.status": "queued",
      "email.targetCount": 7,
    });
  });

  it("rejects malformed ids without touching the database", async () => {
    expect(await publishById("nope", { status: "none" })).toBe(false);
    expect(await unpublishById("nope")).toBe(false);
    expect(cols.announcements).toBeUndefined();
  });

  it("unpublish hides it and cancels a queued or partial email", async () => {
    expect(await unpublishById(ID)).toBe(true);
    const calls = col("announcements").updateOne.mock.calls;
    expect(calls[0][0].status).toBe("published");
    expect(calls[0][1].$set.status).toBe("unpublished");
    expect(calls[1][0]["email.status"]).toEqual({ $in: ["queued", "partial"] });
    expect(calls[1][1].$set["email.status"]).toBe("cancelled");
  });
});

describe("send log claim", () => {
  it("returns false on a duplicate key and rethrows other errors", async () => {
    const id = new ObjectId();
    expect(await claimSend(id, UID)).toBe(true);
    col("announcementEmails").insertOne.mockRejectedValueOnce({ code: 11000 });
    expect(await claimSend(id, UID)).toBe(false);
    col("announcementEmails").insertOne.mockRejectedValueOnce(new Error("boom"));
    await expect(claimSend(id, UID)).rejects.toThrow("boom");
  });
});
