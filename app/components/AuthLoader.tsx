import Logo from "./Logo";

// Full-screen "checking session" panel. Solid slate colours and no rounded-full,
// gradients or <nav>, because the .mono theme rewrites those.
export default function AuthLoader({ label = "Checking your session…" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="auth-loader"
      className="min-h-screen flex flex-col items-center justify-center gap-4 bg-slate-950 text-slate-300"
    >
      <div className="motion-safe:animate-pulse">
        <Logo size={48} />
      </div>
      <svg
        data-testid="auth-loader-spinner"
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        className="h-6 w-6 motion-safe:animate-spin"
      >
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" className="text-slate-700" />
        <path d="M12 3a9 9 0 0 1 9 9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="text-sky-400" />
      </svg>
      <p className="text-sm">{label}</p>
    </div>
  );
}
