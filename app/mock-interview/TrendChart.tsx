export default function TrendChart({
  points,
  className = "w-full max-w-xs h-12 text-purple-400",
}: {
  points: number[];
  className?: string;
}) {
  if (points.length < 2) return null;
  const w = 240;
  const h = 48;
  const step = w / (points.length - 1);
  const d = points
    .map((s, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(h - ((s - 1) / 9) * h).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} role="img" aria-label={`Score trend: ${points.join(", ")}`}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
