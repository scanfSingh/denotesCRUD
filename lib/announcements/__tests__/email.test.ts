/** @jest-environment node */
import { buildAnnouncementEmail } from "../email";

beforeAll(() => {
  process.env.NEXTAUTH_URL = "https://denotes.example/";
});

const input = {
  title: "Job match",
  summary: "Paste a job & compare",
  label: "new" as const,
  link: "/job-match",
  firstName: "Asha",
  unsubscribeToken: "tok.en",
};

describe("buildAnnouncementEmail", () => {
  it("has the subject, label, greeting, absolute CTA and unsubscribe link", () => {
    const e = buildAnnouncementEmail(input);
    expect(e.subject).toBe("New on denotes: Job match");
    expect(e.html).toContain("New");
    expect(e.html).toContain("Hi Asha,");
    expect(e.html).toContain("https://denotes.example/job-match");
    expect(e.html).toContain("Try it");
    expect(e.html).toContain("https://denotes.example/api/announcements/unsubscribe?t=tok.en");
    expect(e.text).toContain("https://denotes.example/job-match");
  });

  it("sets the one-click headers", () => {
    const e = buildAnnouncementEmail(input);
    expect(e.headers["List-Unsubscribe"]).toBe("<https://denotes.example/api/announcements/unsubscribe?t=tok.en>");
    expect(e.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });

  it("escapes admin-authored text and falls back to home and a generic greeting", () => {
    const e = buildAnnouncementEmail({
      ...input,
      title: "<script>x</script>",
      summary: '"><img src=x>',
      link: undefined,
      firstName: "",
    });
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;");
    expect(e.html).not.toContain("<img");
    expect(e.html).toContain("Hi there,");
    expect(e.html).toContain('href="https://denotes.example/"');
  });
});
