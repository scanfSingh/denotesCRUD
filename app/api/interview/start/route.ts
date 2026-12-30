import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { parseResumeFile, type ParsedResume } from "@/lib/interview/resumeParser";
import { generateInterviewTurn, type InterviewResult } from "@/lib/interview/generator";
import { createInterviewSession, type InterviewDurationMinutes } from "@/lib/interview/store";
import { getUserResume, saveUserResume } from "@/lib/interview/resumeStore";
import { trackEvent } from "@/lib/analytics/events";
import { interviewConfig } from "@/lib/interview/config";
import { isInterviewFeedbackEnabled } from "@/lib/jobReady/gates";
import { listCvTopicsForMatching } from "@/lib/jobReady/cvTopicStore";
import { logError } from "@/lib/logger";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { aiLimitResponse } from "@/lib/aiLimits/response";
import { AiBudgetError } from "@/lib/ai/budget";
import { aiDeadline } from "@/lib/ai/deadline";
import { INTERVIEW_START_FAILED, INTERVIEW_START_FAILED_CV_SAVED } from "@/lib/ai/messages";
import { aiBudgetResponse } from "@/lib/ai/budgetResponse";
import { featureGateResponse } from "@/lib/featureGate";
import { MESSAGES } from "@/lib/interview/messages";
import {
  MAX_ROLE_CHARS,
  MAX_SKILLS_CHARS,
  ROLE_REQUIRED,
  ROLE_TOO_LONG,
  SKILLS_TOO_LONG,
} from "@/lib/interview/setupPrefill";
import { isRoundsPracticeEnabled } from "@/lib/interview/roundsFlag";
import { parseAdaptive, parseMode, parseRound, DEFAULT_MODE, DEFAULT_ROUND } from "@/lib/interview/rounds";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_CV_TOPIC_TITLES = 12;
const VALID_DURATIONS: InterviewDurationMinutes[] = [30, 60, 90];

/**
 * POST /api/interview/start
 * multipart/form-data: resume (File, optional), skills (comma-separated
 * string), role (string, required), difficulty ("easy" | "medium" | "hard"),
 * duration ("30" | "60" | "90", minutes), and with interview.roundsPractice
 * on: round ("technical" | "behavioral" | "system-design" | "hr"),
 * mode ("practice" | "real"), adaptive ("true" | "false"). Unknown values
 * fall back to technical / real / false; with the flag off they are ignored.
 * Without a role the reply is 400 ROLE_REQUIRED; a role or skills entry over its
 * limit gets 400 ROLE_TOO_LONG or SKILLS_TOO_LONG. Nothing is saved or counted then.
 *
 * A plain route rather than a server action because it needs to accept
 * a file upload - parses the resume, kicks off the interview with the
 * LLM for the first question, and persists the new session.
 *
 * The resume file is optional: when provided it's parsed and saved as
 * the user's current resume (replacing whatever was there before), so
 * the next interview can reuse it without asking again; when omitted,
 * the previously saved resume is used instead.
 *
 * With jobReady.interviewFeedback on, the user's CV topic titles (max 12)
 * are stored on the session and used as the preferred topic labels; they
 * also seed `skills` when the user typed none and chose no file.
 */
