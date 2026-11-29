import { sanitizeHtml, sanitizeUrl } from "../sanitizeHtml";
import { escapeHtml } from "../escapeHtml";
import { ALLOWED_DATA_IMAGES, BLOCKED_DATA_IMAGES, XSS_CORPUS } from "./xssCorpus";
import { buildFeedbackBlock, upsertFeedbackBlock, stripInterviewFeedback, FEEDBACK_HEADING } from "@/lib/jobReady/feedbackSection";
import { notesToHtml, escapeHtml as cvEscapeHtml } from "@/lib/jobReady/cvPlanner";

function parse(html: string): HTMLTemplateElement {
  const t = document.createElement("template");
  t.innerHTML = html;
  return t;
}

/** DOM-normalised form: ignores rel, style whitespace and void-tag spelling. */
function norm(html: string): string {
  const t = parse(html);
  t.content.querySelectorAll("*").forEach((el) => {
    el.removeAttribute("rel");
    const style = el.getAttribute("style");
    if (style) el.setAttribute("style", style.replace(/\s+/g, "").replace(/;$/, ""));
  });
  const d = document.createElement("div");
  d.appendChild(t.content.cloneNode(true));
  return d.innerHTML;
}

const FORBIDDEN = "script, iframe, object, embed, form, input, style, svg, math, base, meta, link";

function expectClean(out: string) {
  const root = parse(out).content;
  expect(root.querySelectorAll(FORBIDDEN)).toHaveLength(0);
  root.querySelectorAll("*").forEach((el) => {
    for (const a of Array.from(el.attributes)) expect(a.name.toLowerCase().startsWith("on")).toBe(false);
  });
  root.querySelectorAll("[href], [src]").forEach((el) => {
    const url = (el.getAttribute("href") ?? el.getAttribute("src") ?? "").replace(/[\u0000- ]/g, "").toLowerCase();
    expect(/^(javascript|vbscript):/.test(url)).toBe(false);
  });
}

describe("sanitizeHtml: XSS corpus", () => {
  it.each(XSS_CORPUS.map((p) => [p.name, p.html]))("neutralises %s", (_n, html) => {
    const out = sanitizeHtml(html);
    expectClean(out);
    // no raw "<script" even as text-with-markup
    expect(out.toLowerCase()).not.toContain("<script");
    expect(out.toLowerCase()).not.toContain("javascript:");
  });

  it.each(XSS_CORPUS.map((p) => [p.name, p.html]))("is idempotent for %s", (_n, html) => {
    const once = sanitizeHtml(html);
    expect(sanitizeHtml(once)).toBe(once);
  });

  it("returns an empty string for null, undefined, numbers and objects", () => {
    expect(sanitizeHtml(null)).toBe("");
    expect(sanitizeHtml(undefined)).toBe("");
    expect(sanitizeHtml(42)).toBe("");
    expect(sanitizeHtml({})).toBe("");
    expect(sanitizeHtml("")).toBe("");
  });

  it("drops script contents instead of leaking them as text", () => {
    expect(sanitizeHtml("<p>a</p><script>alert(1)</script><style>p{x:y}</style>")).toBe("<p>a</p>");
  });
});

