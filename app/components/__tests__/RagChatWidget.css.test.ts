/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";

const css = fs.readFileSync(path.resolve(__dirname, "../../../styles/globals.css"), "utf8");

it("moves the closed chat button under the page during a live interview, below 64rem only", () => {
  expect(css.match(/data-rag-chat-closed/g)).toHaveLength(1);
  const rule = css.match(/@media \(width < 64rem\) \{\s*([^{}]+)\{([^{}]*)\}\s*\}/);
  expect(rule?.[1].trim()).toBe("body:has([data-live-interview]) [data-rag-chat-closed]");
  expect(rule?.[2]).toMatch(/position:\s*static;/);
  // The same colour as the interview page, so no light strip shows under it.
  expect(rule?.[2]).toMatch(/background:\s*var\(--color-slate-950\);/);
});
