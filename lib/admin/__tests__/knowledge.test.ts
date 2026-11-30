/** @jest-environment node */
import { describeHealth, describeIngestResult, parseUrlLines } from "../knowledge";

describe("parseUrlLines", () => {
  it("trims, drops blanks and handles CRLF", () => {
    expect(parseUrlLines("  https://a.test \r\n\n   \nhttps://b.test\n")).toEqual(["https://a.test", "https://b.test"]);
    expect(parseUrlLines("")).toEqual([]);
  });
});

describe("describeHealth", () => {
  it("connected with counts", () => {
    expect(describeHealth({ ok: true, body: { status: "ok", configured: true, vectorCount: 10, pendingVectorCount: 0 } })).toEqual({
      state: "connected",
      chunks: 10,
      pending: 0,
    });
  });
  it("not configured", () => {
    expect(describeHealth({ ok: true, body: { status: "not_configured", configured: false } })).toEqual({ state: "not_configured" });
  });
  it("non-OK and errors are unreachable", () => {
    expect(describeHealth({ ok: false, body: { error: "Unauthorized" } })).toEqual({ state: "unreachable" });
    expect(describeHealth(new Error("network"))).toEqual({ state: "unreachable" });
    expect(describeHealth(undefined)).toEqual({ state: "unreachable" });
    expect(describeHealth({ ok: true, body: { weird: 1 } })).toEqual({ state: "unreachable" });
  });
});

describe("describeIngestResult", () => {
  it("formats the last-run line and failed URLs", () => {
    expect(describeIngestResult({ requested: 3, fetched: 2, chunksStored: 40, failedUrls: ["https://bad.test"] })).toEqual({
      text: "Last run: 2 of 3 pages added, 40 chunks stored",
      failedUrls: ["https://bad.test"],
    });
  });
  it("uses singular forms", () => {
    expect(describeIngestResult({ requested: 1, fetched: 1, chunksStored: 1, failedUrls: [] }).text).toBe(
      "Last run: 1 of 1 page added, 1 chunk stored"
    );
  });
});
