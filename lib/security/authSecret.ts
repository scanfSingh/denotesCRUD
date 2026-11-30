// Single place that reads the auth secret. Never log or echo the secret value.
// Resolution is lazy (call-time) so importing this module never fails `next build`.

const MIN_SECRET_LENGTH = 32;

// Public in the repo; only usable outside production and never for invites.
const DEV_FALLBACK_SECRET = "denotes-dev-only-insecure-secret-do-not-use-in-production";

const PLACEHOLDER_SECRETS = new Set([
  "your-secret-key-change-in-production",
  "your-secret-key-here",
  "changeme",
  "change-me",
  "secret",
  "password",
  DEV_FALLBACK_SECRET,
]);

let warnedDevFallback = false;
let warnedShortSecret = false;

/** Raw env read: AUTH_SECRET first (matches next-auth v5), then NEXTAUTH_SECRET. No fallback. */
export function getConfiguredAuthSecret(): string | undefined {
  const value = process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim();
  return value || undefined;
}

export function isPlaceholderSecret(value: string): boolean {
  return PLACEHOLDER_SECRETS.has(value.trim().toLowerCase());
}

/** Validated secret for signing sessions. Throws in production when missing or a placeholder. */
export function getAuthSecret(): string {
  const secret = getConfiguredAuthSecret();

  if (process.env.NODE_ENV === "production") {
    if (!secret) {
      throw new Error(
        "Auth secret is not configured. Set AUTH_SECRET or NEXTAUTH_SECRET to a random value " +
          "(generate one with: openssl rand -base64 32) for both Production and Preview environments."
      );
    }
    if (isPlaceholderSecret(secret)) {
      throw new Error(
        "Auth secret is set to a known placeholder value. Set AUTH_SECRET or NEXTAUTH_SECRET to a " +
          "random value (generate one with: openssl rand -base64 32)."
      );
    }
    if (secret.length < MIN_SECRET_LENGTH && !warnedShortSecret) {
      warnedShortSecret = true;
      console.warn(
        `[auth] The configured auth secret is only ${secret.length} characters; use at least ${MIN_SECRET_LENGTH} ` +
          "(openssl rand -base64 32)."
      );
    }
    return secret;
  }

  if (secret) return secret;

  if (!warnedDevFallback) {
    warnedDevFallback = true;
    console.warn(
      "[auth] WARNING: no AUTH_SECRET or NEXTAUTH_SECRET set. Using an insecure development-only secret. " +
        "Never deploy like this; generate a real one with: openssl rand -base64 32"
    );
  }
  return DEV_FALLBACK_SECRET;
}

export function __resetAuthSecretWarningsForTests(): void {
  warnedDevFallback = false;
  warnedShortSecret = false;
}
