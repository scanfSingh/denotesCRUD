/** @jest-environment node */
import fs from "fs";
import path from "path";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { findUntrimmedTopics, formatReport } = require("../report-untrimmed-topics");

describe("findUntrimmedTopics", () => {
  it("reports padded fields and empty titles by user and topic id, without topic text", async () => {
    const report = await findUntrimmedTopics([
      { _id: "t1", userId: "u1", title: "\u00a0secret title", description: "<p>secret body</p>\n" },
      { _id: "t2", userId: "u1", title: "\u3000 ", description: "" },
      { _id: "t3", userId: "u2", title: "", description: "secret body " },
      { _id: "t4", userId: "u2", title: "clean  inner", description: "<p>a</p>" },
      { _id: "t5", userId: "u2", title: 5, description: null },
      { _id: "t6", userId: "u2" },
    ]);
    expect(report).toEqual({
      u1: { t1: ["title", "description"], t2: ["title", "emptyTitle"] },
      u2: { t3: ["description", "emptyTitle"] },
    });
    const output = formatReport(report);
    expect(output).toContain("user u1\n  topic t1: title, description");
    expect(output).not.toContain("secret");
  });

  it("says so when nothing is found", async () => {
    expect(formatReport(await findUntrimmedTopics([]))).toBe("No untrimmed topic text found.");
  });

  it("never writes", () => {
    const source = fs.readFileSync(path.join(__dirname, "../report-untrimmed-topics.js"), "utf8");
    expect(source).not.toMatch(/\b(insert|update|delete|replace|bulkWrite|drop|findOneAnd|createIndex)\w*\s*\(/);
  });
});
