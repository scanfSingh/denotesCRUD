export const SENTINEL = {
  email: "secret.person@example.com",
  userId: "64b7f0c2a1b2c3d4e5f60718",
  answer: "SECRET-ANSWER-TEXT",
  question: "SECRET-QUESTION-TEXT",
};

export const card = (over: Record<string, unknown> = {}) => ({
  slug: "ada-l-abcdefghi",
  displayName: "Ada L.",
  nameFormat: "first-last-initial",
  role: "Backend Engineer",
  difficulty: "Medium",
  displayAverage: "8.6",
  scores: [8, 8.2, 8.5, 9, 9.3].map((score, i) => ({ score, completedAt: `2026-01-0${i + 1}T00:00:00.000Z` })),
  skills: [
    { topic: "React", level: "Expert", score: 9.4 },
    { topic: "SQL", level: "Strong", score: 8.2 },
    { topic: "Docker", level: "Good", score: 7.1 },
  ],
  interviewsCount: 7,
  questionsCount: 35,
  improving: false,
  openToWork: false,
  verifiedAt: "2026-02-01T00:00:00.000Z",
  updatedAt: new Date("2026-02-02T00:00:00.000Z"),
  ...over,
});
