/** Pure helpers for the role and skills in the mock-interview setup form, e.g. prefilled from /job-match. */
export const PREFILL_MAX_ROLE = 80;
export const PREFILL_MAX_SKILLS = 12;
export const PREFILL_MAX_SKILL = 40;

/** Limits of the setup form, counted after trimming; skills are the whole entry. */
export const MAX_ROLE_CHARS = 100;
export const MAX_SKILLS_CHARS = 600;
export const ROLE_TOO_LONG = "ROLE_TOO_LONG";
export const SKILLS_TOO_LONG = "SKILLS_TOO_LONG";

/** Code of the start route's refusal of a missing role. */
export const ROLE_REQUIRED = "ROLE_REQUIRED";
/** Stored by earlier versions when no role was entered. */
const EARLIER_DEFAULT_ROLE = "Software Engineer";

/**
 * The user gave this role: not blank, and not the earlier default. Interviews
 * with a stored minimum were started when a role was already required.
 */
export function isGivenRole(session: { role: string; minAnswersForVerdict?: number }): boolean {
  const role = session.role?.trim();
  if (!role) return false;
  return role !== EARLIER_DEFAULT_ROLE || session.minAnswersForVerdict !== undefined;
}

export interface SetupPrefill {
  role: string;
  skills: string[];
}

function clean(value: string, max: number): string {
  return value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

/** Reads `role` and `skills` (comma separated) from a query string. Never throws. */
export function parseSetupPrefill(search: string | null | undefined): SetupPrefill {
  const empty: SetupPrefill = { role: "", skills: [] };
  if (typeof search !== "string" || !search) return empty;
  try {
    const params = new URLSearchParams(search.length > 4000 ? search.slice(0, 4000) : search);
    const role = clean(params.get("role") ?? "", PREFILL_MAX_ROLE);
    const skills: string[] = [];
    const seen = new Set<string>();
    for (const part of (params.get("skills") ?? "").split(",")) {
      const skill = clean(part, PREFILL_MAX_SKILL);
      const key = skill.toLowerCase();
      if (!skill || seen.has(key)) continue;
      seen.add(key);
      skills.push(skill);
      if (skills.length >= PREFILL_MAX_SKILLS) break;
    }
    return { role, skills };
  } catch {
    return empty;
  }
}

export function buildInterviewHref(role: string, skills: string[]): string {
  const params = new URLSearchParams();
  const r = clean(role, PREFILL_MAX_ROLE);
  if (r) params.set("role", r);
  const s = skills
    .map((x) => clean(x.replace(/,/g, " "), PREFILL_MAX_SKILL))
    .filter(Boolean)
    .slice(0, PREFILL_MAX_SKILLS);
  if (s.length) params.set("skills", s.join(","));
  const qs = params.toString();
  return qs ? `/mock-interview?${qs}` : "/mock-interview";
}
