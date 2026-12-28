/** ZIP layout of "Download all my data". */
import type { AllData } from "./data";
import { renderInterview, renderLearningPlan, renderReportCard, isoDate } from "./markdown";
import { libraryEntries, safeName, uniqueName, type ZipEntry } from "./paths";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

export function allDataEntries(data: AllData): ZipEntry[] {
  const entries = libraryEntries(data.library, "notes/");
  const used = new Set<string>();
  for (const s of data.interviews) {
    const name = safeName(`${isoDate(s.createdAt)?.slice(0, 10) ?? "undated"} ${s.role}`);
    entries.push({ path: `interviews/${uniqueName(used, name, ".md")}`, content: renderInterview(s) });
  }
  if (data.learningPlan) entries.push({ path: "learning-plan.md", content: renderLearningPlan(data.learningPlan) });
  if (data.reportCard) entries.push({ path: "report-card.md", content: renderReportCard(data.reportCard) });
  if (data.resumeText) entries.push({ path: "resume.txt", content: data.resumeText });
  entries.push(
    { path: "data/tasks.json", content: json(data.tasks) },
    { path: "data/daily-practice.json", content: json(data.dailyPractice) },
    { path: "data/answer-scores.json", content: json(data.answerScores) },
    { path: "data/job-match.json", content: json(data.jobMatch) },
    { path: "data/chat-history.json", content: json(data.chatHistory) },
    { path: "data/profile.json", content: json(data.profile) }
  );
  return entries;
}
