import type { NameFormat, ShareInput } from "./types";

export const MAX_LOCATION = 80;
export const MAX_LINKEDIN = 200;
const NAME_FORMATS: NameFormat[] = ["full", "first-last-initial", "first"];
const LINKEDIN_RE = /^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9\-_%.]+\/?(\?.*)?$/;
// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/g;

export type ValidateResult =
  | { ok: true; value: ShareInput }
  | { ok: false; error: string; field: "nameFormat" | "location" | "linkedinUrl" };

/** Returns the normalised URL (query/hash stripped) or null when invalid. */
export function normalizeLinkedInUrl(raw: string): string | null {
  const url = String(raw ?? "").trim();
  if (!url) return "";
  if (url.length > MAX_LINKEDIN || !LINKEDIN_RE.test(url)) return null;
  return url.split(/[?#]/)[0];
}

export function validateShareInput(input: unknown): ValidateResult {
  const raw = (input ?? {}) as Partial<Record<keyof ShareInput, unknown>>;
  const nameFormat = raw.nameFormat as NameFormat;
  if (!NAME_FORMATS.includes(nameFormat)) {
    return { ok: false, field: "nameFormat", error: "Choose how your name is shown." };
  }
  const location = String(raw.location ?? "").replace(CONTROL_RE, "").trim();
  if (location.length > MAX_LOCATION) {
    return { ok: false, field: "location", error: `Keep this under ${MAX_LOCATION} characters.` };
  }
  const linkedinUrl = normalizeLinkedInUrl(String(raw.linkedinUrl ?? ""));
  if (linkedinUrl === null) {
    return {
      ok: false,
      field: "linkedinUrl",
      error: "Enter a LinkedIn profile link like https://www.linkedin.com/in/your-name",
    };
  }
  return {
    ok: true,
    value: {
      nameFormat,
      openToWork: raw.openToWork === true,
      location,
      linkedinUrl,
      acceptLinkChange: raw.acceptLinkChange === true,
    },
  };
}
