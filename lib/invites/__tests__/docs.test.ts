import fs from "fs";
import path from "path";

const root = path.resolve(__dirname, "../../..");
const read = (f: string) => fs.readFileSync(path.join(root, f), "utf8");

it("FEATURE_FLAGS.md documents the invites flag", () => {
  expect(read("FEATURE_FLAGS.md")).toContain("NEXT_PUBLIC_FF_INVITES");
});

it("INVITES_SETUP.md names the secret and every index", () => {
  const doc = read("INVITES_SETUP.md");
  expect(doc).toContain("INVITE_TOKEN_SECRET");
  expect(doc).toContain("{ tokenHash: 1 }");
  expect(doc).toContain("{ inviterId: 1, inviteeEmailHash: 1 }");
  expect(doc).toContain("partialFilterExpression");
  expect(doc).toContain("{ inviterId: 1, createdAt: -1 }");
  expect(doc).toContain("{ inviteeEmailHash: 1, status: 1 }");
  expect(doc).toContain("expireAfterSeconds: 0");
});

it("pointers exist in SECURITY_NOTES.md and EMAIL_SETUP.md", () => {
  expect(read("SECURITY_NOTES.md")).toContain("INVITES_SETUP.md");
  expect(read("EMAIL_SETUP.md")).toContain("INVITES_SETUP.md");
});
