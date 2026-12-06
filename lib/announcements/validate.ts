import {
  ANNOUNCEMENT_LABELS,
  type AnnouncementFieldErrors,
  type AnnouncementInput,
  type AnnouncementLabel,
} from "@/types/announcements";

export const TITLE_MAX = 80;
export const SUMMARY_MAX = 280;
export const LINK_TEXT_MAX = 30;
export const LINK_MAX = 200;

/** A single-slash in-app path: no scheme, no "//", no backslash, no control characters. */
export function isInAppPath(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  if (value.length > LINK_MAX) return false;
  if (value.includes("\\")) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return false;
  return true;
}

export interface ValidAnnouncement {
  title: string;
  summary: string;
  link?: string;
  linkText?: string;
  label: AnnouncementLabel;
}

export function validateAnnouncementInput(
  input: Partial<AnnouncementInput> | null | undefined
): { ok: true; value: ValidAnnouncement } | { ok: false; fieldErrors: AnnouncementFieldErrors } {
  const errors: AnnouncementFieldErrors = {};
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const title = str(input?.title);
  const summary = str(input?.summary);
  const link = str(input?.link);
  const linkText = str(input?.linkText);
  const label = typeof input?.label === "string" ? input.label : "";

  if (!title) errors.title = "Title is required.";
  else if (title.length > TITLE_MAX) errors.title = `Title must be ${TITLE_MAX} characters or fewer.`;

  if (!summary) errors.summary = "Summary is required.";
  else if (summary.length > SUMMARY_MAX) errors.summary = `Summary must be ${SUMMARY_MAX} characters or fewer.`;

  if (link && !isInAppPath(link)) {
    errors.link = "Link must be an in-app path starting with a single / (for example /job-match).";
  }
  if (linkText.length > LINK_TEXT_MAX) errors.linkText = `Link text must be ${LINK_TEXT_MAX} characters or fewer.`;

  if (!(ANNOUNCEMENT_LABELS as readonly string[]).includes(label)) errors.label = "Choose New, Improved or Fix.";

  if (Object.keys(errors).length) return { ok: false, fieldErrors: errors };
  return {
    ok: true,
    value: {
      title,
      summary,
      label: label as AnnouncementLabel,
      ...(link ? { link } : {}),
      ...(link && linkText ? { linkText } : {}),
    },
  };
}
