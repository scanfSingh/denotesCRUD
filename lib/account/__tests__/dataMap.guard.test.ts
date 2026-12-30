/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));

import * as fs from "fs";
import * as path from "path";
import { APP_INDEXES } from "@/lib/db/indexes";
import { DATA_STEPS, ENGINE, KEPT } from "../dataMap";

const ROOT = path.resolve(__dirname, "../../..");
/** Files that get the name as a variable. Look at what they do before adding one. */
const VARIABLE_NAMES = ["lib/db/indexes.ts", "lib/export/data.ts", "lib/account/dataMap.ts"];
const KNOWN = new Set([...DATA_STEPS.map((s) => s.collection), ...Object.keys(KEPT), ...ENGINE]);

type Source = { file: string; text: string };

function readSources(): Source[] {
  return ["app", "lib", "backend/src/main"].flatMap((dir) =>
    (fs.readdirSync(path.join(ROOT, dir), { recursive: true }) as string[])
      .map((f) => path.join(dir, f))
      .filter((f) => /\.(ts|tsx|java)$/.test(f) && !/__test/.test(f))
      .map((file) => ({ file, text: fs.readFileSync(path.join(ROOT, file), "utf8") }))
  );
}

/** Problems found: names that nothing in the table covers, and names that cannot be worked out. */
function check(sources: Source[]): { names: Set<string>; problems: string[] } {
  const names = new Set<string>();
  const problems: string[] = [];
  const constant = (text: string, name: string) =>
    new RegExp(`(?:const|String)\\s+${name}(?::\\s*string)?\\s*=\\s*"([^"]+)"`).exec(text)?.[1];
  for (const { file, text } of sources) {
    const call = /(?:\.collection|\bgetCollection)\s*(?:<(?:[^<>()]|<[^<>()]*>)*>)?\(\s*([^),]+?)\s*[,)]/g;
    for (let m = call.exec(text); m; m = call.exec(text)) {
      const argument = m[1];
      const literal = /^["'`]([^"'`$]+)["'`]$/.exec(argument)?.[1];
      const name = literal ?? (/^\w+$/.test(argument)
        ? constant(text, argument) ?? sources.map((s) => (s.text.includes(`export const ${argument} `) ? constant(s.text, argument) : undefined)).find(Boolean)
        : undefined);
      if (name) names.add(name);
      if (!name && !VARIABLE_NAMES.includes(file)) problems.push(`${file}: cannot resolve ${argument}`);
      if (name && !KNOWN.has(name)) problems.push(`${file}: ${name} is not in lib/account/dataMap.ts`);
    }
  }
  return { names, problems };
}

it("every collection in the source is in the table", () => {
  const { names, problems } = check(readSources());
  expect(problems).toEqual([]);
  expect(names.size).toBeGreaterThan(25);
  expect(APP_INDEXES.map((i) => i.collection).filter((c) => !KNOWN.has(c))).toEqual([]);
});

it.each([
  ["an unknown name", 'db.collection("newThing").findOne({})', "newThing is not in"],
  ["an unknown name with a type", 'db\n  .collection<{ _id: string }>("newThing")', "newThing is not in"],
  ["an unknown constant", 'const COLLECTION = "newThing";\ndb.collection<Doc>(COLLECTION)', "newThing is not in"],
  ["an unknown Java constant", 'private static final String THINGS = "newThing";\ndb.getCollection(THINGS)', "newThing is not in"],
  ["a variable", "db.collection(name)", "cannot resolve name"],
  ["an expression", "db.collection(def.collection)", "cannot resolve def.collection"],
])("reports %s", (_n, text, problem) => {
  expect(check([{ file: "lib/new.ts", text }]).problems).toEqual([expect.stringContaining(problem)]);
});
