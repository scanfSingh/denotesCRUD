/** @jest-environment node */
import { card, SENTINEL } from "@/lib/reportCard/__testutils__/fixture";

let captured: { element: unknown; opts: unknown } | null = null;
jest.mock("next/og", () => ({
  ImageResponse: class {
    constructor(element: unknown, opts: unknown) {
      captured = { element, opts };
    }
  },
}));
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a) }));
const mockHeaders = jest.fn();
const mockGet = jest.fn();
const mockLimit = jest.fn();
jest.mock("next/headers", () => ({ headers: () => mockHeaders() }));
jest.mock("@/lib/reportCard/store", () => ({ getActiveReportCardBySlug: (...a: unknown[]) => mockGet(...a) }));
jest.mock("@/lib/reportCard/rateLimit", () => ({
  getRequestIp: () => "1.2.3.4",
  limitReportCardImage: (...a: unknown[]) => mockLimit(...a),
}));
const mockFlags = jest.fn();
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: () => mockFlags() }));

import Image, { dynamic, runtime, size } from "../opengraph-image";

const params = Promise.resolve({ slug: "ada-l-abcdefghi" });

function texts(node: unknown, out: string[] = []): string[] {
  if (node == null || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") out.push(String(node));
  else if (Array.isArray(node)) node.forEach((n) => texts(n, out));
  else texts((node as { props?: { children?: unknown } }).props?.children, out);
  return out;
}

beforeEach(() => {
  captured = null;
  jest.clearAllMocks();
  mockFlags.mockResolvedValue({ jobReady: { reportCard: true } });
  mockHeaders.mockResolvedValue({ get: () => null });
  mockLimit.mockResolvedValue(true);
  mockGet.mockResolvedValue(card());
});

const expectHeaders = (h: Headers) => {
  expect(h.get("Cache-Control")).toBe("private, no-store");
  expect(h.get("X-Robots-Tag")).toBe("noindex");
};

describe("opengraph image", () => {
  it("is a node runtime 1200x627 image with the name, role and score", async () => {
    expect(runtime).toBe("nodejs");
    expect(size).toEqual({ width: 1200, height: 627 });
    await Image({ params });
    expect(dynamic).toBe("force-dynamic");
    expect(captured!.opts).toMatchObject({ width: 1200, height: 627 });
    expectHeaders(new Headers((captured!.opts as { headers: Record<string, string> }).headers));
    const t = texts(captured!.element).join(" ");
    expect(t).toContain("VERIFIED JOB READY");
    expect(t).toContain("Ada L.");
    expect(t).toContain("Backend Engineer");
    expect(t).toContain("8.6/10");
    expect(t).toContain("denotes - tap to see the full report");
    for (const v of Object.values(SENTINEL)) expect(t).not.toContain(v);
  });
  it("404 for a missing or inactive card", async () => {
    mockGet.mockResolvedValue(null);
    const res = (await Image({ params })) as Response;
    expect(res.status).toBe(404);
    expectHeaders(res.headers);
  });
  it("404 without reading a card when the admin turns Report Card off", async () => {
    mockFlags.mockResolvedValue({ jobReady: { reportCard: false } });
    const res = (await Image({ params })) as Response;
    expect(res.status).toBe(404);
    expectHeaders(res.headers);
    expect(mockGet).not.toHaveBeenCalled();
  });
  it("still renders with the interview flags off", async () => {
    mockFlags.mockResolvedValue({ jobReady: { reportCard: true }, interview: { enabled: false } });
    await Image({ params });
    expect(captured).not.toBeNull();
  });
  it("429 with Retry-After when limited, before loading the card", async () => {
    mockLimit.mockResolvedValue(false);
    const res = (await Image({ params })) as Response;
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("60");
    expectHeaders(res.headers);
    expect(mockGet).not.toHaveBeenCalled();
  });
  it.each([
    ["request headers", mockHeaders],
    ["limit", mockLimit],
    ["card", mockGet],
  ])("500 with the same headers when reading the %s fails", async (_name, dep) => {
    const error = new Error("down");
    dep.mockRejectedValue(error);
    const res = (await Image({ params })) as Response;
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("Something went wrong");
    expectHeaders(res.headers);
    expect(mockLogError.mock.calls).toEqual([["app/u/opengraph-image", error]]);
  });
});
