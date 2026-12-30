/**
 * Step-wise CV -> topics generation shared by the upload and generate
 * routes. Each call stays short: planning is one LLM call, and a batch
 * writes notes for at most BATCH_SIZE items. State is persisted after every
 * step so a refresh, timeout or failure resumes where it stopped.
 */
import { logError } from "@/lib/logger";
import { BATCH_SIZE } from "./config";
import { buildNotesPrompt, buildPlannerPrompt, notesToHtml, parseNotes, parsePlan } from "./cvPlanner";
import { scheduleUserContentReindex } from "@/lib/rag/ingest";
import { ensureCvSubject, insertCvTopic, listCvTopics } from "./cvTopicStore";
import { generateJsonText } from "./llm";
import { AI_PRIMARY_MS } from "@/lib/interview/finishConfig";
import { MIN_TOPIC_START_MS, type AiCallOptions } from "@/lib/ai/deadline";
import { AiBudgetError } from "@/lib/ai/budget";
import { getDismissedCvKeys, getState, savePlan, updateGeneration } from "./stateStore";
import type { CvPlanItem, GenerationStatus } from "./types";

const SCOPE = "lib/jobReady/generation";

function statusFor(items: CvPlanItem[]): GenerationStatus {
  if (items.some((i) => i.status === "pending")) return "running";
  if (items.some((i) => i.status === "failed")) return "partial";
  return "done";
}

/**
 * Plans up to 12 items from the stored CV text with one LLM call and saves
 * the plan. On any failure the plan is saved as `plan_failed` (CV stays
 * saved) so a retry can re-plan from the stored text.
 */
export async function planCv(
  userId: string,
  resumeText: string,
  resumeHash: string,
  options: AiCallOptions = {}
): Promise<GenerationStatus> {
  try {
    const dismissed = await getDismissedCvKeys(userId);
    const prompt = buildPlannerPrompt(resumeText);
    const items = parsePlan(await generateJsonText(prompt.system, prompt.user, options), dismissed);
    if (items.length === 0) throw new Error("Planner returned no usable items");
    const subjectId = await ensureCvSubject(userId);
    const status = statusFor(items) === "done" ? "done" : "planned";
    await savePlan(userId, { status, resumeHash, subjectId, items });
    return status;
  } catch (err) {
    // Budget reached mid-request: let the route answer 503 and keep the CV re-plannable.
    if (err instanceof AiBudgetError) throw err;
    logError(SCOPE, err, { userId, step: "plan", resumeLength: resumeText.length });
    await savePlan(userId, { status: "plan_failed", resumeHash, items: [] });
    return "plan_failed";
  }
}

/**
 * Writes notes for up to BATCH_SIZE pending items and inserts their topics.
 * Items that already exist or are tombstoned are skipped without an LLM call.
 * A `partial` plan is resumed by re-queueing its failed items first.
 * With a deadline the topics share its time: the first always starts, later
 * ones stay pending when too little is left.
 */
export async function runBatch(
  userId: string,
  { deadlineAt }: Pick<AiCallOptions, "deadlineAt"> = {}
): Promise<GenerationStatus | null> {
  const state = await getState(userId);
  const generation = state?.generation;
  if (!generation) return null;

  let items: CvPlanItem[] = generation.items.map((i) =>
    generation.status === "partial" && i.status === "failed" ? { ...i, status: "pending" } : { ...i }
  );

  const [dismissed, existing, subjectId] = await Promise.all([
    getDismissedCvKeys(userId),
    listCvTopics(userId),
    ensureCvSubject(userId),
  ]);
  const existingKeys = new Set(existing.map((t) => t.cvKey));
  const dismissedSet = new Set(dismissed);

  items = items.map((i) =>
    i.status === "pending" && (dismissedSet.has(i.cvKey) || existingKeys.has(i.cvKey))
      ? { ...i, status: "skipped" }
      : i
  );

  const batch = items.filter((i) => i.status === "pending").slice(0, BATCH_SIZE);
  const setItem = (key: string, patch: Partial<CvPlanItem>) => {
    items = items.map((i) => (i.cvKey === key ? { ...i, ...patch } : i));
  };
  let insertedAny = false;

  // Persist each topic as soon as its notes are ready, so a timeout
  // mid-batch loses at most the item in flight.
  for (const item of batch) {
    const left = deadlineAt === undefined ? Infinity : deadlineAt - Date.now();
    if (item !== batch[0] && left < MIN_TOPIC_START_MS) break;
    // The backup keeps at least a third of the time left.
    const options: AiCallOptions =
      deadlineAt === undefined ? {} : { deadlineAt, primaryMs: Math.min(AI_PRIMARY_MS, (left * 2) / 3) };
    let html: string;
    try {
      const prompt = buildNotesPrompt(item);
      const notes = parseNotes(await generateJsonText(prompt.system, prompt.user, options));
      html = notesToHtml(notes);
      if (!html) throw new Error("No usable notes");
    } catch (err) {
      if (err instanceof AiBudgetError) throw err;
      logError(SCOPE, err, { userId, step: "notes", kind: item.kind });
      setItem(item.cvKey, { status: "failed" });
      continue;
    }
    try {
      const result = await insertCvTopic(userId, subjectId, { title: item.title, cvKey: item.cvKey, html }, dismissed);
      if (result.status === "inserted") {
        insertedAny = true;
        setItem(item.cvKey, { status: "done", topicId: result.topicId });
      } else {
        setItem(item.cvKey, { status: "skipped" });
      }
    } catch (err) {
      logError(SCOPE, err, { userId, step: "insert", kind: item.kind });
      setItem(item.cvKey, { status: "failed" });
    }
  }

  if (insertedAny) scheduleUserContentReindex(userId);

  const status = statusFor(items);
  await updateGeneration(userId, { status, items, subjectId });
  return status;
}
