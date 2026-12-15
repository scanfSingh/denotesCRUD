import { readFileSync } from "fs";
import { join } from "path";
import { maskEmail } from "../maskEmail";
import { maskEmailsInText, clampName, sanitizeStoredName, publicDisplayName } from "../publicUser";

// Shared with the Java port (PublicNamesVectorsTest). Generated from these functions; never hand-edit.
const vectors = JSON.parse(
  readFileSync(join(process.cwd(), "backend/src/test/resources/vectors/public-names.json"), "utf8")
) as {
  maskEmail: { in: string | null; out: string }[];
  maskEmailsInText: { in: string | null; out: string }[];
  clampName: { in: string | null; out: string }[];
  sanitizeStoredName: { in: string | null; out: string }[];
  publicDisplayName: { name: string | null; email: string | null; out: string }[];
};

describe("public name vectors (shared with Java)", () => {
  it.each(vectors.maskEmail.map((v, i) => [i, v] as const))("maskEmail #%i", (_i, v) => {
    expect(maskEmail(v.in)).toBe(v.out);
  });
  it.each(vectors.maskEmailsInText.map((v, i) => [i, v] as const))("maskEmailsInText #%i", (_i, v) => {
    expect(maskEmailsInText(v.in)).toBe(v.out);
  });
  it.each(vectors.clampName.map((v, i) => [i, v] as const))("clampName #%i", (_i, v) => {
    expect(clampName(v.in)).toBe(v.out);
  });
  it.each(vectors.sanitizeStoredName.map((v, i) => [i, v] as const))("sanitizeStoredName #%i", (_i, v) => {
    expect(sanitizeStoredName(v.in)).toBe(v.out);
  });
  it.each(vectors.publicDisplayName.map((v, i) => [i, v] as const))("publicDisplayName #%i", (_i, v) => {
    expect(publicDisplayName({ name: v.name, email: v.email })).toBe(v.out);
  });
});
