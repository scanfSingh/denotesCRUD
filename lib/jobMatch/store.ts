/**
 * Latest job match per user (collection `jobMatches`, `_id` = userId string).
 * Stores the extracted summary only: never the job description or CV text.
 */
import client from "@/lib/mongodb";
import {
  MAX_LEVEL,
  MAX_PLAN,
  MAX_PLAN_STEP,
  MAX_ROLE,
  MAX_SKILL,
  MAX_SKILLS,
  type GapSkill,
  type JobMatchSummary,
  type MatchedSkill,
} from "./types";

const COLLECTION = "jobMatches";

interface JobMatchDoc {
  _id: string;
  role: string;
  level: string;
  requiredSkills: string[];
  matched: MatchedSkill[];
  gaps: GapSkill[];
  plan: string[];
  createdAt: Date;
}

async function getCollection() {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<JobMatchDoc>(COLLECTION);
}

export async function getJobMatch(userId: string): Promise<JobMatchSummary | null> {
  const collection = await getCollection();
  const doc = await collection.findOne({ _id: userId });
  if (!doc) return null;
  return {
    role: doc.role,
    level: doc.level,
    requiredSkills: doc.requiredSkills ?? [],
    matched: doc.matched ?? [],
    gaps: doc.gaps ?? [],
    plan: doc.plan ?? [],
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

/** Replaces the user's saved match. Lengths and counts are capped again here. */
export async function saveJobMatch(
  userId: string,
  summary: Omit<JobMatchSummary, "createdAt">
): Promise<JobMatchSummary> {
  const createdAt = new Date();
  const doc: Omit<JobMatchDoc, "_id"> = {
    role: summary.role.slice(0, MAX_ROLE),
    level: summary.level.slice(0, MAX_LEVEL),
    requiredSkills: summary.requiredSkills.slice(0, MAX_SKILLS).map((s) => s.slice(0, MAX_SKILL)),
    matched: summary.matched.slice(0, MAX_SKILLS).map((m) => ({ skill: m.skill.slice(0, MAX_SKILL), source: m.source })),
    gaps: summary.gaps.slice(0, MAX_SKILLS).map((g) => ({
      skill: g.skill.slice(0, MAX_SKILL),
      reason: g.reason,
      ...(typeof g.averageScore === "number" ? { averageScore: g.averageScore } : {}),
    })),
    plan: summary.plan.slice(0, MAX_PLAN).map((p) => p.slice(0, MAX_PLAN_STEP)),
    createdAt,
  };
  const collection = await getCollection();
  await collection.replaceOne({ _id: userId }, doc, { upsert: true });
  return { ...doc, createdAt: createdAt.toISOString() };
}
