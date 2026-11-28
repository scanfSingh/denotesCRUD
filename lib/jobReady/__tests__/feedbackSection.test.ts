import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import Image from "@tiptap/extension-image";
import { sha256Hex } from "../cvPlanner";
import {
  MAX_ANSWERS_PER_BLOCK,
  MAX_FEEDBACK_SESSIONS,
  buildFeedbackBlock,
  feedbackRef,
  isCvTopicUnedited,
  stripInterviewFeedback,
  trimFeedbackBlocks,
  upsertFeedbackBlock,
} from "../feedbackSection";

const ORIGINAL = "<p>React is a UI library.</p><ul><li><p>Hooks</p></li></ul>";
const sid = (n: number) => `507f1f77bcf86cd7${String(n).padStart(8, "0").replace(/\d/g, (d) => "abcdef0123"[Number(d)])}`;
const DATE = new Date("2026-11-28T10:00:00Z");

function block(
  n: number,
  answers: { score: number; feedback?: string; tip?: string }[] = [
    { score: 4, feedback: "Missed hooks rules", tip: "Review useEffect" },
  ]
) {
  const b = buildFeedbackBlock({ sessionId: sid(n), date: DATE, answers });
  if (!b) throw new Error("expected a block");
  return b;
}

describe("buildFeedbackBlock", () => {
  it("has a dated heading with the ref, an average line and feedback/tip items", () => {
    const b = block(1, [
      { score: 4, feedback: "Missed hooks rules", tip: "Review useEffect" },
      { score: 7 },
    ]);
    expect(b.ref).toBe(feedbackRef(sid(1)));
    expect(b.html).toContain(`<h3>Mock interview, 28 Nov 2026 (ref ${b.ref})</h3>`);
    expect(b.html).toContain("<p>Average score 5.5/10 across 2 answers.</p>");
    expect(b.html).toContain("<li><p>Feedback: Missed hooks rules</p></li>");
    expect(b.html).toContain("<li><p>Tip: Review useEffect</p></li>");
  });

  it("uses the singular for one answer", () => {
    expect(block(1).html).toContain("across 1 answer.");
  });

  it("holds at most 3 answers, lowest scores first", () => {
    const answers = [9, 2, 8, 3, 1].map((score) => ({ score, feedback: `f${score}` }));
    const b = block(1, answers);
    expect(b.html).toContain("f1");
    expect(b.html).toContain("f2");
    expect(b.html).toContain("f3");
    expect(b.html).not.toContain("f8");
    expect(b.html).not.toContain("f9");
    expect(b.html.match(/<li>/g)).toHaveLength(MAX_ANSWERS_PER_BLOCK);
    expect(b.html.indexOf("f1")).toBeLessThan(b.html.indexOf("f2"));
    // average is over every answer of the topic in the session
    expect(b.html).toContain("Average score 4.6/10 across 5 answers.");
  });

  it("returns null when no answer has feedback or tip text, or the session id has no ref", () => {
    expect(buildFeedbackBlock({ sessionId: sid(1), date: DATE, answers: [{ score: 5 }] })).toBeNull();
    expect(buildFeedbackBlock({ sessionId: sid(1), date: DATE, answers: [] })).toBeNull();
    expect(buildFeedbackBlock({ sessionId: "nothex-session!", date: DATE, answers: [{ score: 5, tip: "x" }] })).toBeNull();
  });

  it("escapes model text and emits only the fixed tags", () => {
    const b = block(1, [
      { score: 3, feedback: `<script>alert("x")</script> & </li><li>`, tip: `<img src=x onerror=1> 'quote'` },
    ]);
    expect(b.html).not.toContain("<script");
    expect(b.html).not.toContain("<img");
    expect(b.html).toContain("&lt;script&gt;");
    expect(b.html).toContain("&amp;");
    expect(b.html).toContain("&quot;x&quot;");
    expect(b.html).toContain("&#39;quote&#39;");
    const tags = new Set((b.html.match(/<\/?[a-z0-9]+/g) ?? []).map((m) => m.replace(/[</]/g, "")));
    expect(Array.from(tags).sort()).toEqual(["h3", "li", "p", "ul"]);
  });

  it("clamps long strings", () => {
    const b = block(1, [{ score: 3, feedback: "x".repeat(1000), tip: "y".repeat(1000) }]);
    expect(b.html).toContain(`Feedback: ${"x".repeat(200)}</p>`);
    expect(b.html).toContain(`Tip: ${"y".repeat(200)}</p>`);
  });
});

