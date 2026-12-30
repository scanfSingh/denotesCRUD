import { cleanEventUrl } from "../cleanEventUrl";

const T = "a".repeat(64);
const O = "https://denotes.example";

describe("cleanEventUrl", () => {
  it.each([
    ["reset link", `/reset-password?token=${T}`, "/reset-password"],
    ["confirmation link", `/verify-email?token=${T}`, "/verify-email"],
    ["earlier confirmation route", `/api/auth/verify-email?token=${T}`, "/api/auth/verify-email"],
    ["token repeated and beside other parameters", `/reset-password?a=1&token=${T}&token=${T}#x`, "/reset-password"],
    ["encoded parameter name", `/verify-email?t%6Fken=${T}`, "/verify-email"],
    ["encoded path", `/reset%2Dpassword?token=${T}`, "/reset-password"],
    ["other letter case and trailing slash", `/Reset-Password/?token=${T}`, "/reset-password"],
    ["token in the hash", `/reset-password#token=${T}`, "/reset-password"],
    ["invite page", `/invite/${T}?a=1`, "/invite/[token]"],
    ["invite page, encoded", `/%69nvite/${T}/`, "/invite/[token]"],
    ["login with an invite", `/login?mode=signup&invite=${T}`, "/login"],
    ["login that returns to an invite", `/login?next=%2Finvite%2F${T}`, "/login"],
  ])("AC-4.1 %s: only the page path is kept", (_name, path, expected) => {
    expect(cleanEventUrl(O + path)).toBe(O + expected);
  });

  it.each(["", "not an address", "/reset-password", `${O}/%E0%A4%A`])("AC-4.2 drops an address it cannot read: %p", (url) => {
    expect(cleanEventUrl(url)).toBeNull();
  });

  it.each(["/", "/topics?mode=view#a", "/login", "/login?mode=signup", "/u/ada-l-abc", "/invite", "/reset-password-help?x=1"])(
    "AC-4.5 leaves %s unchanged",
    (path) => {
      expect(cleanEventUrl(O + path)).toBe(O + path);
    }
  );
});
