import crypto from "crypto";

export const DEFAULT_ROLE = "Software Engineer";

/** `{topic}` is replaced with the picked topic. */
export const QUESTION_TEMPLATES: readonly string[] = [
  "Explain {topic} as you would to a teammate who is new to it.",
  "What are the most common mistakes people make with {topic}, and how do you avoid them?",
  "Describe a situation where {topic} mattered in a project. What did you do and what was the outcome?",
  "What trade-offs would you weigh when deciding how to use {topic}?",
  "How would you debug a problem related to {topic}? Walk through your steps.",
  "What are the key concepts of {topic} that an interviewer would expect you to know?",
];

const GENERAL_POOL = [
  "Data structures",
  "REST APIs",
  "Databases",
  "Testing",
  "System design",
  "Git",
];

const ROLE_POOLS: { match: RegExp; topics: string[] }[] = [
  {
    match: /front[\s-]?end|ui\b|react|web developer/i,
    topics: ["JavaScript closures", "React rendering", "CSS layout", "Browser performance", "Accessibility", "State management"],
  },
  {
    match: /back[\s-]?end|api|server/i,
    topics: ["REST API design", "Database indexing", "Caching", "Authentication", "Message queues", "Concurrency"],
  },
  {
    match: /data (scientist|analyst|engineer)|machine learning|ml\b/i,
    topics: ["SQL joins", "Data cleaning", "Model evaluation", "Overfitting", "Data pipelines", "Statistics basics"],
  },
  {
    match: /dev\s?ops|sre|site reliability|cloud/i,
    topics: ["CI/CD pipelines", "Containers", "Monitoring and alerting", "Infrastructure as code", "Incident response", "Load balancing"],
  },
];

export function rolePool(role: string | null | undefined): string[] {
  const r = (role || "").trim() || DEFAULT_ROLE;
  for (const p of ROLE_POOLS) if (p.match.test(r)) return p.topics;
  return GENERAL_POOL;
}

export interface PickInput {
  userId: string;
  /** IST day key. */
  day: string;
  /** CV topic titles; preferred when non-empty. */
  cvTopics: string[];
  /** The user's own topic titles. */
  topics: string[];
  role?: string | null;
}

function cleanTitles(titles: string[]): string[] {
  const seen = new Set<string>();
  for (const t of titles) {
    const v = String(t ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
    if (v) seen.add(v);
  }
  return Array.from(seen).sort();
}

/** Deterministic for (userId, day, pool): same inputs always give the same question. */
export function pickDailyQuestion(input: PickInput): { topic: string; question: string } {
  let pool = cleanTitles(input.cvTopics);
  if (!pool.length) pool = cleanTitles(input.topics);
  if (!pool.length) pool = cleanTitles(rolePool(input.role));
  const hash = crypto.createHash("sha256").update(`${input.userId}:${input.day}`).digest();
  const topic = pool[hash.readUInt32BE(0) % pool.length];
  const template = QUESTION_TEMPLATES[hash.readUInt32BE(4) % QUESTION_TEMPLATES.length];
  return { topic, question: template.replace("{topic}", topic) };
}