describe("sanitizeHtml: URL schemes", () => {
  const hrefs: Array<[string, string]> = [
    ["javascript", "javascript:alert(1)"],
    ["mixed case", "JaVaScRiPt:alert(1)"],
    ["entity-encoded", "&#106;avascript:alert(1)"],
    ["hex entity", "&#x6A;avascript:alert(1)"],
    ["tab-split", "java&#9;script:alert(1)"],
    ["newline-split", "java&#10;script:alert(1)"],
    ["leading space", " javascript:alert(1)"],
    ["leading control chars", "\u0001javascript:alert(1)"],
    ["vbscript", "vbscript:msgbox(1)"],
    ["data html", "data:text/html;base64,PHNjcmlwdD4="],
    ["data raster on a link", "data:image/png;base64,AAAA"],
    ["protocol-relative", "//evil.example/x"],
  ];
  it.each(hrefs)("removes %s from a link href", (_n, href) => {
    const a = parse(sanitizeHtml(`<a href="${href}">x</a>`)).content.querySelector("a");
    expect(a?.hasAttribute("href")).toBe(false);
    expect(a?.textContent).toBe("x");
  });

  it.each([
    ["http", "http://example.com/a?b=1&c=2"],
    ["https", "https://example.com"],
    ["mailto", "mailto:a@example.com"],
    ["relative path", "/topics?topicId=1"],
    ["anchor", "#section"],
  ])("keeps %s links", (_n, href) => {
    const a = parse(sanitizeHtml(`<a href="${href}">x</a>`)).content.querySelector("a");
    expect(a?.getAttribute("href")).toBe(href);
  });

  it("drops mailto and javascript from images but keeps http, https and relative", () => {
    const html = sanitizeHtml(
      '<img src="mailto:a@b.c"><img src="javascript:alert(1)"><img src="//evil/x.png"><img src="http://e.com/a.png"><img src="https://e.com/b.png"><img src="/c.png">'
    );
    const srcs = Array.from(parse(html).content.querySelectorAll("img")).map((i) => i.getAttribute("src"));
    expect(srcs).toEqual(["http://e.com/a.png", "https://e.com/b.png", "/c.png"]);
  });
});

describe("sanitizeHtml: embedded data: images (raster allowed, svg and everything else blocked)", () => {
  it.each(ALLOWED_DATA_IMAGES.map((p) => [p.name, p.html]))("keeps %s", (_n, html) => {
    const img = parse(sanitizeHtml(html)).content.querySelector("img");
    expect(img).not.toBeNull();
    expect(img!.getAttribute("src")).toMatch(/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+=*$/);
  });

  it("normalises the allowed prefix to lower case and strips tab/newline", () => {
    const out = sanitizeHtml(ALLOWED_DATA_IMAGES.find((p) => p.name === "png tab/newline split scheme")!.html);
    expect(out).toContain('src="data:image/png;base64,');
  });

  it.each(BLOCKED_DATA_IMAGES.map((p) => [p.name, p.html]))("blocks %s", (_n, html) => {
    const out = sanitizeHtml(html);
    expect(parse(out).content.querySelectorAll("img")).toHaveLength(0);
    expect(out.toLowerCase()).not.toContain("data:");
    expectClean(out);
  });

  it("never allows data: on links, even raster", () => {
    for (const p of ALLOWED_DATA_IMAGES) {
      const src = /src="([^"]+)"/.exec(p.html)![1];
      const a = parse(sanitizeHtml(`<a href="${src}">x</a>`)).content.querySelector("a");
      expect(a?.hasAttribute("href")).toBe(false);
    }
  });

  it("keeps the other safe attributes of an allowed embedded image", () => {
    const html = sanitizeHtml(`<img src="data:image/png;base64,AAAA" alt="a" title="t" class="max-w-full h-auto rounded-lg my-4 evil" onerror="x()">`);
    const img = parse(html).content.querySelector("img")!;
    expect(img.getAttribute("alt")).toBe("a");
    expect(img.getAttribute("class")).toBe("max-w-full h-auto rounded-lg my-4");
    expect(img.hasAttribute("onerror")).toBe(false);
  });
});

describe("sanitizeHtml: styles", () => {
  it("keeps text-align left|center|right|justify on p and headings", () => {
    for (const v of ["left", "center", "right", "justify"]) {
      expect(norm(sanitizeHtml(`<p style="text-align: ${v}">x</p>`))).toBe(`<p style="text-align:${v}">x</p>`);
      expect(norm(sanitizeHtml(`<h2 style="text-align:${v}">x</h2>`))).toBe(`<h2 style="text-align:${v}">x</h2>`);
    }
  });

  it("drops expression(), url(), position:fixed and other declarations, keeping only text-align", () => {
    const out = sanitizeHtml('<p style="position:fixed;text-align:center;background:url(javascript:alert(1));width:expression(alert(1))">x</p>');
    expect(norm(out)).toBe('<p style="text-align:center">x</p>');
  });

  it("drops text-align with an unknown value and the whole style attribute", () => {
    expect(sanitizeHtml('<p style="text-align:evil">x</p>')).not.toContain("style");
    expect(sanitizeHtml('<p style="width:expression(alert(1))">x</p>')).not.toContain("style");
  });

  it("does not allow style on other tags", () => {
    expect(sanitizeHtml('<span style="text-align:center">x</span>')).not.toContain("style");
  });
});

