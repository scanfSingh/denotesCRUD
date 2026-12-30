/** @jest-environment node */
import { parseResumeFile } from "../resumeParser";

jest.mock("pdf-parse", () => ({ __esModule: true, default: jest.fn().mockRejectedValue(new Error("bad XRef entry")) }));
jest.mock("mammoth", () => ({ extractRawText: jest.fn().mockRejectedValue(new Error("end of central directory")) }));

describe("a CV file that can't be read", () => {
  it.each(["cv.pdf", "cv.docx"])("%s gives a clear text without library details", async (name) => {
    await expect(parseResumeFile(new File(["x"], name))).rejects.toThrow(
      /^We couldn't read that file\. Save it again as a PDF or Word \(\.docx\) file and try once more\.$/
    );
  });

  it("keeps its own texts for unsupported and empty files", async () => {
    await expect(parseResumeFile(new File(["x"], "cv.doc"))).rejects.toThrow(/Legacy \.doc/);
    await expect(parseResumeFile(new File([" "], "cv.txt"))).rejects.toThrow(/readable text/);
  });
});
