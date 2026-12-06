import { containsWholePhrase, normalizeTopicKey } from "@/lib/interview/progress";
import type { ExtractedJd, GapSkill, MatchedSkill } from "./types";

export interface MatchInputTopic {
  title: string;
}

export interface MatchCvTopic extends MatchInputTopic {
  /** Average interview score for this CV topic, null when never practised. */
  averageScore: number | null;
}

function titlesMatch(skillKey: string, titleKey: string): boolean {
  if (!skillKey || !titleKey) return false;
  return skillKey === titleKey || containsWholePhrase(titleKey, skillKey) || containsWholePhrase(skillKey, titleKey);
}

/**
 * Pure matching. A skill is matched when a CV topic or user topic title matches it
 * as a whole phrase. A skill matching only a CV topic whose average score is below
 * the threshold is a "weak" gap; otherwise unmatched skills are "missing" gaps.
 */
export function computeMatch(
  extracted: Pick<ExtractedJd, "requiredSkills">,
  cvTopics: MatchCvTopic[],
  topics: MatchInputTopic[],
  threshold: number
): { matched: MatchedSkill[]; gaps: GapSkill[] } {
  const matched: MatchedSkill[] = [];
  const gaps: GapSkill[] = [];
  const cv = cvTopics.map((t) => ({ key: normalizeTopicKey(t.title), averageScore: t.averageScore }));
  const own = topics.map((t) => normalizeTopicKey(t.title));

  for (const skill of extracted.requiredSkills) {
    const key = normalizeTopicKey(skill);
    const cvHit = cv.find((t) => titlesMatch(key, t.key));
    if (cvHit) {
      if (cvHit.averageScore !== null && cvHit.averageScore < threshold) {
        gaps.push({ skill, reason: "weak", averageScore: Math.round(cvHit.averageScore * 10) / 10 });
      } else {
        matched.push({ skill, source: "cv" });
      }
      continue;
    }
    if (own.some((t) => titlesMatch(key, t))) {
      matched.push({ skill, source: "topic" });
    } else {
      gaps.push({ skill, reason: "missing" });
    }
  }
  return { matched, gaps };
}
