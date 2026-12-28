/** @jest-environment node */
import fs from "fs";
import path from "path";
import { ObjectId } from "mongodb";
import {
  SELF_PARENT_ERROR,
  SUBTREE_PARENT_ERROR,
  isInSubtree,
  isSameParent,
  isSelfParent,
  normalizeParentId,
} from "@/lib/topics/parent";

const A = "507f1f77bcf86cd7994390aa";
const B = "507f1f77bcf86cd7994390bb";
const C = "507f1f77bcf86cd7994390cc";
const OUT = "507f1f77bcf86cd7994390dd";

const tree = (children: Record<string, string[]>) => async (ids: string[]) =>
  ids.flatMap((id) => children[id] ?? []).map((_id) => ({ _id }));

describe("normalizeParentId", () => {
  it("trims, and lowercases only 24-hex ids", () => {
    expect(normalizeParentId(`  ${A.toUpperCase()} \n`)).toBe(A);
    expect(normalizeParentId(" P1 ")).toBe("P1");
    expect(normalizeParentId("   ")).toBe("");
  });
});

describe("isSameParent / isSelfParent", () => {
  it("compares normalised values, including a stored ObjectId or nothing", () => {
    expect(isSameParent(` ${A.toUpperCase()}`, A)).toBe(true);
    expect(isSameParent(A, A.toUpperCase())).toBe(true);
    expect(isSameParent(A, new ObjectId(A))).toBe(true);
    expect(isSameParent(A, undefined)).toBe(false);
    expect(isSameParent(A, null)).toBe(false);
    expect(isSameParent(A, B)).toBe(false);
  });

  it("matches the topic's own id in any case or padding", () => {
    expect(isSelfParent(A, ` ${A.toUpperCase()} `)).toBe(true);
    expect(isSelfParent(A.toUpperCase(), A)).toBe(true);
    expect(isSelfParent(A, B)).toBe(false);
    expect(isSelfParent("", " ")).toBe(false);
  });
});

describe("isInSubtree", () => {
  const find = tree({ [A]: [B], [B]: [C] });

  it("finds children and deeper descendants in any case", async () => {
    expect(await isInSubtree(find, A, B)).toBe(true);
    expect(await isInSubtree(find, A.toUpperCase(), C.toUpperCase())).toBe(true);
    expect(await isInSubtree(find, A, OUT)).toBe(false);
  });

  it("terminates on a loop already stored below the topic", async () => {
    expect(await isInSubtree(tree({ [A]: [B], [B]: [A] }), A, OUT)).toBe(false);
  });

  it("throws on an oversize subtree", async () => {
    const many = Array.from({ length: 10_000 }, (_, i) => `child-${i}`);
    await expect(isInSubtree(tree({ [A]: many }), A, OUT)).rejects.toThrow("topic subtree too large");
  });
});

describe("message parity", () => {
  it("TopicService.java carries the same messages", () => {
    const java = fs.readFileSync(
      path.join(process.cwd(), "backend/src/main/java/com/denotes/api/topics/TopicService.java"),
      "utf8"
    );
    expect(java).toContain(`"${SELF_PARENT_ERROR}"`);
    expect(java).toContain(`"${SUBTREE_PARENT_ERROR}"`);
  });
});
