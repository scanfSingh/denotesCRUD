/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn() }));
jest.mock("@/lib/auth", () => ({ auth: jest.fn().mockResolvedValue({ user: { id: "u1" } }) }));
jest.mock("@/lib/rag/history", () => ({ clearSession: jest.fn() }));

import { NextRequest } from "next/server";
import { clearSession } from "@/lib/rag/history";
import { POST } from "../route";

const req = (body: unknown) => ({ json: async () => body }) as unknown as NextRequest;

beforeEach(() => (clearSession as jest.Mock).mockClear());

it.each([undefined, null, "", "s".repeat(101), 5, { $ne: null }])("refuses the session id %j", async (sessionId) => {
  const res = await POST(req({ sessionId }));
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: "'sessionId' must be a string of 1 to 100 characters" });
  expect(clearSession).not.toHaveBeenCalled();
});

it("clears the user's conversation", async () => {
  const sessionId = "s".repeat(100);
  const res = await POST(req({ sessionId }));
  expect(res.status).toBe(200);
  expect(clearSession).toHaveBeenCalledWith("u1", sessionId);
});
