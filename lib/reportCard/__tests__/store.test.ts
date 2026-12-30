/** @jest-environment node */
import { ObjectId } from "mongodb";

type Doc = Record<string, any>;
let docs: Doc[] = [];
/** Runs once, just before the next write: another request landing between read and write. */
let beforeWrite: (() => Promise<unknown>) | null = null;
const runBeforeWrite = async () => {
  const hook = beforeWrite;
  beforeWrite = null;
  await hook?.();
};

const dup = () => Object.assign(new Error("dup"), { code: 11000 });
const same = (a: unknown, b: unknown) => (a instanceof ObjectId || b instanceof ObjectId ? String(a) === String(b) : a === b);
const matches = (doc: Doc, filter: Doc) =>
  Object.entries(filter).every(([key, want]) => {
    if (want && typeof want === "object" && "$exists" in want) return key in doc === want.$exists;
    return same(doc[key], want);
  });
const project = (doc: Doc, projection?: Doc) => {
  if (!projection) return { ...doc };
  const out: Doc = {};
  for (const key of Object.keys(doc)) if (projection[key] === 1 || (key === "_id" && projection._id !== 0)) out[key] = doc[key];
  return out;
};
const assertUnique = (next: Doc, self?: Doc) => {
  if (docs.some((d) => d !== self && (d.slug === next.slug || same(d.userId, next.userId)))) throw dup();
};
const applyUpdate = (doc: Doc, update: Doc) => {
  for (const op of Object.keys(update)) if (!["$set", "$unset"].includes(op)) throw new Error(`Unsupported ${op}`);
  if (update.$unset && Object.keys(update.$unset).length === 0) throw new Error("Empty $unset");
  const next = { ...doc, ...update.$set };
  assertUnique(next, doc);
  Object.assign(doc, update.$set);
  for (const key of Object.keys(update.$unset ?? {})) delete doc[key];
};

const collection = {
  findOne: jest.fn(async (q: Doc, opts?: { projection?: Doc }) => {
    const d = docs.find((x) => matches(x, q));
    return d ? project(d, opts?.projection) : null;
  }),
  insertOne: jest.fn(async (d: Doc) => {
    await runBeforeWrite();
    assertUnique(d);
    docs.push({ _id: new ObjectId(), ...d });
  }),
  updateOne: jest.fn(async (q: Doc, u: Doc) => {
    await runBeforeWrite();
    const d = docs.find((x) => matches(x, q));
    if (d) applyUpdate(d, u);
    return { matchedCount: d ? 1 : 0 };
  }),
  findOneAndUpdate: jest.fn(async (q: Doc, u: Doc, opts?: { projection?: Doc }) => {
    const d = docs.find((x) => matches(x, q));
    if (!d) return null;
    applyUpdate(d, u);
    return project(d, opts?.projection);
  }),
  deleteMany: jest.fn(async (q: Doc) => {
    docs = docs.filter((x) => !matches(x, q));
  }),
};
/** The owner's account record. */
let owner: Doc | null;
const mockFindOwner = jest.fn(async (q: Doc) => (owner && same(owner._id, q._id) ? owner : null));
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: {
    connect: async () => ({ db: () => ({ collection: (name: string) => (name === "users" ? { findOne: mockFindOwner } : collection) }) }),
  },
}));
jest.mock("@/lib/db/indexes", () => ({ ensureAppIndexes: jest.fn(async () => {}) }));

/** Slugs to hand out before falling back to real ones. */
const mockSlugs: string[] = [];
jest.mock("../slug", () => {
  const actual = jest.requireActual("../slug");
  return { ...actual, generateSlug: jest.fn((name: string) => mockSlugs.shift() ?? actual.generateSlug(name)) };
});

import { slugShowsMoreThan } from "../link";
import { generateSlug } from "../slug";
import { formatDisplayName } from "../snapshot";
import { deactivateReportCard, deleteReportCardForUser, getActiveReportCardBySlug, getMyReportCard, upsertReportCard } from "../store";
import type { NameFormat } from "../types";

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
const as = (nameFormat: NameFormat, over: Doc = {}, name = "Ada Lovelace") =>
  snap({ nameFormat, displayName: formatDisplayName(name, nameFormat), ...over });

const UID = new ObjectId().toString();
const FULL_SLUG = "ada-lovelace-abcdefghi";
const INITIAL_SLUG = "ada-l-abcdefghi";
const seed = (over: Doc = {}) => {
  docs.push({
    _id: new ObjectId(), userId: new ObjectId(UID), slug: FULL_SLUG, active: true,
    createdAt: new Date(0), updatedAt: new Date(0), ...as("full"), ...over,
  });
};
const CHANGE = { acceptLinkChange: true };
const saved = async (...args: Parameters<typeof upsertReportCard>) => {
  const r = await upsertReportCard(...args);
  if (!r.ok) throw new Error(r.reason);
  return r;
};

