import { JD_MAX, JD_MIN } from "./types";

export type JdValidation = { ok: true; value: string } | { ok: false; error: string };

/** Trim, strip control characters, then enforce JD_MIN..JD_MAX characters. */
export function validateJd(input: unknown): JdValidation {
  if (typeof input !== "string") return { ok: false, error: "Paste a job description." };
  const value = input
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim();
  if (value.length < JD_MIN) {
    return { ok: false, error: `Paste at least ${JD_MIN} characters of the job description.` };
  }
  if (value.length > JD_MAX) {
    return { ok: false, error: `The job description is too long. Keep it under ${JD_MAX} characters.` };
  }
  return { ok: true, value };
}
