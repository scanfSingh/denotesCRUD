/** @jest-environment node */
const mockCtor = jest.fn();
jest.mock("mongodb", () => ({
  MongoClient: function (this: unknown, ...args: unknown[]) {
    mockCtor(...args);
    return { connect: jest.fn() };
  },
}));

describe("lib/mongodb options", () => {
  it("does not relax TLS certificate or hostname checks", () => {
    const prev = process.env.MONGODB_URI;
    process.env.MONGODB_URI = "placeholder-uri";
    try {
      jest.isolateModules(() => {
        const client = require("@/lib/mongodb").default;
        void client.connect;
      });
    } finally {
      if (prev === undefined) delete process.env.MONGODB_URI;
      else process.env.MONGODB_URI = prev;
    }
    expect(mockCtor).toHaveBeenCalledTimes(1);
    const options = mockCtor.mock.calls[0][1] as Record<string, unknown>;
    expect(options).not.toHaveProperty("tlsAllowInvalidCertificates");
    expect(options).not.toHaveProperty("tlsAllowInvalidHostnames");
  });
});
