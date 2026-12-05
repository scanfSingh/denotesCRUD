/**
 * MongoDB access for `reportCards` (one doc per user). Public reads use a
 * projection that excludes `_id` and `userId`; never spread a raw doc into props.
 */
import { ObjectId, type Collection } from "mongodb";
import client from "@/lib/mongodb";
import { ensureAppIndexes } from "@/lib/db/indexes";
import { generateSlug } from "./slug";
import type { PublicReportCard, ReportCardDoc, ReportCardSnapshot } from "./types";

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

/**
 * Create or update the user's card. The slug is generated once and kept on
 * later shares; a duplicate-slug collision retries with a new slug.
 */
export async function upsertReportCard(userId: string, snapshot: ReportCardSnapshot): Promise<{ slug: string }> {
  const collection = await getCollection();
  const uid = new ObjectId(userId);
  const now = new Date();

  const existing = await collection.findOne({ userId: uid }, { projection: { slug: 1 } });
  if (existing?.slug) {
    await collection.updateOne({ userId: uid }, { $set: { ...snapshot, active: true, updatedAt: now } });
    return { slug: existing.slug };
  }

  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt++) {
    const slug = generateSlug(snapshot.displayName);
    try {
      await collection.insertOne({ ...snapshot, userId: uid, slug, active: true, createdAt: now, updatedAt: now });
      return { slug };
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      // Same user raced us: reuse their slug. Otherwise the slug collided, so retry.
      const raced = await collection.findOne({ userId: uid }, { projection: { slug: 1 } });
      if (raced?.slug) {
        await collection.updateOne({ userId: uid }, { $set: { ...snapshot, active: true, updatedAt: now } });
        return { slug: raced.slug };
      }
    }
  }
  throw new Error("Could not allocate a report card slug");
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
} as const;

/** Active card by slug, public fields only. */
export async function getActiveReportCardBySlug(slug: string): Promise<PublicReportCard | null> {
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const collection = await getCollection();
  const doc = await collection.findOne({ slug, active: true }, { projection: PUBLIC_PROJECTION });
  return (doc as unknown as PublicReportCard | null) ?? null;
}

/** The signed-in owner's own card (any active state). */
export async function getMyReportCard(userId: string): Promise<(PublicReportCard & { active: boolean }) | null> {
  const collection = await getCollection();
  const doc = await collection.findOne(
    { userId: new ObjectId(userId) },
    { projection: { ...PUBLIC_PROJECTION, active: 1 } }
  );
  return (doc as unknown as (PublicReportCard & { active: boolean }) | null) ?? null;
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
