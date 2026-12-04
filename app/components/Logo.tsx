import { useId } from "react";
import {
  BOWL_PATH,
  GLYPH_SCALE,
  LOGO_COLORS,
  LOGO_GEOMETRY,
  LOGO_VIEWBOX,
  TILE_RADIUS,
  showDotForSize,
  variantForSize,
  type LogoVariant,
} from "@/lib/brand/logo";

interface LogoProps {
  size?: number;
  variant?: LogoVariant;
  showWordmark?: boolean;
  className?: string;
  wordmarkClassName?: string;
  /** Draws the bowl on and glides the pen (CSS, motion-safe only); omits the tip dot. */
  animated?: boolean;
}

export default function Logo({
  size = 32,
  variant,
  showWordmark = false,
  className = "",
  wordmarkClassName = "",
  animated = false,
}: LogoProps) {
  const gradientId = useId();
  const v = variant ?? variantForSize(size);
  const g = LOGO_GEOMETRY[v];
  const showDot = !animated && g.dot !== null && showDotForSize(size);
  const c = LOGO_COLORS;
  const mid = LOGO_VIEWBOX / 2;

  const a11y = showWordmark
    ? ({ "aria-hidden": true, focusable: "false" } as const)
    : ({ role: "img", "aria-label": "denotes" } as const);

  const pen = (
    <>
      {g.body ? <rect {...g.body} fill={c.glyph} /> : null}
      {g.cap ? <rect {...g.cap} fill={c.cap} className="mono:fill-white" /> : null}
      <path d={g.penPath} fill={c.glyph} />
    </>
  );

  const svg = (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${LOGO_VIEWBOX} ${LOGO_VIEWBOX}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={showWordmark ? "shrink-0" : `shrink-0 ${className}`.trim()}
      {...a11y}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c.gradientFrom} />
          <stop offset="1" stopColor={c.gradientTo} />
        </linearGradient>
      </defs>
      <rect
        width={LOGO_VIEWBOX}
        height={LOGO_VIEWBOX}
        rx={TILE_RADIUS}
        fill={`url(#${gradientId})`}
        className="logo-tile-gradient mono:hidden"
      />
      <rect
        width={LOGO_VIEWBOX}
        height={LOGO_VIEWBOX}
        rx={TILE_RADIUS}
        fill={c.mono}
        className="logo-tile-solid hidden mono:block"
      />
      <g transform={`translate(${mid} ${mid}) scale(${GLYPH_SCALE}) translate(${-mid} ${-mid})`}>
        <path
          d={BOWL_PATH}
          stroke={c.glyph}
          strokeWidth={g.bowlStrokeWidth}
          strokeLinecap="round"
          className={animated ? "logo-anim-bowl" : undefined}
        />
        {animated ? <g className="logo-anim-pen">{pen}</g> : pen}
        {showDot && g.dot ? <circle {...g.dot} fill={c.dot} className="mono:fill-black" /> : null}
      </g>
    </svg>
  );

  if (!showWordmark) return svg;

  return (
    <span className={`inline-flex items-center gap-2 ${className}`.trim()}>
      {svg}
      <span className={wordmarkClassName}>denotes</span>
    </span>
  );
}

export { Logo };