export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  try {
    const session = await auth();
    const userId = (session?.user?.id as string) || null;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const switchedOff = await featureGateResponse("interview.enabled");
    if (switchedOff) return switchedOff;

    if (!interviewConfig.gemini.apiKey && !interviewConfig.groq.apiKey) {
      return NextResponse.json(
        { error: "Mock interview isn't configured on this deployment yet." },
        { status: 503 }
      );
    }

    const formData = await request.formData();
    const roleRaw = formData.get("role");
    const role = typeof roleRaw === "string" ? roleRaw.trim() : "";
    if (!role) {
      return NextResponse.json({ error: MESSAGES.roleRequired, code: ROLE_REQUIRED }, { status: 400 });
    }
    if (role.length > MAX_ROLE_CHARS) {
      return NextResponse.json({ error: MESSAGES.roleTooLong, code: ROLE_TOO_LONG }, { status: 400 });
    }
    const skillsRaw = (formData.get("skills") as string) || "";
    if (skillsRaw.trim().length > MAX_SKILLS_CHARS) {
      return NextResponse.json({ error: MESSAGES.skillsTooLong, code: SKILLS_TOO_LONG }, { status: 400 });
    }
    const resumeFile = formData.get("resume") as File | null;
    const difficultyRaw = ((formData.get("difficulty") as string) || "medium").trim();
    const difficulty = (["easy", "medium", "hard"].includes(difficultyRaw) ? difficultyRaw : "medium") as
      | "easy"
      | "medium"
      | "hard";
    const durationParsed = Number(formData.get("duration"));
    const durationMinutes: InterviewDurationMinutes = VALID_DURATIONS.includes(
      durationParsed as InterviewDurationMinutes
    )
      ? (durationParsed as InterviewDurationMinutes)
      : 30;

    const roundsOn = await isRoundsPracticeEnabled();
    const round = roundsOn ? parseRound(formData.get("round")) : DEFAULT_ROUND;
    const mode = roundsOn ? parseMode(formData.get("mode")) : DEFAULT_MODE;
    const adaptive = roundsOn ? parseAdaptive(formData.get("adaptive")) : false;

    let resumeText: string;
    let resumeFileName: string;
    const resumeSource: "saved" | "upload" = resumeFile ? "upload" : "saved";

    if (resumeFile) {
      if (resumeFile.size > interviewConfig.maxResumeBytes) {
        return NextResponse.json(
          { error: `Resume file is too large (max ${Math.round(interviewConfig.maxResumeBytes / 1024 / 1024)}MB)` },
          { status: 400 }
        );
      }
      let parsed: ParsedResume;
      try {
        parsed = await parseResumeFile(resumeFile);
      } catch (error) {
        logError("api/interview/start", error, { status: 400, step: "parse" });
        const message = error instanceof Error ? error.message : "We couldn't read that file.";
        return NextResponse.json({ error: message }, { status: 400 });
      }
      resumeText = parsed.text;
      resumeFileName = resumeFile.name;
      // Save as the user's current resume so future interviews (and the
      // "resume on file" display) don't need a re-upload.
      await saveUserResume(userId, { resumeText, resumeFileName, source: "interview" });
      void trackEvent(userId, "cv_uploaded");
    } else {
      const stored = await getUserResume(userId);
      if (!stored) {
        return NextResponse.json({ error: "Upload a resume file (PDF or DOCX)" }, { status: 400 });
      }
      resumeText = stored.resumeText;
      resumeFileName = stored.resumeFileName;
    }

    const typedSkills = skillsRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    const withCvTopics = isInterviewFeedbackEnabled();
    const cvTopicTitles = withCvTopics
      ? (await listCvTopicsForMatching(userId))
          .map((t) => t.title)
          .filter(Boolean)
          .slice(0, MAX_CV_TOPIC_TITLES)
      : [];
    // Typed skills win; titles seed skills only with no typed skills and no file.
    const skills =
      typedSkills.length === 0 && !resumeFile && cvTopicTitles.length > 0 ? cvTopicTitles : typedSkills;

    await enforceAiUse(userId, "interview");

    let firstTurn: InterviewResult;
    try {
      firstTurn = await generateInterviewTurn(
        {
          resumeText,
          skills,
          role,
          difficulty,
          turns: [],
          ...(roundsOn ? { round, mode, adaptive } : {}),
          ...(cvTopicTitles.length > 0 ? { cvTopics: cvTopicTitles } : {}),
        },
        false,
        { deadlineAt: aiDeadline(startedAt) }
      );
    } catch (error) {
      if (error instanceof AiLimitError || error instanceof AiBudgetError) throw error;
      // The CV is stored by now, either from this upload or from before.
      logError("api/interview/start", error, { status: 503, step: "first-question" });
      return NextResponse.json({ error: INTERVIEW_START_FAILED_CV_SAVED }, { status: 503 });
    }
    const firstQuestion =
      firstTurn.type === "question"
        ? firstTurn.question
        : "Let's start - tell me a bit about your background and what you're looking for in this role.";

    const doc = await createInterviewSession({
      userId,
      resumeText,
      resumeFileName,
      skills,
      role,
      difficulty,
      durationMinutes,
      firstQuestion,
      ...(roundsOn ? { round, mode, adaptive } : {}),
      ...(cvTopicTitles.length > 0 ? { cvTopicTitles } : {}),
    });

    return NextResponse.json({
      sessionId: doc._id.toString(),
      question: firstQuestion,
      durationMinutes: doc.durationMinutes,
      startedAt: doc.createdAt.toISOString(),
      resumeFileName,
      ...(roundsOn ? { round, mode, adaptive, level: difficulty } : {}),
      ...(withCvTopics ? { resumeSource, cvTopicCount: cvTopicTitles.length } : {}),
    });
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitResponse(error);
    if (error instanceof AiBudgetError) return aiBudgetResponse(error);
    logError("api/interview/start", error, { status: 503 });
    return NextResponse.json({ error: INTERVIEW_START_FAILED }, { status: 503 });
  }
}