describe("sanitizeHtml: links", () => {
  it("adds rel noopener noreferrer to every anchor, overriding author rel", () => {
    const out = sanitizeHtml('<a href="https://a.com">a</a><a href="/b" rel="opener">b</a><a>c</a><a target="_blank" href="https://x.y">d</a>');
    const anchors = Array.from(parse(out).content.querySelectorAll("a"));
    expect(anchors).toHaveLength(4);
    for (const a of anchors) {
      const rel = a.getAttribute("rel") ?? "";
      expect(rel).toContain("noopener");
      expect(rel).toContain("noreferrer");
      expect(rel.split(/\s+/)).not.toContain("opener");
    }
  });

  it("keeps target only when it is _blank", () => {
    const get = (t: string) => parse(sanitizeHtml(`<a href="/x" target="${t}">x</a>`)).content.querySelector("a")!;
    expect(get("_blank").getAttribute("target")).toBe("_blank");
    expect(get("_top").hasAttribute("target")).toBe(false);
    expect(get("_self").hasAttribute("target")).toBe(false);
    expect(get("evil").hasAttribute("target")).toBe(false);
  });

  it("restricts anchor and image classes to the editor's own", () => {
    const out = parse(sanitizeHtml('<a href="/x" class="underline fixed inset-0">x</a>')).content.querySelector("a")!;
    expect(out.getAttribute("class")).toBe("underline");
    expect(sanitizeHtml('<p class="fixed inset-0">x</p>')).toBe("<p>x</p>");
    expect(sanitizeHtml('<code class="language-ts evil">x</code>')).toBe('<code class="language-ts">x</code>');
  });
});

describe("sanitizeHtml: editor output is semantically unchanged", () => {
  const LINK_CLS = "text-blue-600 dark:text-blue-400 underline hover:text-blue-800 dark:hover:text-blue-300";
  const cases: Array<[string, string]> = [
    ["h1", "<h1>One</h1>"],
    ["h2", "<h2>Two</h2>"],
    ["h3", "<h3>Three</h3>"],
    ["paragraph", "<p>Plain</p>"],
    ["bullet list", "<ul><li><p>a</p></li><li><p>b</p></li></ul>"],
    ["ordered list", "<ol><li><p>a</p></li></ol>"],
    ["marks", "<p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s> <code>c</code></p>"],
    ["code block with language", '<pre><code class="language-ts">const a = 1;</code></pre>'],
    ["code block without language", "<pre><code>x</code></pre>"],
    ["blockquote", "<blockquote><p>q</p></blockquote>"],
    ["hr", "<p>a</p><hr><p>b</p>"],
    ["br", "<p>a<br>b</p>"],
    ["text-align paragraph", '<p style="text-align: center">c</p>'],
    ["text-align heading", '<h2 style="text-align: right">c</h2>'],
    ["editor link", `<p><a target="_blank" rel="noopener noreferrer nofollow" class="${LINK_CLS}" href="https://example.com/x?a=1&amp;b=2">l</a></p>`],
    ["http image", '<img src="https://example.com/a.png" alt="a" class="max-w-full h-auto rounded-lg my-4">'],
    ["embedded png image", '<img src="data:image/png;base64,iVBORw0KGgo=" class="max-w-full h-auto rounded-lg my-4">'],
    ["entities in text", "<p>1 &lt; 2 &amp; 3 &gt; 2 &quot;q&quot;</p>"],
  ];
  it.each(cases)("%s", (_n, html) => {
    expect(norm(sanitizeHtml(html))).toBe(norm(html));
  });

  it("keeps the editor link rel including nofollow and the editor classes", () => {
    const a = parse(sanitizeHtml(`<a target="_blank" rel="noopener noreferrer nofollow" class="${LINK_CLS}" href="https://e.com">l</a>`)).content.querySelector("a")!;
    expect(a.getAttribute("rel")).toBe("noopener noreferrer nofollow");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("class")).toBe(LINK_CLS);
  });
});

