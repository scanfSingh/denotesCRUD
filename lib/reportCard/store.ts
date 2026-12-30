/**
 * MongoDB access for `reportCards` (one doc per user). Public reads use a
 * projection that excludes `_id` and `userId`; never spread a raw doc into props.
 */
import { ObjectId, type Collection } from "mongodb";
import client from "@/lib/mongodb";
import { isDeleting } from "@/lib/account/marker";
import { ensureAppIndexes } from "@/lib/db/indexes";
import { generateSlug } from "./slug";
import { narrowerFormat, slugShowsMoreThan } from "./link";
import type { MyReportCard, NameFormat, PublicReportCard, ReportCardDoc, ReportCardSnapshot } from "./types";

const COLLECTION = "reportCards";
const MAX_SLUG_ATTEMPTS = 5;

async function getCollection(): Promise<Collection<ReportCardDoc>> {
  const mongoClient = await client.connect();
  const db = mongoClient.db();
  await ensureAppIndexes(db);
  return db.collection<ReportCardDoc>(COLLECTION);
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;
}

/** `replacedSlug` is for revalidation on the server only; never store, log or return it to the client. */
export type UpsertResult =
  | { ok: true; slug: string; slugNameFormat: NameFormat; updatedAt: Date; replacedSlug?: string }
  | { ok: false; reason: "link-change-required" };

/**
 * Create or update the user's card. The slug is kept while it shows no more of the
 * name than the chosen format; otherwise it changes, once the owner has accepted that.
 * Each write applies only if the link is still the one that was read, else we decide again.
 */
export async function upsertReportCard(
  userId: string,
  snapshot: ReportCardSnapshot,
  options: { acceptLinkChange?: boolean } = {}
): Promise<UpsertResult> {
  const collection = await getCollection();
  const uid = new ObjectId(userId);
  const now = new Date();
  const { displayName, nameFormat } = snapshot;

  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
    const current = await collection.findOne({ userId: uid }, { projection: { slug: 1, slugNameFormat: 1, displayName: 1 } });
    try {
      if (!current) {
        const slug = generateSlug(displayName);
        await collection.insertOne({
          ...snapshot,
          userId: uid,
          slug,
          slugNameFormat: nameFormat,
          active: true,
          createdAt: now,
          updatedAt: now,
        });
        return { ok: true, slug, slugNameFormat: nameFormat, updatedAt: now };
      }

      const change = slugShowsMoreThan({
        slug: current.slug,
        slugNameFormat: current.slugNameFormat,
        cardName: current.displayName,
        displayName,
        nameFormat,
      });
      if (change && options.acceptLinkChange !== true) return { ok: false, reason: "link-change-required" };
      const slug = change ? generateSlug(displayName) : current.slug;
      const slugNameFormat = change ? nameFormat : narrowerFormat(current.slugNameFormat, nameFormat);

      // Optional details the owner cleared are removed in the same write.
      const cleared: { openToWorkNote?: ""; linkedinUrl?: "" } = {};
      if (snapshot.openToWorkNote === undefined) cleared.openToWorkNote = "";
      if (snapshot.linkedinUrl === undefined) cleared.linkedinUrl = "";

      const { matchedCount } = await collection.updateOne(
        { userId: uid, slug: current.slug, slugNameFormat: current.slugNameFormat ?? { $exists: false } },
        {
          $set: { ...snapshot, slug, slugNameFormat, active: true, updatedAt: now },
          ...(Object.keys(cleared).length > 0 ? { $unset: cleared } : {}),
        }
      );
      if (matchedCount > 0) {
        return { ok: true, slug, slugNameFormat, updatedAt: now, ...(change ? { replacedSlug: current.slug } : {}) };
      }
    } catch (error) {
      // The slug is taken, or the same user's first save landed first: read again.
      if (!isDuplicateKey(error)) throw error;
    }
  }
  throw new Error("Could not save the report card");
}

const PUBLIC_PROJECTION = {
  _id: 0,
  slug: 1,
  displayName: 1,
  nameFormat: 1,
  role: 1,
  difficulty: 1,
  displayAverage: 1,
  scores: 1,
  skills: 1,
  interviewsCount: 1,
  questionsCount: 1,
  improving: 1,
  openToWork: 1,
  openToWorkNote: 1,
  linkedinUrl: 1,
  verifiedAt: 1,
  updatedAt: 1,
} as const;

/** Active card by slug, public fields only. Null when the link shows more than the card's name format or the owner's account is gone or being deleted. */
export async function getActiveReportCardBySlug(slug: string): Promise<PublicReportCard | null> {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const collection = await getCollection();
  const doc = await collection.findOne(
    { slug, active: true },
    { projection: { ...PUBLIC_PROJECTION, slugNameFormat: 1, userId: 1 } }
  );
  if (!doc || slugShowsMoreThan(doc)) return null;
  const { slugNameFormat: _slugNameFormat, userId, ...card } = doc;
  const mongoClient = await client.connect();
  const owner = await mongoClient.db().collection("users").findOne({ _id: userId }, { projection: { _id: 1, deletingAt: 1 } });
  if (!owner || isDeleting(owner)) return null;
  return card as unknown as PublicReportCard;
}

/** The signed-in owner's own card (any active state). */
export async function getMyReportCard(userId: string): Promise<MyReportCard | null> {
  const collection = await getCollection();
  const doc = await collection.findOne(
    { userId: new ObjectId(userId) },
    { projection: { ...PUBLIC_PROJECTION, slugNameFormat: 1, active: 1 } }
  );
  return (doc as unknown as MyReportCard | null) ?? null;
}

/** Returns the slug when a card existed, else null. */
export async function deactivateReportCard(userId: string): Promise<string | null> {
  const collection = await getCollection();
  const doc = await collection.findOneAndUpdate(
    { userId: new ObjectId(userId) },
    { $set: { active: false, updatedAt: new Date() } },
    { projection: { slug: 1 } }
  );
  return doc?.slug ?? null;
}

export async function deleteReportCardForUser(userId: string | ObjectId): Promise<void> {
  const collection = await getCollection();
  await collection.deleteMany({ userId: typeof userId === "string" ? new ObjectId(userId) : userId });
}
