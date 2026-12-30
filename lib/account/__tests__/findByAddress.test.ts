/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));

import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { findByAddress } from "../findByAddress";

type Row = { _id: string; email: string; emailVerified?: boolean; deletingAt?: Date };
const row = (_id: string, email: string, more: Partial<Row> = {}): Row => ({ _id, email, ...more });
const yes = { emailVerified: true };
const closing = { deletingAt: new Date(0) };

/** The id found, or what was reported instead. */
async function find(users: Row[], typed: string) {
  const fake = createFakeDb({ users });
  const match = await findByAddress(fake.db, typed);
  expect(fake.ops).toHaveLength(1);
  return { id: match.user?._id ?? null, exact: match.exact, ambiguous: match.ambiguous };
}
const exact = (id: string) => ({ id, exact: true, ambiguous: false });
const variant = (id: string) => ({ id, exact: false, ambiguous: false });
const none = { id: null, exact: false, ambiguous: false };
const several = { id: null, exact: false, ambiguous: true };

it.each<[string, Row[], string, object]>([
  ["the exact spelling first", [row("1", "Ana@x.com", yes), row("2", "ana@x.com")], "ana@x.com", exact("2")],
  ["the first confirmed of several exact ones", [row("1", "a@x.com"), row("2", "a@x.com", yes), row("3", "a@x.com", yes)], "a@x.com", exact("2")],
  ["the first of several exact unconfirmed ones", [row("1", "a@x.com"), row("2", "a@x.com")], "a@x.com", exact("1")],
  ["a single other letter case", [row("1", "Ana@X.com")], "ana@x.com", variant("1")],
  ["no account", [row("1", "bob@x.com", yes)], "ana@x.com", none],
  ["regular expression characters as text", [row("1", "axb@x.com"), row("2", "A.B+c@x.com")], "a.b+c@x.com", variant("2")],
  ["no part of a longer address", [row("1", "ana@x.com.au"), row("2", "banana@x.com")], "ana@x.com", none],
  ["U+212A as different from k", [row("1", "\u212Aim@x.com")], "kim@x.com", none],
  ["a final newline as different", [row("1", "ana@x.com\n")], "ana@x.com", none],
])("AC-3.8 finds %s", async (_n, users, typed, expected) => {
  expect(await find(users, typed)).toEqual(expected);
});

it.each<[string, Row[], object]>([
  ["none confirmed", [row("1", "Ana@x.com"), row("2", "ANA@x.com")], several],
  ["one confirmed", [row("1", "Ana@x.com"), row("2", "ANA@x.com", yes)], variant("2")],
  ["two confirmed", [row("1", "Ana@x.com", yes), row("2", "ANA@x.com", yes)], several],
  ["one being deleted", [row("1", "Ana@x.com", yes), row("2", "ANA@x.com", closing)], variant("2")],
])("AC-3.9 a third spelling of two accounts, %s", async (_n, users, expected) => {
  expect(await find(users, "ana@x.com")).toEqual(expected);
});
