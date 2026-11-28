import { htmlToExcerpt, formatTopicDate } from "@/lib/topics/text";

describe("htmlToExcerpt", () => {
  it("strips tags, decodes entities and collapses whitespace", () => {
    expect(htmlToExcerpt("<h2>Title</h2><p>Hello&nbsp;<b>bold</b>  &amp; <i>more</i></p>\n<ul><li>one</li></ul>", 200)).toBe(
      "Title Hello bold & more one"
    );
  });

  it("decodes numeric entities and leaves unknown ones", () => {
    expect(htmlToExcerpt("<p>&#65;&#x42; &unknown;</p>", 50)).toBe("AB &unknown;");
  });

  it("never returns markup, including script and style bodies", () => {
    const out = htmlToExcerpt('<p onclick="x()">Hi</p><script>alert(1)</script><style>p{}</style><img src=x>', 100);
    expect(out).toBe("Hi");
  });

  it("truncates with an ellipsis within max characters", () => {
    const out = htmlToExcerpt("<p>abcdefghijklmnopqrstuvwxyz</p>", 10);
    expect(out).toBe("abcdefghi…");
    expect(out.length).toBe(10);
  });

  it("does not truncate text that fits", () => {
    expect(htmlToExcerpt("<p>short</p>", 5)).toBe("short");
  });

  it("returns an empty string for empty, null or markup-only input", () => {
    expect(htmlToExcerpt("", 10)).toBe("");
    expect(htmlToExcerpt(null, 10)).toBe("");
    expect(htmlToExcerpt(undefined, 10)).toBe("");
    expect(htmlToExcerpt("<p></p>", 10)).toBe("");
  });
});

describe("formatTopicDate", () => {
  it("returns null for missing or invalid values", () => {
    expect(formatTopicDate(undefined)).toBeNull();
    expect(formatTopicDate(null)).toBeNull();
    expect(formatTopicDate("")).toBeNull();
    expect(formatTopicDate("nonsense")).toBeNull();
  });

  it("formats a Date and an ISO string the same way", () => {
    const d = new Date("2024-01-02T12:00:00Z");
    expect(formatTopicDate(d)).toBe(d.toLocaleDateString());
    expect(formatTopicDate(d.toISOString())).toBe(d.toLocaleDateString());
  });

  it("includes the time on request", () => {
    const d = new Date("2024-01-02T12:00:00Z");
    expect(formatTopicDate(d, { time: true })).toBe(d.toLocaleString());
  });
});
