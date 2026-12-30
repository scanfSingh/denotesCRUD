import { resetPasswordError, signupPasswordError } from "../passwordRules";

it.each([
  ["", "Password is required"],
  ["Short1", "Password must be at least 8 characters"],
  ["lowercase1", "Password must contain at least one uppercase letter"],
  ["NoNumbers", "Password must contain at least one number"],
  ["Password1", null],
  [" Password 1 ", null],
])("AC-2.2 checks one rule at a time: %j", (password, error) => {
  expect(signupPasswordError(password)).toBe(error);
});

it.each([
  ["", false],
  ["12345", false],
  ["  12345  ", false],
  ["123456", true],
  [" 12 3456 ", true],
])("AC-3.5 a new password in a reset has 6 characters: %j", (password, ok) => {
  expect(resetPasswordError(password)).toBe(ok ? null : "Password must be at least 6 characters long");
});
