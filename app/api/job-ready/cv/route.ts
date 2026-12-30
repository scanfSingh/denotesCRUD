import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { interviewConfig } from "@/lib/interview/config";
import { parseResumeFile } from "@/lib/interview/resumeParser";
import { saveUserResume } from "@/lib/interview/resumeStore";
import { sha256Hex } from "@/lib/jobReady/cvPlanner";
import { planCv } from "@/lib/jobReady/generation";
import { startUpload } from "@/lib/jobReady/stateStore";
import { isAiConfigured, isJobReadyEnabled, loadJobReadyView } from "@/lib/jobReady/view";
import { logError } from "@/lib/logger";
import { trackEvent } from "@/lib/analytics/events";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { aiLimitResponse } from "@/lib/aiLimits/response";
import { AiBudgetError } from "@/lib/ai/budget";
import { aiDeadline } from "@/lib/ai/deadline";
import { aiBudgetResponse } from "@/lib/ai/budgetResponse";

export const runtime = "nodejs";
export const maxDuration = 60;

type CvKind = "pdf" | "docx";

function detectKind(name: string, type: string): CvKind | null {
  const n = name.toLowerCase();
  const t = type.toLowerCase();
  if (n.endsWith(".pdf") || t === "application/pdf") return "pdf";
  if (n.endsWith(".docx") || t.includes("wordprocessingml")) return "docx";
  return null;
}

/** Magic bytes: `%PDF-` for PDF, `PK` (zip) for DOCX. */
function magicMatches(kind: CvKind, bytes: Uint8Array): boolean {
  if (kind === "pdf") return [0x25, 0x50, 0x44, 0x46, 0x2d].every((b, i) => bytes[i] === b);
  return bytes[0] === 0x50 && bytes[1] === 0x4b;
}

/**
 * POST /api/job-ready/cv
 * multipart/form-data: file (PDF or DOCX, <= INTERVIEW_MAX_RESUME_BYTES).
 * Validates, parses, stores the extracted text only (never the file), then
 * plans the topics with one LLM call. The CV stays saved even if planning
 * fails. Never logs CV text or file names.
 */
export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  let logUserId: string | null = null;
  try {
    const session = await auth();
    const userId = (session?.user?.id as string) || null;
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    logUserId = userId;
    if (!isJobReadyEnabled()) return NextResponse.json({ error: "Disabled" }, { status: 404 });

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file || typeof file.arrayBuffer !== "function") {
      return NextResponse.json({ error: "Choose a PDF or DOCX file to upload." }, { status: 400 });
    }

    const maxBytes = interviewConfig.maxResumeBytes;
    if (file.size > maxBytes) {
      return NextResponse.json(
        { error: `That file is too large (max ${Math.round(maxBytes / 1024 / 1024)} MB).` },
        { status: 400 }
      );
    }
    const kind = detectKind(file.name || "", file.type || "");
    if (!kind) {
      return NextResponse.json({ error: "Only PDF or DOCX files are supported." }, { status: 400 });
    }
    const head = new Uint8Array((await file.arrayBuffer()).slice(0, 8));
    if (!magicMatches(kind, head)) {
      return NextResponse.json(
        { error: "That file doesn't look like a valid PDF or DOCX. Please check it and try again." },
        { status: 400 }
      );
    }

    const limit = await startUpload(userId);
    if (!limit.ok) {
      const error =
        limit.reason === "cooldown"
          ? `Please wait ${limit.retryAfterSeconds ?? 30} seconds before uploading again.`
          : "You've reached today's CV upload limit. Please try again tomorrow.";
      return NextResponse.json({ error }, { status: 429 });
    }

    let text: string;
    try {
      text = (await parseResumeFile(file)).text;
    } catch (parseError) {
      logError("api/job-ready/cv", parseError, { userId, status: 400, step: "parse" });
      return NextResponse.json(
        { error: "We couldn't read any text from that file. Is it a scanned image?" },
        { status: 400 }
      );
    }

    const resumeHash = sha256Hex(text);
    await saveUserResume(userId, {
      resumeText: text,
      resumeFileName: file.name,
      sizeBytes: file.size,
      contentHash: resumeHash,
      source: "home",
    });
    void trackEvent(userId, "cv_uploaded");

    if (!isAiConfigured()) {
      return NextResponse.json(
        { error: "AI isn't configured on this deployment. Your CV is saved.", view: await loadJobReadyView(userId) },
        { status: 503 }
      );
    }

    await enforceAiUse(userId, "cv");
    await planCv(userId, text, resumeHash, { deadlineAt: aiDeadline(startedAt) });
    revalidatePath("/topics");
    return NextResponse.json({ view: await loadJobReadyView(userId) });
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitResponse(error);
    if (error instanceof AiBudgetError) return aiBudgetResponse(error);
    logError("api/job-ready/cv", error, { userId: logUserId, status: 500 });
    return NextResponse.json({ error: "Something went wrong saving your CV." }, { status: 500 });
  }
}
