/** @jest-environment node */
import { isInAppPath, validateAnnouncementInput } from "../validate";

const base = { title: "T", summary: "S", label: "new", email: false };

describe("validateAnnouncementInput", () => {
  it("accepts a minimal valid input and trims", () => {
    const r = validateAnnouncementInput({ ...base, title: "  Hello  " });
    expect(r).toEqual({ ok: true, value: { title: "Hello", summary: "S", label: "new" } });
  });

  it("rejects empty and over-long title and summary", () => {
    expect(validateAnnouncementInput({ ...base, title: "" })).toMatchObject({ ok: false, fieldErrors: { title: expect.any(String) } });
    expect(validateAnnouncementInput({ ...base, title: "x".repeat(81) })).toMatchObject({ ok: false });
    expect(validateAnnouncementInput({ ...base, title: "x".repeat(80) }).ok).toBe(true);
    expect(validateAnnouncementInput({ ...base, summary: "" })).toMatchObject({ ok: false, fieldErrors: { summary: expect.any(String) } });
    expect(validateAnnouncementInput({ ...base, summary: "x".repeat(281) }).ok).toBe(false);
  });

  it.each(["https://x", "//evil.com", "/\\x", "javascript:alert(1)", "job-match", "/a\nb"])("rejects link %j", (link) => {
    expect(validateAnnouncementInput({ ...base, link })).toMatchObject({ ok: false, fieldErrors: { link: expect.any(String) } });
  });

  it("accepts an in-app link and keeps link text only with a link", () => {
    expect(validateAnnouncementInput({ ...base, link: "/job-match", linkText: "Go" })).toMatchObject({
      ok: true,
      value: { link: "/job-match", linkText: "Go" },
    });
    const r = validateAnnouncementInput({ ...base, linkText: "Go" });
    expect(r.ok && r.value.linkText).toBeUndefined();
  });

  it("rejects an over-long link text and a bad label", () => {
    expect(validateAnnouncementInput({ ...base, link: "/x", linkText: "x".repeat(31) }).ok).toBe(false);
    expect(validateAnnouncementInput({ ...base, label: "bogus" })).toMatchObject({ ok: false, fieldErrors: { label: expect.any(String) } });
  });

  it("isInAppPath", () => {
    expect(isInAppPath("/job-match")).toBe(true);
    expect(isInAppPath("/")).toBe(true);
    expect(isInAppPath("//x")).toBe(false);
  });
});
