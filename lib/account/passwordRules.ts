/** The rule a password for a new account breaks, or null. Safe to import in the browser. */
export function signupPasswordError(p: string): string | null {
  if (!p) return "Password is required";
  if (p.length < 8) return "Password must be at least 8 characters";
  if (!/[A-Z]/.test(p)) return "Password must contain at least one uppercase letter";
  if (!/[0-9]/.test(p)) return "Password must contain at least one number";
  return null;
}

/** The rule a password chosen in a reset breaks, or null. */
export function resetPasswordError(p: string): string | null {
  return p.trim().length < 6 ? "Password must be at least 6 characters long" : null;
}
