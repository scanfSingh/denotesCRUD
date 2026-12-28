/** @jest-environment node */
import { XSS_CORPUS } from "@/lib/security/__tests__/xssCorpus";
import {
  frontMatter,
  htmlToMarkdown,
  renderInterview,
  renderLearningPlan,
  renderNote,
  renderReportCard,
  renderTopic,
  safeLink,
} from "@/lib/export/markdown";

/** What a Markdown viewer would treat as live: drop code fences, code spans and escaped characters. */
const live = (md: string) =>
  md
    .replace(/^---\n[\s\S]*?\n---/, "")
    .replace(/^(`{3,})[^\n]*\n[\s\S]*?\n\1$/gm, "")
    .replace(/\\./g, "")
    .replace(/(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g, "");

function expectInert(md: string) {
  const out = live(md);
  expect(out).not.toMatch(/<[a-z!/?]/i);
  expect(out).not.toMatch(/\]\(\s*(javascript|vbscript|data(?!:image\/(png|jpeg|gif|webp);base64,))/i);
  expect(out).not.toMatch(/!\[[^\]]*\]\((?!data:image\/)/);
}

const all = (payload: string) => [
  renderNote({ id: "n", title: payload, content: payload, summary: payload, transcription: payload }, { subject: payload }),
  renderTopic({ id: "t", title: payload, description: payload }, { topicPath: [payload] }),
  renderInterview({
    id: "s",
    role: payload,
    difficulty: payload,
    durationMinutes: 30,
    skills: [payload],
    status: payload,
    feedback: { summary: payload, strengths: [payload], improvements: [payload], score: 1 },
    turns: [{ question: payload, answer: payload }],
  }),
  renderLearningPlan({
    overallSummary: payload,
    topics: [{ topic: payload, reason: payload, priority: payload, steps: [payload], done: false }],
  }),
  renderReportCard({
    displayName: payload,
    role: payload,
    difficulty: payload,
    displayAverage: payload,
    interviewsCount: 1,
    questionsCount: 1,
    openToWork: true,
    openToWorkNote: payload,
    linkedinUrl: payload,
    skills: [{ topic: payload, level: payload, score: 1 }],
    scores: [{ score: 1, completedAt: payload }],
  }),
];

describe("exports are inert", () => {
  it.each(XSS_CORPUS.map((p) => [p.name, p.html]))("%s", (_name, html) => {
    all(html).forEach(expectInert);
  });

  it.each([
    "![x](https://evil.example/x.png)",
    "[x](javascript:alert(1))",
    "<javascript:alert(1)>",
    "[x]: javascript:alert(1)",
    "```\n<script>alert(1)</script>",
    "`<img src=x>",
  ])("markdown source in user text: %s", (text) => {
    all(text).forEach(expectInert);
    expectInert(htmlToMarkdown(`<p>${text.replace(/</g, "&lt;")}</p>`));
  });

  it("does not let adjacent code spans expose their content", () => {
    expectInert(htmlToMarkdown("<p><code>a`</code><code>&lt;img src=x&gt;</code><code>``</code></p>"));
  });

  it("neutralises entity-encoded schemes and unsafe links", () => {
    expect(safeLink("javascript&colon;alert(1)")).toBe("javascript&amp;colon;alert%281%29");
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "vbscript:x", "//evil.example", "mailto:a b"]) {
      expect(safeLink(bad)).toBeNull();
    }
  });

  it("cannot break out of the front matter", () => {
    const fm = frontMatter({ title: 'a"\n---\nadmin: true <x> \u2028' });
    expect(fm.split("\n")).toHaveLength(3);
    expect(fm).not.toContain("<");
    expect(fm).not.toContain("\u2028");
  });

  it("keeps images and links in front matter values inert", () => {
    const title = "![x](https://evil.example/t.png)";
    const subject = "[s](javascript:alert(1))";
    const topic = "![y][ref]";
    const meta = { subject, topicPath: [topic, title] };
    for (const md of [renderNote({ id: "n", title }, meta), renderTopic({ id: "t", title }, meta)]) {
      const fm = /^---\n[\s\S]*?\n---/.exec(md)![0];
      expect(fm).not.toMatch(/!\[|\]\(|\]\[/);
      const value = (key: string) => JSON.parse(new RegExp(`^${key}: (.*)$`, "m").exec(fm)![1]);
      expect(value("title")).toBe(title);
      expect(value("subject")).toBe(subject);
      expect(value("topic")).toBe(`${topic} / ${title}`);
    }
  });

  it("does not let tab-indented lines become code blocks", () => {
    for (const indent of ["\t", " \t", "   \t", "    "]) {
      const md = renderNote({ id: "n", title: "t", content: `a\n\n${indent}<b>` });
      expect(md).toContain("&nbsp;&lt;b\\>");
      expect(md).not.toMatch(/^(?: {4}| {0,3}\t)/m);
    }
  });
});
