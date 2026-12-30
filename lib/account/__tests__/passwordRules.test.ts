import { signupPasswordError } from "../passwordRules";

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
