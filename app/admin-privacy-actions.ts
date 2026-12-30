"use server";

import { revalidatePath } from "next/cache";
import { isCurrentUserAdmin } from "./actions";
import { resolvedFlags } from "@/lib/export/enabled";
import { logError } from "@/lib/logger";
import {
  missingPrivacyFields,
  readPrivacySettings,
  savePrivacySettings,
  validatePrivacySettings,
  type PrivacyField,
  type PrivacyFieldError,
  type PrivacySettings,
} from "@/lib/privacy/settings";

export type PrivacyAdminView = {
  settings: PrivacySettings;
  missing: PrivacyField[];
  flagOn: boolean;
  published: boolean;
};

const NOT_ADMIN = "Admin access required.";

async function toView(settings: PrivacySettings): Promise<PrivacyAdminView> {
  const missing = missingPrivacyFields(settings);
  const flagOn = Boolean((await resolvedFlags()).privacy.page);
  return { settings, missing, flagOn, published: flagOn && missing.length === 0 };
}

export async function getPrivacyAdminData(): Promise<
  { success: true; view: PrivacyAdminView } | { success: false; error: string }
> {
  try {
    if (!(await isCurrentUserAdmin())) return { success: false, error: NOT_ADMIN };
    return { success: true, view: await toView(await readPrivacySettings()) };
  } catch (error) {
    logError("action/getPrivacyAdminData", error);
    return { success: false, error: "Couldn't load the privacy settings. Reload the page." };
  }
}

export async function savePrivacySettingsAction(
  input: PrivacySettings
): Promise<
  | { success: true; view: PrivacyAdminView }
  | { success: false; error?: string; errors?: Partial<Record<PrivacyField, PrivacyFieldError>> }
> {
  try {
    if (!(await isCurrentUserAdmin())) return { success: false, error: NOT_ADMIN };
    const parsed = validatePrivacySettings(input);
    if (!parsed.ok) return { success: false, errors: parsed.errors };
    await savePrivacySettings(parsed.value);
    // The root layout decides whether the links show.
    revalidatePath("/", "layout");
    return { success: true, view: await toView(parsed.value) };
  } catch (error) {
    logError("action/savePrivacySettings", error);
    return { success: false, error: "Couldn't save. Nothing was changed. Try again." };
  }
}
