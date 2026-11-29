// Renders an already-masked email. Server-safe (no "use client").
export default function MaskedEmail({
  masked,
  className,
}: {
  masked: string;
  className?: string;
}) {
  return (
    <span className={className}>
      {masked}
      <span className="sr-only"> (email hidden for privacy)</span>
    </span>
  );
}
