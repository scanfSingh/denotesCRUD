/** @jest-environment node */
export {};
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: jest.fn() } }));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: {} }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/email", () => ({
  sendPasswordResetEmail: jest.fn(),
  sendTopicSharedEmail: jest.fn(),
  sendFriendRequestEmail: jest.fn(),
  sendTaskAssignedEmail: jest.fn(),
  sendVerificationEmail: jest.fn(),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const actions = require("../actions") as Record<string, unknown>;

it("no longer exports inventory or family actions, and keeps getTasks", () => {
  for (const n of [
    "getInventoryItems", "createInventoryItem", "updateInventoryItem", "deleteInventoryItem",
    "markInventoryItemFinished", "createFamily", "getFamilies", "addMemberToFamily",
    "removeMemberFromFamily", "isUserInFamily",
  ]) expect(actions[n]).toBeUndefined();
  expect(typeof actions.getTasks).toBe("function");
});
