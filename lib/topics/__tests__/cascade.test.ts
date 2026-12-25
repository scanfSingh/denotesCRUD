/** @jest-environment node */
import { ObjectId } from "mongodb";
import { collectSubtree, idForms } from "../cascade";

const A = "507f1f77bcf86cd7994390a1";
const B = "507f1f77bcf86cd7994390b2";
const C = "507f1f77bcf86cd7994390c3";

/** children[parent] = child ids */
const finder = (children: Record<string, string[]>) =>
  jest.fn(async (parents: string[]) => parents.flatMap((p) => children[p] ?? []).map((_id) => ({ _id })));

describe("idForms", () => {
  it("gives the string and ObjectId form of each id", () => {
    const forms = idForms([A, B]);
    expect(forms.filter((f) => typeof f === "string")).toEqual([A, B]);
    expect(forms.filter((f) => f instanceof ObjectId).map(String)).toEqual([A, B]);
  });

  it("keeps a non-ObjectId value as a string only", () => {
    expect(idForms(["legacy"])).toEqual(["legacy"]);
  });
});

describe("collectSubtree", () => {
  it("walks every depth and leaves siblings of the root alone", async () => {
    const find = finder({ [A]: [B], [B]: [C], other: ["sibling"] });
    const r = await collectSubtree(find, A);
    expect(r.ids).toEqual([A, B, C]);
    expect(r.descendants.map((d) => d._id)).toEqual([B, C]);
    expect(find).toHaveBeenCalledTimes(3);
  });

  it("stringifies ObjectId child ids", async () => {
    const r = await collectSubtree(
      jest.fn().mockResolvedValueOnce([{ _id: new ObjectId(B) }]).mockResolvedValue([]),
      A
    );
    expect(r.ids).toEqual([A, B]);
  });

  it("terminates on a parent cycle", async () => {
    const find = finder({ [A]: [B], [B]: [A] });
    expect((await collectSubtree(find, A)).ids).toEqual([A, B]);
    expect(find).toHaveBeenCalledTimes(2);
  });

  it("returns only the root when it has no children", async () => {
    expect((await collectSubtree(finder({}), A)).ids).toEqual([A]);
  });

  it("aborts past the cap", async () => {
    await expect(collectSubtree(finder({ [A]: [B], [B]: [C] }), A, 2)).rejects.toThrow("too large");
  });
});
