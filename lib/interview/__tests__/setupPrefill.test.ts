/** @jest-environment node */
import { buildInterviewHref, isGivenRole, parseSetupPrefill } from "../setupPrefill";

describe("parseSetupPrefill", () => {
  it("trims and parses role and skills", () => {
    expect(parseSetupPrefill("?role=%20Backend%20Dev%20&skills=Node,%20SQL%20,node")).toEqual({
      role: "Backend Dev",
      skills: ["Node", "SQL"],
    });
  });
  it("truncates role to 80 and skills to 12 x 40", () => {
    const skills = Array.from({ length: 20 }, (_, i) => `s${i}${"x".repeat(60)}`).join(",");
    const r = parseSetupPrefill(`?role=${"r".repeat(200)}&skills=${skills}`);
    expect(r.role).toHaveLength(80);
    expect(r.skills).toHaveLength(12);
    expect(r.skills.every((s) => s.length <= 40)).toBe(true);
  });
  it("ignores empty and garbage input", () => {
    expect(parseSetupPrefill("")).toEqual({ role: "", skills: [] });
    expect(parseSetupPrefill(null)).toEqual({ role: "", skills: [] });
    expect(parseSetupPrefill(undefined)).toEqual({ role: "", skills: [] });
    expect(parseSetupPrefill("?%%%&role=&skills=,,,")).toEqual({ role: "", skills: [] });
  });
  it("uses the first value when a param is repeated", () => {
    expect(parseSetupPrefill("?role=a&role=b").role).toBe("a");
  });
});

describe("buildInterviewHref", () => {
  it("round-trips through parseSetupPrefill", () => {
    const href = buildInterviewHref("Data & Analytics Lead", ["C++", "Node.js", "a,b"]);
    expect(href.startsWith("/mock-interview?")).toBe(true);
    expect(parseSetupPrefill(href.split("?")[1])).toEqual({ role: "Data & Analytics Lead", skills: ["C++", "Node.js", "a b"] });
  });
  it("returns the bare path when empty", () => {
    expect(buildInterviewHref("", [])).toBe("/mock-interview");
  });
});

describe("isGivenRole", () => {
  it.each([
    ["Backend Engineer", true],
    ["Senior Software Engineer", true],
    ["", false],
    ["  ", false],
    ["Software Engineer", false],
    [" Software Engineer ", false],
  ])("%p: %p", (role, given) => expect(isGivenRole({ role })).toBe(given));

  it("accepts the earlier default from an interview with a stored minimum, but never a blank role", () => {
    expect(isGivenRole({ role: "Software Engineer", minAnswersForVerdict: 5 })).toBe(true);
    expect(isGivenRole({ role: " ", minAnswersForVerdict: 5 })).toBe(false);
  });
});
