/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a) }));
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));
jest.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }) }));
const mockCheck = jest.fn();
const mockConfirm = jest.fn();
jest.mock("@/lib/account/confirmation", () => ({
  checkConfirmation: (...a: unknown[]) => mockCheck(...a),
  confirmAccount: (...a: unknown[]) => mockConfirm(...a),
}));
const mockResetUsable = jest.fn();
jest.mock("@/lib/account/passwordReset", () => ({ isResetLinkUsable: (...a: unknown[]) => mockResetUsable(...a) }));

import { checkConfirmationLink, checkResetLink, confirmAccountAction } from "../account-link-actions";

const TOKEN = "a".repeat(64);
const db = {};

beforeEach(() => {
  jest.resetAllMocks();
  mockConnect.mockResolvedValue({ db: () => db });
});

it("AC-2.2 passes on the result of the check", async () => {
  mockCheck.mockResolvedValue({ status: "ready", email: "ana@example.com" });
  expect(await checkConfirmationLink(TOKEN)).toEqual({ status: "ready", email: "ana@example.com" });
  expect(mockCheck).toHaveBeenCalledWith(db, TOKEN);
});

it("AC-2.2 confirms with the password and the client's address", async () => {
  mockConfirm.mockResolvedValue({ status: "confirmed", email: "ana@example.com" });
  expect(await confirmAccountAction(TOKEN, "Password1")).toEqual({ status: "confirmed", email: "ana@example.com" });
  expect(mockConfirm).toHaveBeenCalledWith(db, TOKEN, "Password1", "203.0.113.7");
});

it.each([[true, "ready"], [false, "invalid"]])("AC-3.7 says whether a reset link can be used: %s", async (usable, status) => {
  mockResetUsable.mockResolvedValue(usable);
  expect(await checkResetLink(TOKEN)).toEqual({ status });
  expect(mockResetUsable).toHaveBeenCalledWith(db, TOKEN);
});

it("AC-4.7 gives failed and logs once, without the token or password", async () => {
  mockConnect.mockRejectedValue(new Error("down"));
  expect(await checkConfirmationLink(TOKEN)).toEqual({ status: "failed" });
  expect(await confirmAccountAction(TOKEN, "Password1")).toEqual({ status: "failed" });
  expect(await checkResetLink(TOKEN)).toEqual({ status: "failed" });
  expect(mockLogError).toHaveBeenCalledTimes(3);
  expect(JSON.stringify(mockLogError.mock.calls)).not.toMatch(/aaaa|Password1/);
});