beforeEach(() => {
  docs = [];
  owner = { _id: new ObjectId(UID) };
  beforeWrite = null;
  mockSlugs.length = 0;
  jest.clearAllMocks();
});

describe("reportCard store", () => {
  it("creates a card whose link follows the chosen format, and stores the format", async () => {
    const r = await saved(UID, snap());
    expect(r.slug).toMatch(/^ada-l-[a-z2-7]{9}$/);
    expect(r).toEqual({ ok: true, slug: r.slug, slugNameFormat: "first-last-initial", updatedAt: docs[0].updatedAt });
    expect(docs[0]).toMatchObject({ slug: r.slug, slugNameFormat: "first-last-initial", active: true });
    expect(docs[0].createdAt).toBe(docs[0].updatedAt);
  });
  it("keeps the slug stable across re-shares and reactivates", async () => {
    const a = await saved(UID, snap());
    await deactivateReportCard(UID);
    expect(docs[0].active).toBe(false);
    const b = await saved(UID, snap({ displayAverage: "9.0" }));
    expect(b.slug).toBe(a.slug);
    expect(b.replacedSlug).toBeUndefined();
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ active: true, displayAverage: "9.0" });
    expect(b.updatedAt).toBe(docs[0].updatedAt);
  });
  it("keeps the link after a profile name change with the same format", async () => {
    seed({ slug: INITIAL_SLUG, slugNameFormat: "first-last-initial" });
    expect((await saved(UID, as("first-last-initial", {}, "Grace Hopper"))).slug).toBe(INITIAL_SLUG);
  });
  it("uses the default name in place of an address, on the card and in the link", async () => {
    const slug = "ada-example-com-abcdefghi";
    seed({ slug, displayName: "ada@example.com" });
    expect(await getActiveReportCardBySlug(slug)).toBeNull();
    const next = as("full", {}, "ada@example.com");
    expect(await upsertReportCard(UID, next)).toEqual({ ok: false, reason: "link-change-required" });
    const r = await saved(UID, next, CHANGE);
    expect(r.slug).toMatch(/^job-ready-candidate-[a-z2-7]{9}$/);
    expect(JSON.stringify(docs)).not.toMatch(/example/);
    expect(await getActiveReportCardBySlug(r.slug)).toMatchObject({ displayName: "Job-ready candidate" });
    expect((await saved(UID, next)).slug).toBe(r.slug);
  });
  it("retries on a duplicate slug with a new slug", async () => {
    docs.push({ userId: new ObjectId(), slug: "taken-abcdefghi" });
    mockSlugs.push("taken-abcdefghi", "taken-abcdefghi");
    const r = await saved(UID, snap());
    expect(collection.insertOne).toHaveBeenCalledTimes(3);
    expect(r.slug).toMatch(/^ada-l-[a-z2-7]{9}$/);
  });
  it("gives up after repeated collisions", async () => {
    docs.push({ userId: new ObjectId(), slug: "taken-abcdefghi" });
    mockSlugs.push(...Array(9).fill("taken-abcdefghi"));
    await expect(upsertReportCard(UID, snap())).rejects.toThrow();
    expect(collection.insertOne).toHaveBeenCalledTimes(5);
  });
  it("passes other write errors on without retrying", async () => {
    collection.insertOne.mockRejectedValueOnce(new Error("down"));
    await expect(upsertReportCard(UID, snap())).rejects.toThrow("down");
    seed();
    collection.updateOne.mockRejectedValueOnce(new Error("down"));
    await expect(upsertReportCard(UID, as("full"))).rejects.toThrow("down");
    expect(collection.updateOne).toHaveBeenCalledTimes(1);
  });
  it("public read excludes _id and userId, and rejects bad slugs", async () => {
    const { slug, updatedAt } = await saved(UID, snap());
    const card = await getActiveReportCardBySlug(slug);
    expect(card).toMatchObject({ slug, updatedAt });
    expect(card).not.toHaveProperty("userId");
    expect(card).not.toHaveProperty("_id");
    expect(card).not.toHaveProperty("slugNameFormat");
    expect(card).not.toHaveProperty("active");
    const proj = collection.findOne.mock.calls.at(-1)![1]!.projection!;
    expect(proj._id).toBe(0);
    expect(card).not.toHaveProperty("userId");
    expect(await getActiveReportCardBySlug("../x")).toBeNull();
  });
  it("cards of a missing owner or one being deleted are not returned", async () => {
    const { slug } = await saved(UID, snap());
    expect(await getActiveReportCardBySlug(slug)).not.toBeNull();
    owner = { ...owner, deletingAt: new Date(0) };
    expect(await getActiveReportCardBySlug(slug)).toBeNull();
    owner = null;
    expect(await getActiveReportCardBySlug(slug)).toBeNull();
  });
  it("inactive cards are not returned", async () => {
    const { slug } = await saved(UID, snap());
    await deactivateReportCard(UID);
    expect(await getActiveReportCardBySlug(slug)).toBeNull();
  });
  it("deletes by userId", async () => {
    await upsertReportCard(UID, snap());
    await deleteReportCardForUser(UID);
    expect(docs).toHaveLength(0);
  });
});

