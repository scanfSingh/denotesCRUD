import { renderToStaticMarkup } from "react-dom/server";
import { card, SENTINEL } from "@/lib/reportCard/__testutils__/fixture";

const mockGet = jest.fn();
const mockLimit = jest.fn();
const mockAuth = jest.fn();
jest.mock("next/headers", () => ({ headers: async () => ({ get: () => "1.2.3.4" }) }));
jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
jest.mock("@/lib/auth", () => ({ auth: (...a: unknown[]) => mockAuth(...a) }));
jest.mock("@/lib/reportCard/store", () => ({ getActiveReportCardBySlug: (...a: unknown[]) => mockGet(...a) }));
jest.mock("@/lib/reportCard/rateLimit", () => ({
  getRequestIp: () => "1.2.3.4",
  limitReportCardPage: (...a: unknown[]) => mockLimit(...a),
}));
const mockFlags = jest.fn();
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: () => mockFlags() }));

import { MIN_ANSWERS_FOR_VERDICT } from "@/lib/interview/jobReadyVerdict";
import Page, { generateMetadata } from "../page";
import NotFound from "../not-found";

const params = Promise.resolve({ slug: "ada-l-abcdefghi" });
const html = async () => renderToStaticMarkup(await Page({ params }));

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.mockResolvedValue({ jobReady: { reportCard: true } });
  mockLimit.mockResolvedValue(true);
  mockGet.mockResolvedValue(card());
});

describe("public page", () => {
  it("renders sections without any session lookup", async () => {
    const out = await html();
    expect(mockAuth).not.toHaveBeenCalled();
    for (const t of ["Ada L.", "Backend Engineer, ready for Medium roles", "8.6", "Job ready / Verified - 1 Feb 2026", "interview score", "Skills proven in interviews", "denotes.co.in/u/", "React · Expert", "SQL · Strong", "Docker · Good", "Interview record", "7 mock interviews completed, 35 questions answered", "How this is scored", "Preparing for interviews? Try denotes free"]) {
      expect(out).toContain(t);
    }
    expect(out).not.toContain("on LinkedIn");
    expect(out).not.toContain("Improved every round");
    expect(out).not.toContain("Open to work");
    expect(out).not.toMatch(/download my cv/i);
  });
  it("says which interviews count", async () => {
    const out = (await html()).replace(/&#x27;/g, "'").replace(/<!-- -->/g, "");
    expect(out).toContain(
      `the last 5 completed interviews that count. Practice interviews don't count, and newer interviews need at least ${MIN_ANSWERS_FOR_VERDICT} answers.`
    );
  });
  it("shows optional parts only when set", async () => {
    mockGet.mockResolvedValue(card({ improving: true, openToWork: true, openToWorkNote: "Pune", linkedinUrl: "https://www.linkedin.com/in/ada" }));
    const out = await html();
    expect(out).toContain("Improved every round");
    expect(out).toContain("Open to work - Pune");
    expect(out).toContain("Contact Ada on LinkedIn");
    expect(out).toContain('href="https://www.linkedin.com/in/ada"');
    expect(out).toContain("noopener noreferrer nofollow");
  });
  it("escapes the open to work note", async () => {
    mockGet.mockResolvedValue(card({ openToWork: true, openToWorkNote: "<script>x</script>" }));
    expect(await html()).not.toContain("<script>x");
  });
  it("calls notFound for missing or inactive cards", async () => {
    mockGet.mockResolvedValue(null);
    await expect(Page({ params })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(renderToStaticMarkup(NotFound())).toContain("This report is no longer shared");
  });
  it("shows Too many requests when limited and does not load the card", async () => {
    mockLimit.mockResolvedValue(false);
    expect(await html()).toContain("Too many requests");
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockLimit).toHaveBeenCalledWith("1.2.3.4");
  });
  it("leaks no private sentinel values", async () => {
    const out = await html();
    const meta = JSON.stringify(await generateMetadata({ params }));
    for (const v of Object.values(SENTINEL)) {
      expect(out).not.toContain(v);
      expect(meta).not.toContain(v);
    }
  });
});

describe("generateMetadata", () => {
  it("is noindex with large image cards pointing to the OG route", async () => {
    const m = await generateMetadata({ params });
    expect(m.robots).toMatchObject({ index: false, follow: false });
    expect((m.twitter as { card: string }).card).toBe("summary_large_image");
    const og = (m.openGraph as { images: { url: string }[] }).images[0].url;
    expect(og.endsWith(`/u/ada-l-abcdefghi/opengraph-image?v=${card().updatedAt.getTime().toString(36)}`)).toBe(true);
    expect((m.twitter as { images: string[] }).images[0]).toBe(og);
  });
  it("is still noindex when the card is missing", async () => {
    mockGet.mockResolvedValue(null);
    expect((await generateMetadata({ params })).robots).toMatchObject({ index: false });
  });
});

describe("public page title", () => {
  it("is absolute, so the site name is not repeated by the root template", async () => {
    expect((await generateMetadata({ params })).title).toEqual({ absolute: "Ada L. is job ready | denotes" });
    mockGet.mockResolvedValue(null);
    expect((await generateMetadata({ params })).title).toEqual({ absolute: "Report card | denotes" });
  });
});

describe("Report Card off in the admin flags", () => {
  beforeEach(() => mockFlags.mockResolvedValue({ jobReady: { reportCard: false } }));

  it("calls notFound without reading a card", async () => {
    await expect(Page({ params })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mockGet).not.toHaveBeenCalled();
  });
  it("has generic noindex metadata without reading a card", async () => {
    const m = await generateMetadata({ params });
    expect(m.title).toEqual({ absolute: "Report card | denotes" });
    expect(m.robots).toMatchObject({ index: false, follow: false });
    expect(mockGet).not.toHaveBeenCalled();
  });
});

it("still renders with the interview flags off", async () => {
  mockFlags.mockResolvedValue({ jobReady: { reportCard: true }, interview: { enabled: false, progressTracking: false, jobReadyVerdict: false } });
  expect(await html()).toContain("Ada L.");
});
