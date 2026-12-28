import { render, screen } from "@testing-library/react";
import { fakeMongo, hex, oid, OTHER, OWNER } from "@/lib/export/__testutils__/fakeDb";
import { XSS_CORPUS } from "@/lib/security/__tests__/xssCorpus";

const mockDb = fakeMongo();
const mockAuth = jest.fn();
const mockConnect = jest.fn();

// jsdom resolves bson's browser ESM build, which Jest can't load; the CJS build needs TextEncoder.
jest.mock("bson", () => {
  const { TextEncoder, TextDecoder } = jest.requireActual("util");
  Object.assign(global, { TextEncoder, TextDecoder });
  return jest.requireActual("../../../node_modules/bson/lib/bson.cjs");
});
// Likewise cheerio (reached through lib/export/paths): jsdom picks its ESM build. The slim CJS entry
// has the parser without the fetch helpers, which jsdom cannot load.
jest.mock("cheerio", () => jest.requireActual("../../../node_modules/cheerio/dist/commonjs/slim.js"));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: async () => ({}) }));
jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import NotePage, { generateMetadata as noteMetadata } from "../note/[id]/page";
import TopicPage, { generateMetadata as topicMetadata } from "../topic/[id]/page";

const SUBJECT = hex(1);
const PARENT = hex(2);
const TOPIC = hex(3);
const NOTE = hex(4);
const FOREIGN = hex(5);
const props = (id: string) => ({ params: Promise.resolve({ id }) });

const HTML =
  '<h2 style="text-align: center">Heading</h2><ul><li>item</li></ul><p><strong>bold</strong> <em>em</em></p>' +
  '<pre><code>const a = 1;</code></pre><blockquote><p>quoted</p></blockquote>' +
  '<p><a href="https://example.com">link</a></p><img src="https://example.com/a.png" alt="pic">';

beforeEach(() => {
  mockDb.reset();
  mockAuth.mockResolvedValue({ user: { id: OWNER } });
  mockConnect.mockImplementation(() => mockDb.client.connect());
  mockDb.data.subjects = [{ _id: oid(SUBJECT), userId: oid(OWNER), title: "Systems" }];
  mockDb.data.topics = [
    { _id: oid(PARENT), userId: oid(OWNER), title: "Design", description: "<p></p>", subjectId: SUBJECT },
    {
      _id: oid(TOPIC),
      userId: oid(OWNER),
      title: "Caching",
      description: HTML,
      parentTopicId: PARENT,
      createdAt: new Date("2026-03-01"),
      updatedAt: new Date("2026-04-02"),
    },
    // Owned by someone else, including one that was shared with the user.
    { _id: oid(FOREIGN), userId: oid(OTHER), title: "Theirs", description: "<p>secret</p>" },
  ];
  mockDb.data.sharedTopics = [{ topicId: FOREIGN, sharedWith: oid(OWNER), sharedBy: oid(OTHER) }];
  mockDb.data.notes = [
    {
      _id: oid(NOTE),
      userId: oid(OWNER),
      title: "My note",
      topicId: TOPIC,
      summary: "A summary",
      content: "line one\n<script>alert(1)</script> <img src=x onerror=alert(1)> **bold**",
      transcription: "spoken words",
      createdAt: new Date("2026-05-03"),
      updatedAt: new Date("2026-05-04"),
    },
    { _id: oid(FOREIGN), userId: oid(OTHER), title: "Theirs", content: "secret" },
  ];
});

describe("note print view", () => {
  it("shows every field, keeping typed HTML and Markdown as text", async () => {
    const { container } = render(await NotePage(props(NOTE)));
    expect(screen.getByRole("heading", { level: 1, name: "My note" })).toBeInTheDocument();
    expect(screen.getByText("Systems · Design / Caching · created 3 May 2026 · updated 4 May 2026")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Summary", "Content", "Transcription"]);
    const content = screen.getByText(/line one/);
    expect(content.textContent).toBe("line one\n<script>alert(1)</script> <img src=x onerror=alert(1)> **bold**");
    expect(content).toHaveClass("whitespace-pre-wrap");
    expect(container.querySelector("script, img, strong")).toBeNull();
    expect(screen.getByRole("button", { name: "Print / Save as PDF" })).toBeInTheDocument();
    expect((await noteMetadata(props(NOTE))).title).toBe("My note");
  });

  it("leaves out empty parts", async () => {
    mockDb.data.notes = [{ _id: oid(NOTE), userId: oid(OWNER), title: "", content: "only", summary: "" }];
    render(await NotePage(props(NOTE)));
    expect(screen.getByRole("heading", { level: 1, name: "Untitled" })).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Content"]);
  });
});

describe("topic print view", () => {
  it("keeps the reader's formatting", async () => {
    const { container } = render(await TopicPage(props(TOPIC)));
    expect(screen.getByRole("heading", { level: 1, name: "Caching" })).toBeInTheDocument();
    expect(screen.getByText("Systems · Design / Caching · created 1 Mar 2026 · updated 2 Apr 2026")).toBeInTheDocument();
    for (const selector of ["h2", "ul li", "strong", "em", "pre code", "blockquote", 'a[href="https://example.com"]', "img"]) {
      expect(container.querySelector(`.report-rich-text ${selector}`)).not.toBeNull();
    }
    expect(container.querySelector(".report-rich-text h2")).toHaveStyle({ textAlign: "center" });
    expect(screen.getByRole("button", { name: "Print / Save as PDF" })).toBeInTheDocument();
    expect((await topicMetadata(props(TOPIC))).title).toBe("Caching");
  });

  it.each(XSS_CORPUS)("sanitises $name", async ({ html }) => {
    mockDb.data.topics[1].description = `<p>safe</p>${html}`;
    const { container } = render(await TopicPage(props(TOPIC)));
    const body = container.querySelector("article")!;
    expect(body.querySelector("script, iframe, object, embed, form, input, style, link, meta, base, svg:not([aria-hidden])")).toBeNull();
    for (const el of Array.from(body.querySelectorAll("*"))) {
      for (const { name, value } of Array.from(el.attributes)) {
        expect(name).not.toMatch(/^on/i);
        if (name === "href" || name === "src") expect(value).not.toMatch(/^\s*(javascript|vbscript|data:(?!image\/(png|jpeg|gif|webp);base64,))/i);
      }
    }
  });

  it.each(["", "<p></p>"])("says there is no description for %j", async (description) => {
    mockDb.data.topics[1].description = description;
    render(await TopicPage(props(TOPIC)));
    expect(screen.getByText("No description")).toBeInTheDocument();
  });
});

const views = [
  ["note", NotePage, noteMetadata, NOTE],
  ["topic", TopicPage, topicMetadata, TOPIC],
] as const;

describe.each(views)("%s view access", (_name, Page, metadata, id) => {
  it("redirects to /login signed out", async () => {
    mockAuth.mockResolvedValue(null);
    await expect(Page(props(id))).rejects.toThrow("REDIRECT /login");
    await expect(metadata(props(id))).rejects.toThrow("REDIRECT /login");
  });

  it.each([FOREIGN, hex(99), "bad"])("treats %s as not found", async (other) => {
    await expect(Page(props(other))).rejects.toThrow("NOT_FOUND");
    await expect(metadata(props(other))).rejects.toThrow("NOT_FOUND");
  });

  it("throws rather than rendering when the read fails", async () => {
    mockConnect.mockRejectedValue(new Error("db down"));
    await expect(Page(props(id))).rejects.toThrow("db down");
  });
});