describe("link change", () => {
  it.each([undefined, {}, { acceptLinkChange: false }, { acceptLinkChange: "true" as never }])(
    "writes nothing without confirmation (%j)",
    async (options) => {
      seed({ slugNameFormat: "full" });
      const before = { ...docs[0] };
      expect(await upsertReportCard(UID, as("first"), options)).toEqual({ ok: false, reason: "link-change-required" });
      expect(docs[0]).toEqual(before);
      expect(collection.updateOne).not.toHaveBeenCalled();
      expect(collection.insertOne).not.toHaveBeenCalled();
    }
  );
  it("changes link, format and snapshot in one write, and the earlier link reads null", async () => {
    seed({ slugNameFormat: "full" });
    const r = await saved(UID, as("first", { displayAverage: "9.1" }), CHANGE);
    expect(collection.updateOne).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ slugNameFormat: "first", replacedSlug: FULL_SLUG });
    expect(r.slug).toMatch(/^ada-[a-z2-7]{9}$/);
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ slug: r.slug, slugNameFormat: "first", displayName: "Ada", displayAverage: "9.1" });
    expect(Object.values(docs[0])).not.toContain(FULL_SLUG);
    expect(await getActiveReportCardBySlug(FULL_SLUG)).toBeNull();
    expect(await getActiveReportCardBySlug(r.slug)).toMatchObject({ displayName: "Ada" });
  });
  it("keeps the link when confirmation was sent but not needed", async () => {
    seed({ slugNameFormat: "full" });
    const r = await saved(UID, as("full"), CHANGE);
    expect(r).toMatchObject({ slug: FULL_SLUG, slugNameFormat: "full" });
    expect(r).not.toHaveProperty("replacedSlug");
  });
  it("narrows the stored format when a kept link already fits, and never widens it", async () => {
    seed({ slug: INITIAL_SLUG });
    expect(await saved(UID, as("first-last-initial"))).toMatchObject({ slug: INITIAL_SLUG, slugNameFormat: "first-last-initial" });
    expect(await saved(UID, as("full"))).toMatchObject({ slug: INITIAL_SLUG, slugNameFormat: "first-last-initial" });
    expect(docs[0]).toMatchObject({ nameFormat: "full", slugNameFormat: "first-last-initial" });
  });
  it("retries a change with a new slug when the slug is taken", async () => {
    seed({ slugNameFormat: "full" });
    docs.push({ userId: new ObjectId(), slug: "taken-abcdefghi" });
    mockSlugs.push("taken-abcdefghi");
    const r = await saved(UID, as("first"), CHANGE);
    expect(r.slug).toMatch(/^ada-[a-z2-7]{9}$/);
    expect(generateSlug).toHaveBeenCalledTimes(2);
  });
  it("throws after five changed reads in a row", async () => {
    seed({ slugNameFormat: "full" });
    for (let i = 0; i < 5; i++) collection.updateOne.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(upsertReportCard(UID, as("full"))).rejects.toThrow();
    expect(collection.updateOne).toHaveBeenCalledTimes(5);
  });
});

