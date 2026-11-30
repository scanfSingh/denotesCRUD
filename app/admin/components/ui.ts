/**
 * Shared class strings for the admin area. Solid colours only, with no pill
 * radius, gradient or light-theme colour utilities: the `.mono` theme rewrites
 * those (see specs/changes/admin-console-redesign/design.md, "Theme safety").
 * Focus uses outline, which `.mono` does not override.
 */
export const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export const BTN_OUTLINE = `inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-600 px-4 text-sm font-medium text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;

export const BTN_PRIMARY = `inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-700 px-4 text-sm font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;

export const BTN_DANGER = `inline-flex min-h-11 items-center justify-center rounded-lg bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-600 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;

export const BTN_DANGER_OUTLINE = `inline-flex min-h-11 items-center justify-center rounded-lg border border-red-400 px-4 text-sm font-semibold text-red-300 hover:bg-red-950 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;

export const INPUT = `min-h-11 w-full rounded-lg border border-slate-600 bg-slate-900 px-3 text-sm text-slate-50 placeholder:text-slate-400 ${FOCUS}`;

export const SEGMENT_GROUP = "flex flex-wrap rounded-lg border border-slate-800 bg-slate-900 p-1";

export function segmentClass(pressed: boolean): string {
  return `min-h-11 rounded-md px-3 text-sm ${FOCUS} ${
    pressed ? "bg-indigo-900 font-semibold text-white" : "text-slate-300 hover:bg-slate-800"
  }`;
}