describe("sanitizeHtml: job-ready markup is preserved (real helpers)", () => {
  const block = buildFeedbackBlock({
    sessionId: "507f1f77bcf86cd799439011",
    date: new Date("2024-03-05T12:00:00Z"),
    answers: [
      { score: 4, feedback: "Be <b>more</b> specific & concise", tip: 'Use "STAR"' },
      { score: 8, feedback: "Good" },
    ],
  })!;
  const description = upsertFeedbackBlock("<p>CV topic notes</p>", block);

  it("builds the expected structure to begin with", () => {
    expect(description).toContain(`<hr><h2>${FEEDBACK_HEADING}</h2><h3>Mock interview`);
  });

  it("leaves the feedback section semantically unchanged", () => {
    expect(norm(sanitizeHtml(description))).toBe(norm(description));
  });

  it("keeps the section detectable and strippable by the existing parser", () => {
    const sanitized = sanitizeHtml(description);
    expect(stripInterviewFeedback(sanitized)).not.toContain(FEEDBACK_HEADING);
    expect(norm(stripInterviewFeedback(sanitized))).toBe(norm("<p>CV topic notes</p>"));
    // upserting the same block into sanitised output replaces it in place (no duplicate)
    const again = upsertFeedbackBlock(sanitized, block);
    expect(again.split(FEEDBACK_HEADING)).toHaveLength(2);
    expect(again.match(/\(ref /g)).toHaveLength(1);
  });

  it("keeps escaped user text escaped (no markup revived)", () => {
    const out = sanitizeHtml(description);
    expect(out).toContain("&lt;b&gt;more&lt;/b&gt;");
    expect(parse(out).content.querySelector("b")).toBeNull();
  });

  it("leaves CV topic notes HTML unchanged", () => {
    const html = notesToHtml({ summary: "Summary <x> & more", bullets: ["One", 'Two "q"', "It's <b>"] });
    expect(norm(sanitizeHtml(html))).toBe(norm(html));
    expect(cvEscapeHtml).toBe(escapeHtml);
  });
});

describe("escapeHtml", () => {
  it("escapes & < > \" '", () => {
    expect(escapeHtml(`<&>"'`)).toBe("&lt;&amp;&gt;&quot;&#39;");
  });
});

describe("sanitizeUrl", () => {
  it.each([
    ["https://example.com/a?b=1", "https://example.com/a?b=1"],
    ["http://example.com", "http://example.com"],
    ["HTTPS://EXAMPLE.COM", "HTTPS://EXAMPLE.COM"],
    ["/topics?topicId=1", "/topics?topicId=1"],
    ["docs/page.html", "docs/page.html"],
    ["#frag", "#frag"],
    ["  https://example.com  ", "https://example.com"],
  ])("allows %s", (input, expected) => {
    expect(sanitizeUrl(input)).toBe(expected);
  });

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "java\nscript:alert(1)",
    "java\u0000script:alert(1)",
    "\u0001javascript:alert(1)",
    "vbscript:x",
    "data:text/html;base64,AAAA",
    "data:image/png;base64,AAAA",
    "mailto:a@b.c",
    "ftp://x.y",
    "file:///etc/passwd",
    "//evil.example/x",
    "/\\evil.example",
    "foo:bar",
    "",
    "   ",
  ])("rejects %j", (input) => {
    expect(sanitizeUrl(input)).toBeNull();
  });

  it("rejects non-strings", () => {
    expect(sanitizeUrl(null)).toBeNull();
    expect(sanitizeUrl(undefined)).toBeNull();
    expect(sanitizeUrl(5)).toBeNull();
  });
});
