/** @jest-environment node */
import { escapeMarkdown, htmlToMarkdown, renderInterview, renderNote, renderTopic } from "@/lib/export/markdown";

describe("renderNote", () => {
  it("holds every field and the front matter", () => {
    const md = renderNote(
      {
        id: "n1",
        title: "Caching",
        summary: "Short",
        content: "Line one\nLine two\n\nNext",
        transcription: "spoken words",
        createdAt: new Date("2026-01-02T03:04:05Z"),
        updatedAt: new Date("2026-02-03T00:00:00Z"),
      },
      { subject: "Backend", topicPath: ["Root", "Child"] }
    );
    expect(md).toContain(
      '---\ntitle: "Caching"\ntype: "note"\nsubject: "Backend"\ntopic: "Root / Child"\ncreated: "2026-01-02T03:04:05.000Z"\nupdated: "2026-02-03T00:00:00.000Z"\nid: "n1"\n---'
    );
    expect(md).toContain("# Caching");
    expect(md).toContain("## Summary\n\nShort");
    expect(md).toContain("## Content\n\nLine one\\\nLine two\n\nNext");
    expect(md).toContain("## Transcription\n\nspoken words");
  });

  it("omits empty sections", () => {
    expect(renderNote({ id: "n", title: "T" })).not.toContain("##");
  });
});

describe("escapeMarkdown", () => {
  it("neutralises markup and line-start markers", () => {
    expect(escapeMarkdown("<b> & *x* [a](b)")).toBe("&lt;b\\> &amp; \\*x\\* \\[a\\](b)");
    expect(escapeMarkdown("- item")).toBe("\\- item");
    expect(escapeMarkdown("12. item")).toBe("12\\. item");
    expect(escapeMarkdown("    indented")).toBe("&nbsp;&nbsp;&nbsp;&nbsp;indented");
  });
});

describe("htmlToMarkdown", () => {
  it("keeps headings, lists, emphasis, code, quotes and links", () => {
    const md = htmlToMarkdown(
      '<h2>Head</h2><p><strong>bold </strong>and <em>it</em> <s>no</s> <code>a*b</code><br>next</p>' +
        "<ul><li><p>one</p><ul><li><p>nested</p></li></ul></li><li><p>two</p></li></ul>" +
        "<ol><li><p>first</p></li><li><p>second</p></li></ol>" +
        '<blockquote><p>quoted</p></blockquote><pre><code class="language-js">const a = 1;\n</code></pre>' +
        '<p><a href="https://example.com/a b">site</a> <a href="mailto:x@example.com">mail</a></p><hr>'
    );
    expect(md).toContain("## Head");
    expect(md).toContain("**bold** and *it* ~~no~~ `a*b`\\\nnext");
    expect(md).toContain("- one\n  - nested\n- two");
    expect(md).toContain("1. first\n2. second");
    expect(md).toContain("> quoted");
    expect(md).toContain("```js\nconst a = 1;\n```");
    expect(md).toContain("[site](https://example.com/a%20b)");
    expect(md).toContain("[mail](mailto:x@example.com)");
    expect(md).toContain("---");
  });

  it("uses a fence longer than any backtick run inside", () => {
    expect(htmlToMarkdown("<pre><code>a\n````\nb</code></pre>")).toBe("`````\na\n````\nb\n`````");
    expect(htmlToMarkdown("<p><code>a`b</code></p>")).toBe("``a`b``");
  });

  it("keeps base64 raster images and links remote ones", () => {
    expect(htmlToMarkdown('<img src="data:image/png;base64,AAAA" alt="pic">')).toBe("![pic](data:image/png;base64,AAAA)");
    expect(htmlToMarkdown('<img src="https://example.com/x.png" alt="pic">')).toBe("[Image: pic](https://example.com/x.png)");
  });
});

describe("renderTopic and renderInterview", () => {
  it("renders the topic title and body", () => {
    expect(renderTopic({ id: "t", title: "Topic", description: "<p>Body</p>" })).toContain('type: "topic"');
    expect(renderTopic({ id: "t", title: "Topic", description: "<p>Body</p>" })).toContain("# Topic\n\nBody\n");
  });

  it("renders an interview report", () => {
    const md = renderInterview({
      id: "s",
      role: "Engineer",
      difficulty: "medium",
      durationMinutes: 30,
      createdAt: new Date("2026-03-04T00:00:00Z"),
      skills: ["SQL"],
      status: "completed",
      feedback: { summary: "Good", strengths: ["Clear"], improvements: ["Depth"], score: 7 },
      turns: [{ question: "Why?", answer: "Because", bestScore: 8 }],
    });
    for (const part of ["2026-03-04", "medium", "30 minutes", "7/10", "Good", "- Clear", "- Depth", "Why?", "Because", "Best: 8/10"]) {
      expect(md).toContain(part);
    }
  });
});
