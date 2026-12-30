/** @jest-environment node */
import fs from "fs";
import path from "path";

const mockFind = jest.fn();
const mockConnect = jest.fn();
const mockClose = jest.fn();
jest.mock("mongodb", () => ({
  MongoClient: class {
    connect = mockConnect;
    close = mockClose;
    db = () => ({ collection: (name: string) => ({ find: (...a: unknown[]) => ({ toArray: () => mockFind(name, ...a) }) }) });
  },
}));
jest.mock("../report-orphan-topics", () => ({ loadDotEnvLocal: jest.fn() }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { findDuplicateEmails, formatReport, main } = require("../report-duplicate-emails");

const USERS = [
  { _id: "1", email: "ana@example.com" },
  { _id: "2", email: "ana@example.com" },
  { _id: "3", email: "Ben@example.com" },
  { _id: "4", email: "ben@example.com" },
  { _id: "5", email: "ben@example.com" },
  { _id: "6", email: "cy@example.com" },
  { _id: "7", email: "\u212Aim@example.com" },
  { _id: "8", email: "kim@example.com" },
  { _id: "9" },
  { _id: "10" },
];

let log: jest.SpyInstance;
let error: jest.SpyInstance;
const OLD_URI = process.env.MONGODB_URI;
beforeEach(() => {
  jest.clearAllMocks();
  process.exitCode = undefined;
  process.env.MONGODB_URI = "mongodb://user:secret@db.invalid";
  log = jest.spyOn(console, "log").mockImplementation(() => {});
  error = jest.spyOn(console, "error").mockImplementation(() => {});
  mockConnect.mockResolvedValue(undefined);
  mockFind.mockResolvedValue(USERS);
});
afterEach(() => {
  jest.restoreAllMocks();
  process.exitCode = undefined;
  if (OLD_URI === undefined) delete process.env.MONGODB_URI;
  else process.env.MONGODB_URI = OLD_URI;
});

it("AC-5.6 groups accounts with one spelling, and accounts that differ only in case", () => {
  expect(findDuplicateEmails(USERS)).toEqual({ same: [["1", "2"]], caseOnly: [["3", "4", "5"]] });
});

it("AC-5.6 prints ids and counts, never addresses", async () => {
  await main();
  expect(mockFind).toHaveBeenCalledWith("users", {}, { projection: { email: 1 } });
  const output = log.mock.calls.join("\n");
  expect(output).toBe(formatReport(findDuplicateEmails(USERS)));
  expect(output).toBe(
    "Same address: 1 group\n  2 accounts: 1, 2\nDifferent only in letter case: 1 group\n  3 accounts: 3, 4, 5"
  );
  expect(process.exitCode).toBeUndefined();
  expect(mockClose).toHaveBeenCalledTimes(1);
});

it("AC-5.6 says so when there are none", () => {
  expect(formatReport(findDuplicateEmails([USERS[0], USERS[5]]))).toBe("No accounts share an address.");
});

it("AC-5.7 ends with exit code 1 without a database address", async () => {
  delete process.env.MONGODB_URI;
  await main();
  expect(process.exitCode).toBe(1);
  expect(mockConnect).not.toHaveBeenCalled();
});

it.each([["connect", mockConnect], ["read", mockFind]])("AC-5.7 ends with exit code 1 when it cannot %s, printing the error name only", async (_n, step) => {
  step.mockRejectedValue(new TypeError("mongodb://user:secret@db.invalid ana@example.com"));
  await main();
  expect(process.exitCode).toBe(1);
  expect(error.mock.calls).toEqual([["Report failed: TypeError"]]);
  expect(log).not.toHaveBeenCalled();
});

it("AC-5.7 has no write operations in its source", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "report-duplicate-emails.js"), "utf8");
  expect(source).not.toMatch(/\.\s*(insert|update|delete|drop|bulkWrite|replaceOne|rename|save|remove)\w*\s*\(/i);
  expect(source).not.toMatch(/findOneAnd|createIndex|aggregate|\$set|\$unset|\$out|\$merge/i);
});
