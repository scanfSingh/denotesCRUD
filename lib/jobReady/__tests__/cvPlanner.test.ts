/** @jest-environment node */
import {
  buildNotesPrompt,
  buildPlannerPrompt,
  escapeHtml,
  notesToHtml,
  parseNotes,
  parsePlan,
  sha256Hex,
} from "../cvPlanner";

describe("parsePlan", () => {
  it("caps at 12, dedupes by cvKey and drops empty titles", () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ title: `Skill ${i}`, kind: "skill" }));
    items.splice(1, 0, { title: "  skill 0  ", kind: "skill" }, { title: "   ", kind: "skill" });
    const plan = parsePlan(JSON.stringify({ items }));
    expect(plan).toHaveLength(12);
    expect(plan.filter((p) => p.cvKey === "skill 0")).toHaveLength(1);
    expect(plan.every((p) => p.title.trim() && p.status === "pending")).toBe(true);
  });

  it("defaults a bad kind to skill, accepts a bare array and fenced JSON", () => {
    const plan = parsePlan('```json\n[{"title":"React","kind":"wizard"},{"title":"AWS","kind":"technology"}]\n```');
    expect(plan.map((p) => [p.cvKey, p.kind])).toEqual([
      ["react", "skill"],
      ["aws", "technology"],
    ]);
  });

  it("returns an empty plan for invalid output and strips markup from titles", () => {
    expect(parsePlan("not json")).toEqual([]);
    expect(parsePlan('{"items":[{"title":"<b>Go</b>"}]}')[0].title).toBe("Go");
  });

  it("marks tombstoned keys as skipped and still adds the others", () => {
    const plan = parsePlan('{"items":[{"title":"React"},{"title":"Go"}]}', ["react"]);
    expect(plan.find((p) => p.cvKey === "react")?.status).toBe("skipped");
    expect(plan.find((p) => p.cvKey === "go")?.status).toBe("pending");
  });
});

describe("notes", () => {
  it("parseNotes clamps bullets and total length", () => {
    const bullets = Array.from({ length: 10 }, (_, i) => `Bullet ${i} ${"x".repeat(200)}`);
    const notes = parseNotes(JSON.stringify({ summary: "S", bullets }));
    expect(notes.bullets.length).toBeLessThanOrEqual(6);
    const total = notes.summary.length + notes.bullets.reduce((n, b) => n + b.length, 0);
    expect(total).toBeLessThanOrEqual(900);
  });

  it("parseNotes returns no bullets for unusable output", () => {
    expect(parseNotes("oops")).toEqual({ summary: "", bullets: [] });
  });

  it("notesToHtml escapes model text and only emits p/ul/li", () => {
    const html = notesToHtml({ summary: "<script>alert(1)</script> & co", bullets: ['"quoted" <img src=x onerror=1>'] });
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;");
    const tags = Array.from(html.matchAll(/<\/?([a-z]+)/g)).map((m) => m[1]);
    expect(new Set(tags)).toEqual(new Set(["p", "ul", "li"]));
  });

  it("notesToHtml is empty when there is nothing to render", () => {
    expect(notesToHtml({ summary: "", bullets: [] })).toBe("");
  });
});

describe("prompts and helpers", () => {
  it("planner prompt asks to omit personal identifiers and caps CV length", () => {
    const p = buildPlannerPrompt("a".repeat(30000));
    expect(p.system).toMatch(/personal identifiers/i);
    expect(p.user.length).toBeLessThan(21000);
  });

  it("notes prompt mentions the topic", () => {
    expect(buildNotesPrompt({ title: "React", kind: "skill" }).user).toContain("React");
  });

  it("escapeHtml and sha256Hex are deterministic", () => {
    expect(escapeHtml(`<&>"'`)).toBe("&lt;&amp;&gt;&quot;&#39;");
    expect(sha256Hex("a")).toBe(sha256Hex("a"));
    expect(sha256Hex("a")).not.toBe(sha256Hex("b"));
  });
});
