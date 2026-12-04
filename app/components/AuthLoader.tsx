import Logo from "./Logo";

// Full-screen "checking session" panel. Solid slate colours and no rounded-full,
// gradients or <nav>, because the .mono theme rewrites those.
export default function AuthLoader({ label = "Checking your session…" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="auth-loader"
      className="min-h-screen flex flex-col items-center justify-center gap-6 bg-slate-950 text-slate-300"
    >
      <Logo size={96} animated />
      <span className="sr-only">{label}</span>
      <p aria-hidden="true" className="text-sm">
        Getting your notes ready…
      </p>
    </div>
  );
}
