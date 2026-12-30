/** Server only: the owner's three details shown on the privacy page (settings document "privacySettings"). */
import client from "@/lib/mongodb";
import { resolvedFlags } from "@/lib/export/enabled";
import { logError } from "@/lib/logger";
import { parseSingleEmail } from "@/lib/security/emailAddress";

export interface PrivacySettings {
  operatorName: string;
  contactEmail: string;
  cvRetention: string;
} // "" = missing
export type PrivacyField = keyof PrivacySettings;
export type PrivacyFieldError = "email" | "too-long" | "invalid";
export const PRIVACY_LIMITS = { operatorName: 100, contactEmail: 254, cvRetention: 200 };

const FIELDS: PrivacyField[] = ["operatorName", "contactEmail", "cvRetention"];
const DOC_ID = "privacySettings";
const TTL_MS = 30_000;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

let cache: { value: PrivacySettings; expires: number } | null = null;

export function validatePrivacySettings(
  input: unknown
): { ok: true; value: PrivacySettings } | { ok: false; errors: Partial<Record<PrivacyField, PrivacyFieldError>> } {
  const source = (input ?? {}) as Record<string, unknown>;
  const value: PrivacySettings = { operatorName: "", contactEmail: "", cvRetention: "" };
  const errors: Partial<Record<PrivacyField, PrivacyFieldError>> = {};
  for (const field of FIELDS) {
    const raw = source[field];
    if (typeof raw !== "string") {
      errors[field] = "invalid";
      continue;
    }
    const text = raw.replace(/\r\n?/g, "\n").trim();
    value[field] = text;
    if (!text) continue;
    if (field === "contactEmail") {
      if (!parseSingleEmail(text)) errors[field] = "email";
    } else if (CONTROL.test(field === "cvRetention" ? text.replace(/\n/g, "") : text)) {
      errors[field] = "invalid";
    } else if (text.length > PRIVACY_LIMITS[field]) {
      errors[field] = "too-long";
    }
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

export function missingPrivacyFields(settings: PrivacySettings): PrivacyField[] {
  return FIELDS.filter((field) => !settings[field]);
}

async function collection() {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<{ _id: string } & Partial<PrivacySettings> & { updatedAt?: Date }>("settings");
}

/** Throws when the database cannot answer. */
export async function readPrivacySettings(): Promise<PrivacySettings> {
  const doc = await (await collection()).findOne({ _id: DOC_ID });
  return {
    operatorName: doc?.operatorName ?? "",
    contactEmail: doc?.contactEmail ?? "",
    cvRetention: doc?.cvRetention ?? "",
  };
}

export async function savePrivacySettings(value: PrivacySettings): Promise<void> {
  const { operatorName, contactEmail, cvRetention } = value;
  await (await collection()).updateOne(
    { _id: DOC_ID },
    { $set: { operatorName, contactEmail, cvRetention, updatedAt: new Date() } },
    { upsert: true }
  );
  cache = null;
}

/** The values when the flag is on and all three are set, else null. Never throws. */
export async function getPublishedPrivacy(): Promise<PrivacySettings | null> {
  try {
    if (!(await resolvedFlags()).privacy.page) return null;
    if (!cache || cache.expires <= Date.now()) {
      cache = { value: await readPrivacySettings(), expires: Date.now() + TTL_MS };
    }
    return missingPrivacyFields(cache.value).length ? null : cache.value;
  } catch (error) {
    logError("lib/privacy/settings", error);
    return null;
  }
}
