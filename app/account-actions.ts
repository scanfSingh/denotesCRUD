"use server";

import { getCurrentUserId } from "@/app/actions";
import { confirmDeletion, getDeletionInfo, sendDeletionCode } from "@/lib/account/confirm";
import type { DeleteAccountInput, DeleteAccountResult, DeletionInfo, SendCodeResult } from "@/lib/account/types";
import { resolvedFlags } from "@/lib/export/enabled";

const isOn = async () => (await resolvedFlags()).account.selfDeletion;

export async function getMyDeletionInfo(): Promise<DeletionInfo> {
  if (!(await isOn())) return { status: "off" };
  const userId = await getCurrentUserId();
  return userId ? getDeletionInfo(userId) : { status: "signed-out" };
}

export async function sendMyDeletionCode(): Promise<SendCodeResult> {
  if (!(await isOn())) return { status: "off" };
  const userId = await getCurrentUserId();
  return userId ? sendDeletionCode(userId) : { status: "signed-out" };
}

export async function deleteMyAccount(input: DeleteAccountInput): Promise<DeleteAccountResult> {
  if (!(await isOn())) return { status: "refused", errors: ["off"] };
  const userId = await getCurrentUserId();
  return userId ? confirmDeletion(userId, input) : { status: "signed-out" };
}
