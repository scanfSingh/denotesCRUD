import { createHash } from "crypto";

/** Lower-cases A to Z only, so no other character changes. Does not trim. */
export function foldAddress(v: string): string {
  return v.replace(/[A-Z]/g, (c) => c.toLowerCase());
}

export function sha256Hex(v: string): string {
  return createHash("sha256").update(v).digest("hex");
}

/** One-way code of an address, the same for every letter case. */
export function addressKey(v: string): string {
  return sha256Hex(foldAddress(v));
}
