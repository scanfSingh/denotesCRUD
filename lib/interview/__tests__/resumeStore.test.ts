/** @jest-environment node */
const updateOne = jest.fn();
const deleteOne = jest.fn();

jest.mock("mongodb", () => ({
  ObjectId: class {
    constructor(public id: string) {}
    toString() {
      return this.id;
    }
  },
}));
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => ({ updateOne, deleteOne }) }) }) },
}));

import { deleteUserResume, saveUserResume } from "../resumeStore";

const ID = "507f1f77bcf86cd799439011";

beforeEach(() => jest.resetAllMocks());

describe("saveUserResume", () => {
  it("still works with the old two-field signature", async () => {
    await saveUserResume(ID, { resumeText: "t", resumeFileName: "cv.pdf" });
    const [filter, update, opts] = updateOne.mock.calls[0];
    expect(filter._id.toString()).toBe(ID);
    expect(Object.keys(update.$set).sort()).toEqual(["resumeFileName", "resumeText", "updatedAt"]);
    expect(opts).toEqual({ upsert: true });
  });

  it("stores the optional metadata when given", async () => {
    await saveUserResume(ID, { resumeText: "t", resumeFileName: "cv.pdf", sizeBytes: 10, contentHash: "h", source: "home" });
    expect(updateOne.mock.calls[0][1].$set).toMatchObject({ sizeBytes: 10, contentHash: "h", source: "home" });
  });
});

describe("deleteUserResume", () => {
  it("removes only the caller's document", async () => {
    deleteOne.mockResolvedValue({ deletedCount: 1 });
    expect(await deleteUserResume(ID)).toBe(true);
    expect(deleteOne.mock.calls[0][0]._id.toString()).toBe(ID);
    expect(Object.keys(deleteOne.mock.calls[0][0])).toEqual(["_id"]);
  });

  it("returns false when there was nothing to delete", async () => {
    deleteOne.mockResolvedValue({ deletedCount: 0 });
    expect(await deleteUserResume(ID)).toBe(false);
  });
});
