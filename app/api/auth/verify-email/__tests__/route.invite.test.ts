/** @jest-environment node */
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));

import { NextRequest } from "next/server";
import { GET } from "../route";

const open = async (query: string) => {
  const res = await GET(new NextRequest(`https://denotes.test/api/auth/verify-email${query}`));
  expect(res.status).toBe(307);
  return res.headers.get("location");
};

afterEach(() => {
  // Opening the link reads and writes nothing, so it confirms no account and redeems no invite.
  expect(mockConnect).not.toHaveBeenCalled();
});

it("AC-2.4 AC-2.7 goes to the confirmation page with the token", async () => {
  expect(await open(`?token=${"a".repeat(64)}`)).toBe(`https://denotes.test/verify-email?token=${"a".repeat(64)}`);
});

it("AC-2.7 encodes the token and passes on nothing else", async () => {
  expect(await open("?token=a%26next%3D%2Fx%23y&other=1")).toBe("https://denotes.test/verify-email?token=a%26next%3D%2Fx%23y");
});

it.each(["", "?token="])("AC-2.7 goes to the page without a token: %j", async (query) => {
  expect(await open(query)).toBe("https://denotes.test/verify-email");
});
