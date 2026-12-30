/** @jest-environment node */
const mockCtor = jest.fn();
const mockConnect = jest.fn();
jest.mock("mongodb", () => ({
  MongoClient: function (this: unknown, ...args: unknown[]) {
    mockCtor(...args);
    return { connect: mockConnect };
  },
}));

/** Loads the module as a freshly started server would. */
function load(use: (client: typeof import("@/lib/mongodb").default) => void) {
  const prev = process.env.MONGODB_URI;
  process.env.MONGODB_URI = "placeholder-uri";
  try {
    jest.isolateModules(() => use(require("@/lib/mongodb").default));
  } finally {
    if (prev === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = prev;
  }
}

beforeEach(() => jest.clearAllMocks());

describe("lib/mongodb options", () => {
  it("waits 10 seconds for a connection and 15 for a server", () => {
    load((client) => void client.connect);
    expect(mockCtor.mock.calls[0][1]).toMatchObject({ connectTimeoutMS: 10_000, serverSelectionTimeoutMS: 15_000 });
  });

  it("tries again on the next request after a failed connection", async () => {
    mockConnect.mockRejectedValueOnce(new Error("no server")).mockResolvedValueOnce("connected");
    let first: Promise<unknown> | undefined;
    let second: Promise<unknown> | undefined;
    load((client) => {
      first = client.connect();
      second = client.connect();
    });
    await expect(first).rejects.toThrow("no server");
    await expect(second).resolves.toBe("connected");
    expect(mockCtor).toHaveBeenCalledTimes(1);
  });

  it("does not relax TLS certificate or hostname checks", () => {
    load((client) => void client.connect);
    expect(mockCtor).toHaveBeenCalledTimes(1);
    const options = mockCtor.mock.calls[0][1] as Record<string, unknown>;
    expect(options).not.toHaveProperty("tlsAllowInvalidCertificates");
    expect(options).not.toHaveProperty("tlsAllowInvalidHostnames");
  });
});

// Keeps these names out of the global scope.
export {};