describe("upsertFeedbackBlock", () => {
  it("creates the rule, heading and block at the end, leaving the description untouched", () => {
    const b = block(1);
    const out = upsertFeedbackBlock(ORIGINAL, b);
    expect(out.startsWith(ORIGINAL)).toBe(true);
    expect(out).toBe(`${ORIGINAL}<hr><h2>Interview feedback</h2>${b.html}`);
  });

  it("replaces the block for the same session and never duplicates", () => {
    const first = upsertFeedbackBlock(ORIGINAL, block(1));
    const updated = block(1, [{ score: 2, feedback: "New feedback", tip: "New tip" }]);
    const second = upsertFeedbackBlock(first, updated);
    expect(second.match(/\(ref /g)).toHaveLength(1);
    expect(second).toContain("New feedback");
    expect(second).not.toContain("Missed hooks rules");
    expect(upsertFeedbackBlock(second, updated)).toBe(second);
    expect(second.startsWith(ORIGINAL)).toBe(true);
  });

  it("adds a different session as a new block under the same heading", () => {
    const out = upsertFeedbackBlock(upsertFeedbackBlock(ORIGINAL, block(1)), block(2));
    expect(out.match(/<h2>Interview feedback<\/h2>/g)).toHaveLength(1);
    expect(out.match(/\(ref /g)).toHaveLength(2);
  });

  it("preserves a user paragraph typed after the section when replacing a block", () => {
    const withSection = upsertFeedbackBlock(ORIGINAL, block(1));
    const typed = `${withSection}<p>My own note after the feedback.</p>`;
    const out = upsertFeedbackBlock(typed, block(1, [{ score: 1, feedback: "Changed", tip: "T" }]));
    expect(out).toContain("<p>My own note after the feedback.</p>");
    expect(out).toContain("Changed");
    expect(out).not.toContain("Missed hooks rules");
    expect(out.startsWith(ORIGINAL)).toBe(true);
  });

  it("preserves user text before and between blocks", () => {
    const one = upsertFeedbackBlock(`${ORIGINAL}<p>Intro</p>`, block(1));
    const mid = one.replace("<h3>", "<p>Between</p><h3>").replace("</ul>", "</ul><p>Tail</p>");
    const out = upsertFeedbackBlock(mid, block(1, [{ score: 1, feedback: "Z", tip: "Q" }]));
    expect(out).toContain("<p>Between</p>");
    expect(out).toContain("<p>Tail</p>");
    expect(out).toContain("<p>Intro</p>");
  });

  it("recreates the heading when the user deleted it, still deduping by ref", () => {
    const withSection = upsertFeedbackBlock(ORIGINAL, block(1));
    const noHeading = withSection.replace("<h2>Interview feedback</h2>", "");
    const same = upsertFeedbackBlock(noHeading, block(1, [{ score: 2, feedback: "Again", tip: "T" }]));
    expect(same.match(/\(ref /g)).toHaveLength(1);
    const other = upsertFeedbackBlock(noHeading, block(2));
    expect(other.match(/\(ref /g)).toHaveLength(2);
    expect(other.match(/<h2>Interview feedback<\/h2>/g)).toHaveLength(1);
  });

  it("works on plain text and empty descriptions", () => {
    expect(upsertFeedbackBlock("", block(1))).toContain("<h2>Interview feedback</h2>");
    expect(upsertFeedbackBlock("just text", block(1)).startsWith("just text<hr>")).toBe(true);
  });
});

describe("trimFeedbackBlocks / growth cap", () => {
  it("keeps the last 5 blocks, dropping the oldest", () => {
    let html = ORIGINAL;
    for (let i = 1; i <= 6; i += 1) html = upsertFeedbackBlock(html, block(i));
    expect(html.match(/\(ref /g)).toHaveLength(MAX_FEEDBACK_SESSIONS);
    expect(html).not.toContain(feedbackRef(sid(1)) as string);
    expect(html).toContain(feedbackRef(sid(6)) as string);
    expect(html.startsWith(ORIGINAL)).toBe(true);
    expect(trimFeedbackBlocks(html)).toBe(html);
  });

  it("removes only the block nodes, not user text after them", () => {
    let html = upsertFeedbackBlock(ORIGINAL, block(1));
    html += "<p>keep me</p>";
    for (let i = 2; i <= 6; i += 1) html = upsertFeedbackBlock(html, block(i));
    expect(html).toContain("<p>keep me</p>");
    expect(html.match(/\(ref /g)).toHaveLength(5);
  });
});

describe("stripInterviewFeedback / isCvTopicUnedited", () => {
  it("returns the original text byte for byte and is idempotent", () => {
    const withFeedback = upsertFeedbackBlock(upsertFeedbackBlock(ORIGINAL, block(1)), block(2));
    expect(stripInterviewFeedback(withFeedback)).toBe(ORIGINAL);
    expect(stripInterviewFeedback(ORIGINAL)).toBe(ORIGINAL);
    expect(stripInterviewFeedback(stripInterviewFeedback(withFeedback))).toBe(ORIGINAL);
  });

  it("strips from the heading when there is no rule before it", () => {
    expect(stripInterviewFeedback("<p>a</p><h2>Interview feedback</h2><p>x</p>")).toBe("<p>a</p>");
  });

  it("is unedited for the original and the original plus feedback", () => {
    const hash = sha256Hex(ORIGINAL);
    expect(isCvTopicUnedited(ORIGINAL, hash)).toBe(true);
    expect(isCvTopicUnedited(upsertFeedbackBlock(ORIGINAL, block(1)), hash)).toBe(true);
  });

  it("is edited when the user's own text changed, with or without feedback", () => {
    const hash = sha256Hex(ORIGINAL);
    const edited = ORIGINAL.replace("Hooks", "Hooks and context");
    expect(isCvTopicUnedited(edited, hash)).toBe(false);
    expect(isCvTopicUnedited(upsertFeedbackBlock(edited, block(1)), hash)).toBe(false);
    expect(isCvTopicUnedited(ORIGINAL, undefined)).toBe(false);
  });
});

describe("Tiptap round trip", () => {
  function roundTrip(html: string): string {
    const editor = new Editor({
      element: document.createElement("div"),
      extensions: [
        // Same set as RichTextEditor; StarterKit v3 bundles Link/Underline, so they are
        // switched off there to avoid the duplicate-extension warning.
        StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false, underline: false }),
        Link.configure({ openOnClick: false }),
        Underline,
        TextAlign.configure({ types: ["heading", "paragraph"] }),
        Image,
      ],
      content: html,
    });
    const out = editor.getHTML();
    editor.destroy();
    return out;
  }

  it("keeps the section recognisable after load and save", () => {
    const html = upsertFeedbackBlock(upsertFeedbackBlock(ORIGINAL, block(1)), block(2));
    const saved = roundTrip(html);
    // Heading text and refs survive, so the section is still found and deduped.
    expect(saved).toContain("Interview feedback</h2>");
    expect(saved).toContain(`(ref ${feedbackRef(sid(1))})</h3>`);
    expect(saved).toContain(`(ref ${feedbackRef(sid(2))})</h3>`);
    expect(stripInterviewFeedback(saved)).not.toContain("Interview feedback");

    const again = upsertFeedbackBlock(saved, block(1, [{ score: 1, feedback: "After save", tip: "T" }]));
    expect(again.match(/\(ref /g)).toHaveLength(2);
    expect(again).toContain("After save");
    expect(again.match(/Missed hooks rules/g)).toHaveLength(1); // only session 2's block
  });

  it("an untouched topic with feedback still counts as unedited when the original was already normalised", () => {
    const normalised = roundTrip(ORIGINAL);
    const hash = sha256Hex(normalised);
    const saved = roundTrip(upsertFeedbackBlock(normalised, block(1)));
    expect(isCvTopicUnedited(saved, hash)).toBe(true);
  });

  it("attribute markers would not survive, which is why headings are used", () => {
    const saved = roundTrip('<section data-interview-feedback="1"><p>x</p></section>');
    expect(saved).not.toContain("data-interview-feedback");
    expect(saved).not.toContain("<section");
  });
});
