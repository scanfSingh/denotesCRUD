"use server";

import { headers } from "next/headers";
import client from "@/lib/mongodb";
import { logError } from "@/lib/logger";
import { clientIp } from "@/lib/security/clientIp";
import { checkConfirmation, confirmAccount, type ConfirmOutcome, type LinkCheck } from "@/lib/account/confirmation";
import { isResetLinkUsable } from "@/lib/account/passwordReset";

// Actions of the pages opened from an emailed link. The arguments come from the browser, so the
// functions they are passed to take them as unknown.

export async function checkConfirmationLink(token: string): Promise<LinkCheck | { status: "failed" }> {
  try {
    const mongoClient = await client.connect();
    return await checkConfirmation(mongoClient.db(), token);
  } catch (error) {
    logError("action/checkConfirmationLink", error);
    return { status: "failed" };
  }
}

export async function confirmAccountAction(token: string, password: string): Promise<ConfirmOutcome | { status: "failed" }> {
  try {
    const ip = clientIp(await headers());
    const mongoClient = await client.connect();
    return await confirmAccount(mongoClient.db(), token, password, ip);
  } catch (error) {
    logError("action/confirmAccountAction", error);
    return { status: "failed" };
  }
}

export async function checkResetLink(token: string): Promise<{ status: "ready" | "invalid" | "failed" }> {
  try {
    const mongoClient = await client.connect();
    return { status: (await isResetLinkUsable(mongoClient.db(), token)) ? "ready" : "invalid" };
  } catch (error) {
    logError("action/checkResetLink", error);
    return { status: "failed" };
  }
}
