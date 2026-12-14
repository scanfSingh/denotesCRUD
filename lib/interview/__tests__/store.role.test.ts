const toArray = jest.fn();
const limit = jest.fn(() => ({ toArray }));
const sort = jest.fn(() => ({ limit }));
const find = jest.fn((..._args: unknown[]) => ({ sort }));

jest.mock("mongodb", () => ({
  ObjectId: class {
    constructor(public id: string) {}
  },
}));
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => ({ find }) }) }) },
}));

import { getLatestSessionRole } from "../store";

beforeEach(() => jest.clearAllMocks());

describe("getLatestSessionRole", () => {
  it("projects only the role, newest first, limit 1", async () => {
    toArray.mockResolvedValue([{ role: "Backend Engineer" }]);
    expect(await getLatestSessionRole("507f1f77bcf86cd799439011")).toBe("Backend Engineer");
    expect(find.mock.calls[0][1]).toEqual({ projection: { role: 1 } });
    expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
    expect(limit).toHaveBeenCalledWith(1);
  });

  it("returns null when there is no session or no role", async () => {
    toArray.mockResolvedValue([]);
    expect(await getLatestSessionRole("507f1f77bcf86cd799439011")).toBeNull();
    toArray.mockResolvedValue([{ role: "" }]);
    expect(await getLatestSessionRole("507f1f77bcf86cd799439011")).toBeNull();
  });
});
