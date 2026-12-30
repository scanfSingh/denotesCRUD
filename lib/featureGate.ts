import { NextResponse } from "next/server";
import { FEATURE_CHECK_FAILED, FEATURE_OFF } from "@/lib/ai/messages";
import { getFeatureFlags } from "@/lib/featureFlagOverrides";
import { logError } from "@/lib/logger";

/**
 * The reply of an API route whose feature is off (404) or could not be checked
 * (503); null when it is on. Uses the stored admin value, or the last one read.
 * The environment default is never a substitute for a failed read, since it
 * could report a live feature as off.
 */
export async function featureGateResponse(path: keyof typeof FEATURE_OFF): Promise<NextResponse | null> {
  try {
    const flags = await getFeatureFlags();
    const enabled = path === "interview.enabled" ? flags.interview.enabled : flags.ragChat.enabled;
    return enabled ? null : NextResponse.json({ error: FEATURE_OFF[path] }, { status: 404 });
  } catch (error) {
    logError("featureGate", error, { status: 503, flag: path });
    return NextResponse.json({ error: FEATURE_CHECK_FAILED }, { status: 503 });
  }
}
