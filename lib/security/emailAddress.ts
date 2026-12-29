const MAX_RAW_LENGTH = 512;
const MAX_EMAIL_LENGTH = 254;
const MAX_LOCAL_LENGTH = 64;
const MAX_LABEL_LENGTH = 63;

// Built with RegExp because the ES5 target does not accept a /u literal. Letters, marks and decimal digits.
const LOCAL_RE = new RegExp("^[\\p{L}\\p{M}\\p{Nd}.!#$%&'*+\\-/=?^_`{|}~]{1,64}$", "u");
const LABEL_RE = new RegExp("^[\\p{L}\\p{M}\\p{Nd}\\-]{1,63}$", "u");

// Lengths are also checked in UTF-16 units, because the /u patterns count code points.
function isLabel(label: string): boolean {
  return (
    label.length <= MAX_LABEL_LENGTH && LABEL_RE.test(label) && label[0] !== "-" && label[label.length - 1] !== "-"
  );
}

function isSingleAddress(value: string): boolean {
  const parts = value.split("@");
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local.length > MAX_LOCAL_LENGTH || !LOCAL_RE.test(local)) return false;
  const labels = domain.split(".");
  return labels.length >= 2 && labels.every(isLabel);
}

/** The trimmed address (case preserved), or null unless the value is exactly one address. */
export function parseSingleEmail(value: unknown): string | null {
  if (typeof value !== "string" || value.length > MAX_RAW_LENGTH) return null;
  const address = value.trim();
  if (!address || address.length > MAX_EMAIL_LENGTH) return null;
  // The NFKC form must be one address too.
  return isSingleAddress(address) && isSingleAddress(address.normalize("NFKC")) ? address : null;
}
