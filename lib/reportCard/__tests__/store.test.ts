/** @jest-environment node */
import { ObjectId } from "mongodb";

type Doc = Record<string, any>;
let docs: Doc[] = [];
let failInsertOnce = 0;
const dup = () => Object.assign(new Error("dup"), { code: 11000 });
const collection = {
  findOne: jest.fn(async (q: Doc, opts?: { projection?: Doc }) => {
    const d = docs.find((x) => Object.entries(q).every(([k, v]) => String(x[k]) === String(v)));
    if (!d) return null;
    const proj = opts?.projection;
    if (!proj) return { ...d };
    const out: Doc = {};
    for (const k of Object.keys(d)) if (proj[k] === 1 || (proj._id !== 0 && k === "_id" && false)) out[k] = d[k];
    return out;
  }),
  insertOne: jest.fn(async (d: Doc) => {
    if (failInsertOnce > 0) {
      failInsertOnce--;
      throw dup();
    }
    docs.push({ _id: new ObjectId(), ...d });
  }),
  updateOne: jest.fn(async (q: Doc, u: Doc) => {
    const d = docs.find((x) => String(x.userId) === String(q.userId));
    if (d) Object.assign(d, u.$set);
  }),
  findOneAndUpdate: jest.fn(async (q: Doc, u: Doc) => {
    const d = docs.find((x) => String(x.userId) === String(q.userId));
    if (!d) return null;
    Object.assign(d, u.$set);
    return { slug: d.slug };
  }),
  deleteMany: jest.fn(async (q: Doc) => {
    docs = docs.filter((x) => String(x.userId) !== String(q.userId));
  }),
};
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => collection }) }) },
}));
jest.mock("@/lib/db/indexes", () => ({ ensureAppIndexes: jest.fn(async () => {}) }));

import { deactivateReportCard, deleteReportCardForUser, getActiveReportCardBySlug, upsertReportCard } from "../store";

const snap = (over: Doc = {}) => ({
  displayName: "Ada L.",
  nameFormat: "first-last-initial",
  role: "Backend",
  difficulty: "Medium",
  displayAverage: "8.5",
  scores: [],
  skills: [],
  interviewsCount: 5,
  questionsCount: 20,
  improving: false,
  openToWork: false,
  verifiedAt: new Date(),
  ...over,
}) as any;

const UID = new ObjectId().toString();

beforeEach(() => {
  docs = [];
  failInsertOnce = 0;
  jest.clearAllMocks();
});

describe("reportCard store", () => {
  it("keeps the slug stable across re-shares and reactivates", async () => {
    const a = await upsertReportCard(UID, snap());
    await deactivateReportCard(UID);
    expect(docs[0].active).toBe(false);
    const b = await upsertReportCard(UID, snap({ displayAverage: "9.0" }));
    expect(b.slug).toBe(a.slug);
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ active: true, displayAverage: "9.0" });
    expect(a.slug).toMatch(/^ada-l-[a-z2-7]{9}$/);
  });
  it("retries on a duplicate slug with a new slug", async () => {
    failInsertOnce = 2;
    const r = await upsertReportCard(UID, snap());
    expect(collection.insertOne).toHaveBeenCalledTimes(3);
    const slugs = collection.insertOne.mock.calls.map((c) => c[0].slug);
    expect(new Set(slugs).size).toBe(3);
    expect(r.slug).toBe(slugs[2]);
  });
  it("gives up after repeated collisions", async () => {
    failInsertOnce = 99;
    await expect(upsertReportCard(UID, snap())).rejects.toThrow();
  });
  it("public read passes a projection excluding _id and userId, and rejects bad slugs", async () => {
    const { slug } = await upsertReportCard(UID, snap());
    const card = await getActiveReportCardBySlug(slug);
    expect(card).not.toBeNull();
    expect(card).not.toHaveProperty("userId");
    expect(card).not.toHaveProperty("_id");
    const proj = collection.findOne.mock.calls.at(-1)![1]!.projection!;
    expect(proj._id).toBe(0);
    expect(proj.userId).toBeUndefined();
    expect(await getActiveReportCardBySlug("../x")).toBeNull();
  });
  it("inactive cards are not returned", async () => {
    const { slug } = await upsertReportCard(UID, snap());
    await deactivateReportCard(UID);
    expect(await getActiveReportCardBySlug(slug)).toBeNull();
  });
  it("deletes by userId", async () => {
    await upsertReportCard(UID, snap());
    await deleteReportCardForUser(UID);
    expect(docs).toHaveLength(0);
  });
});
