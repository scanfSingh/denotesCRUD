import { validateShareInput } from "../validate";

const base = { nameFormat: "full", openToWork: false, location: "", linkedinUrl: "" };
const ok = (linkedinUrl: string) => validateShareInput({ ...base, linkedinUrl });

describe("validateShareInput", () => {
  it("accepts valid LinkedIn profile URLs and normalises", () => {
    expect(ok("https://www.linkedin.com/in/x")).toMatchObject({ ok: true, value: { linkedinUrl: "https://www.linkedin.com/in/x" } });
    expect(ok("https://linkedin.com/in/x/")).toMatchObject({ ok: true });
    expect(ok("https://linkedin.com/in/x/?utm=1")).toMatchObject({ ok: true, value: { linkedinUrl: "https://linkedin.com/in/x/" } });
    expect(ok("")).toMatchObject({ ok: true, value: { linkedinUrl: "" } });
  });
  it.each([
    "http://www.linkedin.com/in/x",
    "https://evil.com/in/x",
    "https://linkedin.com/company/x",
    "javascript:alert(1)",
    "https://linkedin.com.evil.com/in/x",
    "https://notlinkedin.com/in/x",
    "https://evil.com/?https://linkedin.com/in/x",
  ])("rejects %s", (url) => {
    expect(ok(url)).toMatchObject({ ok: false, field: "linkedinUrl" });
  });
  it("rejects a location over 80 chars and accepts 80", () => {
    expect(validateShareInput({ ...base, location: "a".repeat(81) })).toMatchObject({ ok: false, field: "location" });
    expect(validateShareInput({ ...base, location: "a".repeat(80) })).toMatchObject({ ok: true });
  });
  it("strips control characters and rejects a bad name format", () => {
    expect(validateShareInput({ ...base, location: "Pune\u0000\u0007" })).toMatchObject({ ok: true, value: { location: "Pune" } });
    expect(validateShareInput({ ...base, nameFormat: "nope" })).toMatchObject({ ok: false, field: "nameFormat" });
  });
  it("confirms a link change only for boolean true", () => {
    expect(validateShareInput({ ...base, acceptLinkChange: true })).toMatchObject({ ok: true, value: { acceptLinkChange: true } });
    for (const acceptLinkChange of [undefined, false, null, "true", 1, {}, [true]]) {
      expect(validateShareInput({ ...base, acceptLinkChange })).toMatchObject({ ok: true, value: { acceptLinkChange: false } });
    }
  });
});
