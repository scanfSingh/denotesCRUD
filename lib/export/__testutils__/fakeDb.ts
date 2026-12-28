/** In-memory stand-in for the Mongo driver that applies equality and $or filters. */
import { ObjectId } from "mongodb";

type Doc = Record<string, unknown>;

export const OWNER = "a".repeat(24);
export const OTHER = "b".repeat(24);
export const oid = (id: string) => new ObjectId(id);
export const hex = (n: number) => n.toString(16).padStart(24, "0");

const same = (a: unknown, b: unknown) =>
  a instanceof ObjectId || b instanceof ObjectId
    ? a instanceof ObjectId && b instanceof ObjectId && a.equals(b)
    : a === b;

function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([k, v]) =>
    k === "$or" ? (v as Doc[]).some((f) => matches(doc, f)) : same(doc[k], v)
  );
}

export function fakeMongo() {
  const data: Record<string, Doc[]> = {};
  const calls: { collection: string; filter: Doc }[] = [];
  let failing: string | null = null;
  const collection = (name: string) => {
    const run = (filter: Doc) => {
      calls.push({ collection: name, filter });
      if (failing === name) throw new Error("query failed");
      return (data[name] ?? []).filter((d) => matches(d, filter));
    };
    return {
      find: (filter: Doc) => ({ toArray: async () => run(filter) }),
      findOne: async (filter: Doc) => run(filter)[0] ?? null,
    };
  };
  return {
    data,
    calls,
    fail: (name: string | null) => (failing = name),
    reset() {
      for (const k of Object.keys(data)) delete data[k];
      calls.length = 0;
      failing = null;
    },
    client: { connect: async () => ({ db: () => ({ collection }) }) },
  };
}
