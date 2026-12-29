/** @jest-environment node */
import { ObjectId } from "mongodb";
import { normalizeAssigneeId } from "../assignee";

const ID = "507f1f77bcf86cd7994390ab";

describe("normalizeAssigneeId", () => {
  it("maps null and undefined to an empty string", () => {
    expect(normalizeAssigneeId(null)).toBe("");
    expect(normalizeAssigneeId(undefined)).toBe("");
    expect(normalizeAssigneeId("  \u00a0 ")).toBe("");
  });

  it("stringifies an ObjectId", () => {
    expect(normalizeAssigneeId(new ObjectId(ID))).toBe(ID);
  });

  it("trims and lower-cases padded upper-case hex", () => {
    expect(normalizeAssigneeId(` \u00a0${ID.toUpperCase()}\n`)).toBe(ID);
  });

  it("trims a non-hex string but keeps its case", () => {
    expect(normalizeAssigneeId("  Nope ")).toBe("Nope");
  });
});
