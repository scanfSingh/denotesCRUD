jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
import { ObjectId } from "mongodb";
import { toInviteView } from "../toView";
import type { InviteDoc } from "../types";

const now = new Date("2026-03-01T00:00:00Z");
const base = (over: Partial<InviteDoc>): InviteDoc =>
  ({
    _id: new ObjectId(),
    inviterId: new ObjectId(),
    type: "email",
    tokenHash: "a".repeat(64),
    status: "pending",
    createdAt: new Date("2026-02-20T00:00:00Z"),
    expiresAt: new Date("2026-03-06T00:00:00Z"),
    purgeAt: new Date("2026-04-06T00:00:00Z"),
    inviteeEmailHash: "b".repeat(64),
    inviteeEmailMasked: "b***@gmail.com",
    ...over,
  }) as InviteDoc;

it("exposes only the whitelisted keys for an email invite", () => {
  const view = toInviteView(base({}), now);
  expect(Object.keys(view).sort()).toEqual(["_id", "createdAt", "expiresAt", "maskedEmail", "status", "type"]);
  expect(view.maskedEmail).toBe("b***@gmail.com");
  const json = JSON.stringify(view);
  expect(json).not.toContain("a".repeat(64));
  expect(json).not.toContain("b".repeat(64));
});

it("link invites carry uses and cap and no nonce or redeemers", () => {
  const view = toInviteView(
    base({ type: "link", status: "active", uses: 3, cap: 25, linkNonce: "nonce123", redeemedBy: [new ObjectId()], inviteeEmailMasked: undefined }),
    now
  );
  expect(Object.keys(view).sort()).toEqual(["_id", "cap", "createdAt", "expiresAt", "status", "type", "uses"]);
  expect(view.uses).toBe(3);
  expect(JSON.stringify(view)).not.toContain("nonce123");
});

it("derives expired from expiresAt for pending and active only", () => {
  const past = new Date("2026-02-25T00:00:00Z");
  expect(toInviteView(base({ expiresAt: past }), now).status).toBe("expired");
  expect(toInviteView(base({ type: "link", status: "active", expiresAt: past }), now).status).toBe("expired");
  expect(toInviteView(base({ status: "accepted", expiresAt: past }), now).status).toBe("accepted");
  expect(toInviteView(base({ status: "revoked", expiresAt: past }), now).status).toBe("revoked");
  expect(toInviteView(base({}), now).status).toBe("pending");
});
