/**
 * In-memory stand-in for the session collection. It applies the real filters
 * and updates, so a write that the filter refuses is really refused. Anything
 * it does not know throws instead of matching silently.
 */
import { ObjectId } from "mongodb";

type Doc = Record<string, unknown>;

const isPlain = (v: unknown): v is Doc =>
  typeof v === "object" && v !== null && Object.getPrototypeOf(v) === Object.prototype;

function clone<T>(value: T): T {
  if (Array.isArray(value)) return value.map(clone) as T;
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (isPlain(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clone(v)])) as T;
  return value;
}

function get(doc: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((at, key) => (at as Doc | null | undefined)?.[key], doc);
}

function same(a: unknown, b: unknown): boolean {
  if (a instanceof ObjectId && b instanceof ObjectId) return a.equals(b);
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (b === null) return a === null || a === undefined;
  return a === b;
}

function matchesValue(value: unknown, condition: unknown): boolean {
  if (condition instanceof RegExp) return typeof value === "string" && condition.test(value);
  if (!isPlain(condition)) return same(value, condition);
  return Object.entries(condition).every(([op, arg]) => {
    switch (op) {
      case "$exists":
        return (value !== undefined) === arg;
      case "$ne":
        return !same(value, arg);
      case "$lte":
        return value instanceof Date && arg instanceof Date && value.getTime() <= arg.getTime();
      case "$gt":
        return value instanceof Date && arg instanceof Date && value.getTime() > arg.getTime();
      case "$size":
        return Array.isArray(value) && value.length === arg;
      case "$not":
        return !matchesValue(value, arg);
      case "$elemMatch":
        return Array.isArray(value) && value.some((item) => matches(item as Doc, arg as Doc));
      default:
        throw new Error(`fakeSessions: unknown operator ${op}`);
    }
  });
}

export function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([key, condition]) => {
    if (key === "$or") return (condition as Doc[]).some((f) => matches(doc, f));
    if (key.startsWith("$")) throw new Error(`fakeSessions: unknown operator ${key}`);
    return matchesValue(get(doc, key), condition);
  });
}

function write(doc: Doc, path: string, value: unknown): void {
  const keys = path.split(".");
  const last = keys.pop() as string;
  let at = doc;
  for (const key of keys) {
    if (at[key] === undefined) at[key] = {};
    if (typeof at[key] !== "object" || at[key] === null) throw new Error(`Cannot create field in ${path}`);
    at = at[key] as Doc;
  }
  if (Array.isArray(at)) while (at.length < Number(last)) at.push(null);
  if (value === undefined) delete at[last];
  else at[last] = clone(value);
}

function apply(doc: Doc, update: Doc): void {
  const paths = Object.values(update).flatMap((fields) => Object.keys(fields as Doc));
  for (const a of paths) {
    const clashes = paths.filter((b) => a === b || b.startsWith(`${a}.`)).length;
    if (clashes > 1) throw new Error(`Updating the path '${a}' would create a conflict`);
  }
  for (const [op, fields] of Object.entries(update)) {
    for (const [path, value] of Object.entries(fields as Doc)) {
      if (op === "$set") write(doc, path, value);
      else if (op === "$unset") write(doc, path, undefined);
      else if (op === "$inc") write(doc, path, ((get(doc, path) as number | undefined) ?? 0) + (value as number));
      else throw new Error(`fakeSessions: unknown update ${op}`);
    }
  }
}

export function fakeSessions() {
  let docs: Doc[] = [];
  let failing: { op: string; error: Error }[] = [];

  /** One round trip: later than the caller, like the real driver. */
  async function trip(op: string): Promise<void> {
    await Promise.resolve();
    const at = failing.findIndex((f) => f.op === op);
    if (at >= 0) throw failing.splice(at, 1)[0].error;
  }

  const collection = {
    async insertOne(doc: Doc) {
      await trip("insertOne");
      const _id = (doc._id as ObjectId | undefined) ?? new ObjectId();
      docs.push({ ...clone(doc), _id });
      return { insertedId: _id };
    },
    async findOne(filter: Doc) {
      await trip("findOne");
      return clone(docs.find((d) => matches(d, filter)) ?? null);
    },
    async updateOne(filter: Doc, update: Doc) {
      await trip("updateOne");
      const doc = docs.find((d) => matches(d, filter));
      if (doc) apply(doc, update);
      return { matchedCount: doc ? 1 : 0, modifiedCount: doc ? 1 : 0 };
    },
    async findOneAndUpdate(filter: Doc, update: Doc, options?: { returnDocument?: string }) {
      await trip("findOneAndUpdate");
      const doc = docs.find((d) => matches(d, filter));
      if (!doc) return null;
      const before = clone(doc);
      apply(doc, update);
      return options?.returnDocument === "after" ? clone(doc) : before;
    },
    find(filter: Doc) {
      let found = docs.filter((d) => matches(d, filter));
      const cursor = {
        sort(spec: Record<string, 1 | -1>) {
          const [[key, dir]] = Object.entries(spec);
          found = [...found].sort((a, b) => dir * (Number(get(a, key)) - Number(get(b, key))));
          return cursor;
        },
        limit(n: number) {
          found = found.slice(0, n);
          return cursor;
        },
        toArray: async () => clone(found),
      };
      return cursor;
    },
  };

  return {
    client: { connect: async () => ({ db: () => ({ collection: () => collection }) }) },
    reset() {
      docs = [];
      failing = [];
    },
    /** Stores a session with sensible defaults; `over` wins. Returns its id. */
    add(userId: string, over: Doc = {}): string {
      const _id = new ObjectId();
      docs.push({
        _id,
        userId: new ObjectId(userId),
        resumeText: "CV-TEXT",
        resumeFileName: "cv.pdf",
        skills: ["React"],
        role: "Dev",
        difficulty: "medium",
        durationMinutes: 30,
        status: "in_progress",
        turns: [{ question: "Q1" }],
        schemaVersion: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...clone(over),
      });
      return _id.toString();
    },
    /** A copy of the stored document. */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    read(id: string): any {
      return clone(docs.find((d) => String(d._id) === id));
    },
    /** Changes a stored document directly, as another process would. */
    patch(id: string, set: Doc): void {
      const doc = docs.find((d) => String(d._id) === id);
      if (doc) Object.entries(set).forEach(([path, value]) => write(doc, path, value));
    },
    /** The next call of this collection method rejects. */
    failNext(op: string, error: Error = new Error("db down")): void {
      failing.push({ op, error });
    },
  };
}