describe("simultaneous saves", () => {
  const formats: NameFormat[] = ["full", "first-last-initial", "first"];
  const pairs = formats.flatMap((a) => formats.map((b) => [a, b] as const));

  it.each(pairs)("a %s save with a %s save landing in between leaves a fitting link", async (mine, other) => {
    for (const slugNameFormat of [undefined, "full"] as const) {
      docs = [];
      seed(slugNameFormat ? { slugNameFormat } : {});
      beforeWrite = () => saved(UID, as(other, { role: "Other" }), CHANGE);
      const r = await saved(UID, as(mine, { role: "Mine" }), CHANGE);
      expect(docs).toHaveLength(1);
      expect(docs[0]).toMatchObject({ slug: r.slug, slugNameFormat: r.slugNameFormat, nameFormat: mine, role: "Mine" });
      expect(slugShowsMoreThan(docs[0] as never)).toBe(false);
      expect(await getActiveReportCardBySlug(r.slug)).toMatchObject({ role: "Mine" });
    }
  });
  it("a wider save keeps the narrower link that landed first", async () => {
    seed({ slugNameFormat: "full" });
    let landed = "";
    beforeWrite = async () => {
      landed = (await saved(UID, as("first"), CHANGE)).slug;
    };
    const r = await saved(UID, as("full"));
    expect(r).toMatchObject({ slug: landed, slugNameFormat: "first" });
    expect(await getActiveReportCardBySlug(FULL_SLUG)).toBeNull();
  });
  it("a narrower save still changes the link when a wider save landed first", async () => {
    seed({ slug: INITIAL_SLUG });
    beforeWrite = () => saved(UID, as("full"));
    const r = await saved(UID, as("first"), CHANGE);
    expect(r.replacedSlug).toBe(INITIAL_SLUG);
    expect(docs[0]).toMatchObject({ displayName: "Ada", slugNameFormat: "first" });
  });
  it("a simultaneous first save reuses the document", async () => {
    let landed = "";
    beforeWrite = async () => {
      landed = (await saved(UID, as("first"))).slug;
    };
    const r = await saved(UID, as("full"));
    expect(r.slug).toBe(landed);
    expect(docs).toHaveLength(1);
  });
  it("a simultaneous first save with a wider link asks for confirmation", async () => {
    beforeWrite = () => saved(UID, as("full"));
    expect(await upsertReportCard(UID, as("first"))).toEqual({ ok: false, reason: "link-change-required" });
    expect(docs[0]).toMatchObject({ nameFormat: "full" });
  });
  it("a wider save keeps the narrower link format that landed first for the same link", async () => {
    seed({ slug: INITIAL_SLUG });
    beforeWrite = () => saved(UID, as("first-last-initial"));
    expect(await saved(UID, as("full"))).toMatchObject({ slug: INITIAL_SLUG, slugNameFormat: "first-last-initial" });
    expect(docs[0]).toMatchObject({ nameFormat: "full", slugNameFormat: "first-last-initial" });
  });
  it("keeps the new link when the card was removed and created again in between", async () => {
    seed({ slugNameFormat: "full" });
    let landed = "";
    beforeWrite = async () => {
      await deleteReportCardForUser(UID);
      landed = (await saved(UID, as("full"))).slug;
    };
    expect((await saved(UID, as("full"))).slug).toBe(landed);
    expect(await getActiveReportCardBySlug(FULL_SLUG)).toBeNull();
  });
  it("creates the card again when it was removed in between", async () => {
    seed({ slugNameFormat: "full" });
    beforeWrite = () => deleteReportCardForUser(UID);
    const r = await saved(UID, as("full"));
    expect(r.slug).not.toBe(FULL_SLUG);
    expect(docs).toHaveLength(1);
  });
});

describe("cards without a stored link format", () => {
  it("serves a link that fits", async () => {
    seed({ slug: INITIAL_SLUG, ...as("first-last-initial") });
    expect(await getActiveReportCardBySlug(INITIAL_SLUG)).toMatchObject({ displayName: "Ada L." });
  });
  it("returns null for another link until Full name is chosen, which keeps the link", async () => {
    seed(as("first"));
    expect(await getActiveReportCardBySlug(FULL_SLUG)).toBeNull();
    expect(await getMyReportCard(UID)).toMatchObject({ slug: FULL_SLUG, active: true });
    expect((await saved(UID, as("full"))).slug).toBe(FULL_SLUG);
    expect(await getActiveReportCardBySlug(FULL_SLUG)).toMatchObject({ displayName: "Ada Lovelace" });
  });
});

describe("optional details", () => {
  const details = { openToWork: true, openToWorkNote: "Pune", linkedinUrl: "https://www.linkedin.com/in/ada" };
  it("removes the ones that were cleared", async () => {
    await saved(UID, as("full", details));
    expect(docs[0]).toMatchObject(details);
    await saved(UID, as("full", { linkedinUrl: details.linkedinUrl }));
    expect(docs[0]).not.toHaveProperty("openToWorkNote");
    expect(docs[0].linkedinUrl).toBe(details.linkedinUrl);
    await saved(UID, as("full"));
    expect(docs[0]).not.toHaveProperty("linkedinUrl");
  });
  it("removes them together with a link change", async () => {
    await saved(UID, as("full", details));
    await saved(UID, as("first"), CHANGE);
    expect(docs[0]).not.toHaveProperty("openToWorkNote");
    expect(docs[0]).not.toHaveProperty("linkedinUrl");
  });
  it("sends no $unset when both are present", async () => {
    await saved(UID, as("full", details));
    await saved(UID, as("full", details));
    expect(collection.updateOne.mock.calls[0][1]).not.toHaveProperty("$unset");
  });
});

it("the owner read has the link format and updatedAt but no ids", async () => {
  const { updatedAt } = await saved(UID, snap());
  const mine = await getMyReportCard(UID);
  expect(mine).toMatchObject({ active: true, slugNameFormat: "first-last-initial", updatedAt });
  expect(mine).not.toHaveProperty("userId");
  expect(mine).not.toHaveProperty("_id");
});
