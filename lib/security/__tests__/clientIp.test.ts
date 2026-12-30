/** @jest-environment node */
import { addressKey, foldAddress, sha256Hex } from "../addressKey";
import { clientIp } from "../clientIp";

const withForwarded = (value: string | null) => ({ get: (name: string) => (name === "x-forwarded-for" ? value : null) });

describe("clientIp", () => {
  it.each([
    ["1.2.3.4", "1.2.3.4"],
    [" 1.2.3.4 , 5.6.7.8", "1.2.3.4"],
    ["", null],
    [" , 5.6.7.8", null],
    [null, null],
  ])("AC-1.4 reads the first forwarded entry: %p", (value, expected) => {
    expect(clientIp(withForwarded(value))).toBe(expected);
  });

  it("AC-1.4 gives null without headers", () => {
    expect(clientIp(null)).toBeNull();
    expect(clientIp(undefined)).toBeNull();
  });
});

describe("addressKey", () => {
  it("AC-1.4 folds A to Z only and does not trim", () => {
    expect(foldAddress(" Ana@X.Com")).toBe(" ana@x.com");
    expect(foldAddress("\u212A@x.com")).toBe("\u212A@x.com");
  });

  it("AC-1.4 is a one-way code, equal for spellings that differ in case", () => {
    expect(addressKey("Ana@X.com")).toMatch(/^[0-9a-f]{64}$/);
    expect(addressKey("Ana@X.com")).toBe(sha256Hex("ana@x.com"));
    expect(addressKey("ana@x.com ")).not.toBe(addressKey("ana@x.com"));
  });
});
