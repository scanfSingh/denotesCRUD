/** @jest-environment node */
const mockUserId = jest.fn();
jest.mock("@/app/actions", () => ({ getCurrentUserId: () => mockUserId() }));
const mockFlags = jest.fn();
jest.mock("@/lib/export/enabled", () => ({ resolvedFlags: () => mockFlags() }));
const mockInfo = jest.fn();
const mockSend = jest.fn();
const mockConfirm = jest.fn();
jest.mock("@/lib/account/confirm", () => ({
  getDeletionInfo: (...a: unknown[]) => mockInfo(...a),
  sendDeletionCode: (...a: unknown[]) => mockSend(...a),
  confirmDeletion: (...a: unknown[]) => mockConfirm(...a),
}));

import { featureFlags } from "@/lib/featureFlags";
import { deleteMyAccount, getMyDeletionInfo, sendMyDeletionCode } from "../account-actions";

const ID = "a".repeat(24);
const input = { word: "DELETE", password: "p" };
const flag = (selfDeletion: boolean) => mockFlags.mockResolvedValue({ account: { selfDeletion } });
const expectNoWork = () => [mockInfo, mockSend, mockConfirm].forEach((m) => expect(m).not.toHaveBeenCalled());

beforeEach(() => {
  jest.resetAllMocks();
  mockUserId.mockResolvedValue(ID);
  flag(true);
});

it("the flag is off by default", () => {
  expect(featureFlags.account.selfDeletion).toBe(false);
});

it("with the flag off, every action answers off and does nothing", async () => {
  flag(false);
  expect(await getMyDeletionInfo()).toEqual({ status: "off" });
  expect(await sendMyDeletionCode()).toEqual({ status: "off" });
  expect(await deleteMyAccount(input)).toEqual({ status: "refused", errors: ["off"] });
  expect(mockUserId).not.toHaveBeenCalled();
  expectNoWork();
});

it("without a session, every action answers signed-out and does nothing", async () => {
  mockUserId.mockResolvedValue(null);
  for (const answer of [await getMyDeletionInfo(), await sendMyDeletionCode(), await deleteMyAccount(input)]) {
    expect(answer).toEqual({ status: "signed-out" });
  }
  expectNoWork();
});

it("acts on the session user only", async () => {
  await getMyDeletionInfo();
  await sendMyDeletionCode();
  await deleteMyAccount({ ...input, userId: "b".repeat(24) } as typeof input);
  expect(mockInfo).toHaveBeenCalledWith(ID);
  expect(mockSend).toHaveBeenCalledWith(ID);
  expect(mockConfirm).toHaveBeenCalledWith(ID, expect.objectContaining(input));
});
