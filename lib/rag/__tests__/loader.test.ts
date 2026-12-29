/** @jest-environment node */
// Uses the real cheerio, so a parser upgrade that changes text extraction fails here.
jest.mock("@/lib/logger", () => ({ logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn() } }));

import { fetchUrl, htmlToPlainText } from "../loader";

describe("htmlToPlainText", () => {
  it.each(["", "   \n "])("returns an empty string for blank input %j", (html) => {
    expect(htmlToPlainText(html)).toBe("");
  });

  it("returns an empty string for markup without text", () => {
    expect(htmlToPlainText("<p></p><p> </p>")).toBe("");
  });

  it("keeps block elements on separate lines and inline elements joined", () => {
    const html = "<h2>Title</h2><p>One <strong>bold</strong> word</p><ul><li>First</li><li>Second</li></ul>";
    expect(htmlToPlainText(html)).toBe("Title\nOne bold word\nFirst\nSecond");
  });

  it("drops script and style content", () => {
    const html = "<style>.a{color:red}</style><p>Before</p><script>alert(1)</script><p>After<script>x()</script></p>";
    expect(htmlToPlainText(html)).toBe("Before\nAfter");
  });

  it("decodes entities", () => {
    expect(htmlToPlainText("<p>Fish &amp; chips &lt;b&gt; &eacute; &#8364;5 &#x1F600;</p>")).toBe("Fish & chips <b> \u00e9 \u20ac5 \u{1F600}");
  });

  it("recovers text from unclosed tags", () => {
    expect(htmlToPlainText("<p>One<p>Two <b>bold")).toBe("One\nTwo bold");
  });

  it.each(["<", "</p>", "<p", "<div><<p>>", "<!--", "<p title=\"x>y"])("does not throw on malformed input %j", (html) => {
    expect(() => htmlToPlainText(html)).not.toThrow();
  });

  it("falls back to the body text when there are no block tags", () => {
    expect(htmlToPlainText("plain <em>text</em>")).toBe("plain text");
  });
});

describe("fetchUrl", () => {
  const URL_UNDER_TEST = "https://example.com/page";
  const LONG = "This paragraph is long enough to pass the minimum length check in the loader.";
  const realFetch = global.fetch;
  const mockFetch = jest.fn();
  const respond = (body: string, contentType = "text/html; charset=utf-8", status = 200) =>
    mockFetch.mockResolvedValue(new Response(body, { status, headers: { "content-type": contentType } }));

  beforeEach(() => {
    mockFetch.mockReset();
    global.fetch = mockFetch as unknown as typeof fetch;
  });
  afterAll(() => {
    global.fetch = realFetch;
  });

  it("returns the title and the main text without page chrome", async () => {
    respond(
      `<html><head><title> My page </title></head><body><nav><p>Menu</p></nav><p>Sidebar</p>` +
        `<main><h1>Heading</h1><p>${LONG}</p><footer><p>Legal</p></footer></main></body></html>`
    );
    expect(await fetchUrl(URL_UNDER_TEST)).toEqual({ url: URL_UNDER_TEST, title: "My page", text: `Heading\n${LONG}` });
  });

  it("uses the article when there is no main, and the URL when there is no title", async () => {
    respond(`<body><p>Outside</p><article><p>${LONG}</p></article></body>`);
    expect(await fetchUrl(URL_UNDER_TEST)).toEqual({ url: URL_UNDER_TEST, title: URL_UNDER_TEST, text: LONG });
  });

  it("returns null for non-HTML content", async () => {
    respond(JSON.stringify({ text: LONG }), "application/json");
    expect(await fetchUrl(URL_UNDER_TEST)).toBeNull();
  });

  it("returns null for an error status", async () => {
    respond(`<p>${LONG}</p>`, "text/html", 500);
    expect(await fetchUrl(URL_UNDER_TEST)).toBeNull();
  });

  it("returns null when the request fails", async () => {
    mockFetch.mockRejectedValue(new Error("network down"));
    expect(await fetchUrl(URL_UNDER_TEST)).toBeNull();
  });

  it("returns null when almost no text is found", async () => {
    respond("<main><p>Short</p></main>");
    expect(await fetchUrl(URL_UNDER_TEST)).toBeNull();
  });
});
