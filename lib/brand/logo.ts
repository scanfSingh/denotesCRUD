// Single source of truth for the "Note it down" mark geometry.
// Static assets (app/icon.svg, app/apple-icon.svg) are checked against this by a test.

export type LogoVariant = "detailed" | "compact" | "micro";

export const LOGO_VIEWBOX = 64;
export const TILE_RADIUS = LOGO_VIEWBOX * 0.22; // 14.08
// The mockup draws the 64-unit glyph box at 140px inside a 168px tile.
export const GLYPH_SCALE = 140 / 168;

export const LOGO_COLORS = {
  gradientFrom: "#4F46E5",
  gradientTo: "#7C3AED",
  glyph: "#FFFFFF",
  cap: "#C4B5FD",
  dot: "#4F46E5",
  mono: "#000000",
} as const;

export const BOWL_PATH = "M35 45.5A10.5 10.5 0 1 1 35 32.5";

export interface LogoGeometry {
  bowlStrokeWidth: number;
  /** Pen drawn as a rect body plus nib path; null when the pen is a single shape. */
  body: { x: number; y: number; width: number; height: number; rx: number } | null;
  cap: { x: number; y: number; width: number; height: number; rx: number } | null;
  /** Nib path (detailed/compact) or the whole single-shape pen (micro). */
  penPath: string;
  dot: { cx: number; cy: number; r: number } | null;
}

export const LOGO_GEOMETRY: Record<LogoVariant, LogoGeometry> = {
  detailed: {
    bowlStrokeWidth: 6,
    body: { x: 35, y: 9, width: 9, height: 29, rx: 2.5 },
    cap: { x: 35, y: 9, width: 9, height: 6, rx: 2.5 },
    penPath: "M35 38h9l-4.5 10z",
    dot: { cx: 39.5, cy: 47, r: 1.6 },
  },
  compact: {
    bowlStrokeWidth: 7,
    body: { x: 35, y: 9, width: 10, height: 29, rx: 2.5 },
    cap: null,
    penPath: "M35 38h10l-5 10z",
    dot: null,
  },
  micro: {
    bowlStrokeWidth: 8,
    body: null,
    cap: null,
    penPath: "M35 9h10v29l-5 10-5-10z",
    dot: null,
  },
};

/** <=20 micro, 21-32 compact, >=33 detailed. */
export function variantForSize(size: number): LogoVariant {
  if (size <= 20) return "micro";
  if (size <= 32) return "compact";
  return "detailed";
}

/** The tip dot only appears on large marks. */
export function showDotForSize(size: number): boolean {
  return size >= 64;
}
