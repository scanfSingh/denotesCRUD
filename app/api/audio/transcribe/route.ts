import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { logError } from "@/lib/logger";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { aiLimitResponse } from "@/lib/aiLimits/response";
import { AiBudgetError } from "@/lib/ai/budget";
import { aiDeadline } from "@/lib/ai/deadline";
import { aiBudgetResponse } from "@/lib/ai/budgetResponse";
import { recordTranscriptionSpend } from "@/lib/ai/spend";
import { getOpenAIClient } from "@/lib/audio/openaiClient";
import { MAX_AUDIO_BYTES, MAX_AUDIO_SECONDS } from "@/lib/audio/limits";
import { transcribeAudio } from "@/lib/audio/transcribe";

export const maxDuration = 60;

const tooLarge = () =>
  NextResponse.json({ error: "Audio file is too large" }, { status: 413 });

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const client = getOpenAIClient();
    if (!client) {
      return NextResponse.json({ error: "Transcription is not configured" }, { status: 503 });
    }

    // Reject oversized bodies before parsing them.
    const declared = Number(request.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_AUDIO_BYTES) return tooLarge();

    const formData = await request.formData();
    const audioFile = formData.get("audio") as File | null;
    if (!audioFile || typeof audioFile === "string") {
      return NextResponse.json({ error: "No audio file provided" }, { status: 400 });
    }
    if (audioFile.size === 0) {
      return NextResponse.json({ error: "Audio file is empty" }, { status: 400 });
    }
    if (audioFile.size > MAX_AUDIO_BYTES) return tooLarge();

    const durationRaw = formData.get("durationSeconds");
    let durationSeconds: number | undefined;
    if (durationRaw !== null && durationRaw !== "") {
      const duration = Number(durationRaw);
      durationSeconds = duration;
      if (!Number.isFinite(duration) || duration < 0) {
        return NextResponse.json({ error: "Invalid durationSeconds" }, { status: 400 });
      }
      if (duration > MAX_AUDIO_SECONDS) return tooLarge();
    }

    await enforceAiUse(String(session.user?.id ?? ""), "audio");

    const buffer = Buffer.from(await audioFile.arrayBuffer());
    const { text: transcription, model } = await transcribeAudio(
      client,
      buffer,
      "audio.webm",
      audioFile.type || "audio/webm",
      { deadlineAt: aiDeadline(startedAt) }
    );

    await recordTranscriptionSpend({ model, durationSeconds, bytes: audioFile.size });

    if (!transcription) {
      return NextResponse.json({ error: "No speech detected" }, { status: 422 });
    }

    return NextResponse.json({ transcription });
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitResponse(error);
    if (error instanceof AiBudgetError) return aiBudgetResponse(error);
    // Log status only; upstream messages can echo key fragments, so drop them.
    const status = (error as { status?: unknown })?.status;
    logError("api/audio/transcribe", new Error("Transcription failed"), {
      status: 500,
      upstreamStatus: typeof status === "number" ? status : undefined,
    });
    return NextResponse.json({ error: "Failed to transcribe audio" }, { status: 500 });
  }
}
