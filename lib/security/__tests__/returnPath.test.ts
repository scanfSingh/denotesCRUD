/** @jest-environment node */
import { RETURN_PARAM, safeReturnPath } from "../returnPath";

const pathOfLength = (n: number) => `/${"a".repeat(n - 1)}`;

it("AC-1.6 uses the next parameter", () => {
  expect(RETURN_PARAM).toBe("next");
});

it.each([
  ["a path", "/mock-interview", "/mock-interview"],
  ["a path with a query", "/topics?mode=view", "/topics?mode=view"],
  ["a path with a query and hash", "/topics?mode=view#top", "/topics?mode=view#top"],
  ["the home page", "/", "/"],
  ["a path that only starts like api", "/apix", "/apix"],
  ["a path that only starts like login", "/login-help", "/login-help"],
  ["api further down the path", "/topics/api", "/topics/api"],
  ["dot segments inside the app", "/topics/../friends", "/friends"],
  ["an encoded space", "/topics/a%20b", "/topics/a%20b"],
  ["exactly 512 characters", pathOfLength(512), pathOfLength(512)],
])("AC-1.6 keeps %s", (_n, value, expected) => {
  expect(safeReturnPath(value)).toBe(expected);
});

it.each([
  ["a full URL", "https://example.com/topics"],
  ["a path without a leading slash", "topics"],
  ["a leading space", " /topics"],
  ["//host", "//host"],
  ["/.//host", "/.//host"],
  ["/x/..//host", "/x/..//host"],
  ["/%2e//host", "/%2e//host"],
  ["/%2Fhost", "/%2Fhost"],
  ["/./login", "/./login"],
  ["/login", "/login"],
  ["/login with a query", "/login?mode=signup"],
  ["/LOGIN", "/LOGIN"],
  ["encoded login", "/%6Cogin"],
  ["a page under /login", "/login/x"],
  ["/api", "/api"],
  ["a route under /api", "/api/auth/signout"],
  ["/Api/x", "/Api/x"],
  ["encoded api", "/%61pi/x"],
  ["a backslash", "/\\host"],
  ["a backslash in the query", "/topics?a=\\"],
  ["an encoded backslash", "/%5Chost"],
  ["a tab", "/\t/host"],
  ["a newline", "/topics\n"],
  ["a null character", "/topics\u0000"],
  ["a delete character", "/topics\u007f"],
  ["an encoded newline", "/topics%0A"],
  ["a broken encoding", "/%E0%A4%A"],
  ["an empty value", ""],
  ["513 characters", pathOfLength(513)],
  ["null", null],
  ["undefined", undefined],
  ["a value that is not text", ["/topics"] as unknown as string],
])("AC-1.6 leads to / for %s", (_n, value) => {
  expect(safeReturnPath(value)).toBe("/");
});
