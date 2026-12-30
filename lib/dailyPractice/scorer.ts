import type { AiCallOptions } from "@/lib/ai/deadline";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { DEFAULT_ROLE } from "./questions";

export interface PracticeScore {
  score: number;
  feedback: string;
}

const MAX_FEEDBACK_LENGTH = 600;

/** Scores one answer via the existing interview feedback path (one answered turn, final evaluation). */
export async function scorePracticeAnswer(
  input: { question: string; answer: string; topic: string; role?: string | null },
  options: AiCallOptions = {}
): Promise<PracticeScore> {
  const result = await generateInterviewTurn(
    {
      resumeText: "",
      skills: [input.topic],
      role: input.role || DEFAULT_ROLE,
      difficulty: "medium",
      turns: [{ question: input.question, answer: input.answer }],
    },
    true,
    options
  );
  if (result.type !== "feedback") throw new Error("Unexpected scoring response");
  const score = Math.round(result.score);
  if (!Number.isFinite(score) || score < 1 || score > 10) throw new Error("Invalid score from scorer");
  const parts = [result.summary, ...result.improvements.slice(0, 2).map((i) => `Improve: ${i}`)].filter(Boolean);
  return { score, feedback: parts.join(" ").slice(0, MAX_FEEDBACK_LENGTH) };
}
