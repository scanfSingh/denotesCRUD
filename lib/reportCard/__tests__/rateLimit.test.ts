const mockConsume = jest.fn();
jest.mock("@/lib/security/authRateLimit", () => ({
  consumeAuthLimit: (...a: unknown[]) => mockConsume(...a),
  hashKey: (v: string) => `h(${v})`,
}));
import { getRequestIp, limitReportCardImage, limitReportCardPage } from "../rateLimit";

beforeEach(() => mockConsume.mockReset());
const h = (m: Record<string, string>) => ({ get: (k: string) => m[k] ?? null });

describe("rateLimit", () => {
  it("extracts the ip", () => {
    expect(getRequestIp(h({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" }))).toBe("1.1.1.1");
    expect(getRequestIp(h({ "x-real-ip": "3.3.3.3" }))).toBe("3.3.3.3");
    expect(getRequestIp(h({}))).toBe("unknown");
  });
  it("uses hashed keys, never the raw ip", async () => {
    mockConsume.mockResolvedValue({ allowed: true, count: 1 });
    await expect(limitReportCardPage("9.9.9.9")).resolves.toBe(true);
    await limitReportCardImage("9.9.9.9");
    expect(mockConsume).toHaveBeenNthCalledWith(1, "reportcard:page:h(9.9.9.9)", 60, 60000);
    expect(mockConsume).toHaveBeenNthCalledWith(2, "reportcard:og:h(9.9.9.9)", 120, 60000);
  });
  it("reports denial", async () => {
    mockConsume.mockResolvedValue({ allowed: false, count: 61 });
    await expect(limitReportCardPage("1.1.1.1")).resolves.toBe(false);
  });
});
