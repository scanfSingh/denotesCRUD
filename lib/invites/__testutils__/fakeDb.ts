/* Test-only in-memory Mongo fake. An operator it does not know throws, in queries and in updates. */
import { ObjectId } from "mongodb";

type Doc = Record<string, any>;
/** `strictIds`: an ObjectId never equals its string form, as in the database. */
export type FakeOptions = { strictIds?: boolean };

const isId = (v: any) => Boolean(v) && typeof v === "object" && typeof v.toHexString === "function";
const isPlain = (v: any) => Boolean(v) && Object.prototype.toString.call(v) === "[object Object]" && !isId(v);

export function clone<T>(v: T): T {
  if (Array.isArray(v)) return v.map(clone) as T;
  if (v instanceof Date) return new Date(v.getTime()) as T;
  if (!isPlain(v)) return v;
  return Object.fromEntries(Object.entries(v as Doc).map(([k, x]) => [k, clone(x)])) as T;
}

const norm = (v: any, o: FakeOptions): any => {
  if (v instanceof Date) return v.getTime();
  if (isId(v)) return o.strictIds ? `ObjectId(${v.toHexString()})` : v.toHexString();
  return v;
};

function equal(a: any, b: any, o: FakeOptions): boolean {
  if (b === null || b === undefined) return a === null || a === undefined;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => equal(x, b[i], o));
  if (isPlain(a) && isPlain(b)) {
    const keys = Object.keys(a);
    return equal(keys, Object.keys(b), o) && keys.every((k) => equal(a[k], b[k], o));
  }
  return norm(a, o) === norm(b, o);
}

/** Equality as in a query: the whole value or, for an array, one element. A regular expression tests strings. */
function same(value: any, want: any, o: FakeOptions): boolean {
  const one = (v: any) => (want instanceof RegExp ? typeof v === "string" && want.test(v) : equal(v, want, o));
  return one(value) || (Array.isArray(value) && value.some(one));
}

function compare(value: any, op: string, arg: any, o: FakeOptions): boolean {
  if (value === undefined || value === null) return false;
  const a = norm(value, o);
  const b = norm(arg, o);
  return op === "$gt" ? a > b : op === "$gte" ? a >= b : op === "$lt" ? a < b : a <= b;
}

function fieldMatches(value: any, cond: any, o: FakeOptions): boolean {
  if (!isPlain(cond) || !Object.keys(cond).some((k) => k.startsWith("$"))) return same(value, cond, o);
  return Object.entries(cond).every(([op, arg]: [string, any]) => {
    switch (op) {
      case "$eq": return same(value, arg, o);
      case "$ne": return !same(value, arg, o);
      case "$in": return arg.some((x: any) => same(value, x, o));
      case "$nin": return !arg.some((x: any) => same(value, x, o));
      case "$not": return !fieldMatches(value, arg, o);
      case "$exists": return (value !== undefined) === Boolean(arg);
      case "$type":
        if (arg !== "string") throw new Error(`unsupported $type ${arg}`);
        return typeof value === "string";
      case "$regex": return same(value, new RegExp(arg, (cond as Doc).$options), o);
      case "$options": return true;
      case "$gt": case "$gte": case "$lt": case "$lte":
        return Array.isArray(value) ? value.some((v) => compare(v, op, arg, o)) : compare(value, op, arg, o);
      default: throw new Error(`unsupported query operator ${op}`);
    }
  });
}

const read = (doc: any, path: string): any =>
  path.split(".").reduce((v, k) => (v === null || v === undefined ? undefined : v[k]), doc);

export function matches(doc: Doc, filter: Doc, o: FakeOptions = {}): boolean {
  return Object.entries(filter).every(([k, cond]) => {
    if (k === "$or") return (cond as Doc[]).some((f) => matches(doc, f, o));
    if (k === "$and") return (cond as Doc[]).every((f) => matches(doc, f, o));
    if (k.startsWith("$")) throw new Error(`unsupported query operator ${k}`);
    return fieldMatches(read(doc, k), cond, o);
  });
}

function applyUpdate(d: Doc, upd: Doc, o: FakeOptions, inserting = false): void {
  for (const [op, fields] of Object.entries(upd) as [string, Doc][]) {
    if (!["$set", "$setOnInsert", "$unset", "$inc", "$addToSet", "$pull"].includes(op)) {
      throw new Error(`unsupported update op ${op}`);
    }
    if (op === "$setOnInsert" && !inserting) continue;
    for (const [path, v] of Object.entries(fields)) {
      const keys = path.split(".");
      const f = keys.pop() as string;
      const removes = op === "$unset" || op === "$pull";
      let at: any = d;
      for (const k of keys) {
        if (at[k] === undefined && !removes) at[k] = {};
        at = at?.[k];
      }
      if (at === undefined || at === null) continue;
      if (op === "$set" || op === "$setOnInsert") at[f] = clone(v);
      else if (op === "$unset") delete at[f];
      else if (op === "$inc") at[f] = (at[f] ?? 0) + v;
      else if (op === "$addToSet") {
        at[f] = at[f] ?? [];
        if (!at[f].some((x: any) => equal(x, v, o))) at[f].push(clone(v));
      } else if (at[f] !== undefined) at[f] = at[f].filter((x: any) => !fieldMatches(x, v, o));
    }
  }
}

export type Op = { collection: string; method: string; filter?: Doc };

export function createFakeDb(seed: Record<string, Doc[]> = {}, options: FakeOptions = {}) {
  const data: Record<string, Doc[]> = {};
  for (const [k, v] of Object.entries(seed)) data[k] = v.map(clone);
  const ops: Op[] = [];
  const state = { failOn: null as null | ((op: Op) => boolean), indexes: [] as any[] };

  function col(name: string) {
    const rows = () => (data[name] ??= []);
    const rec = (method: string, filter?: Doc) => {
      const op = { collection: name, method, filter };
      ops.push(op);
      if (state.failOn?.(op)) throw new Error("fake db failure");
    };
    const find = (filter: Doc = {}) => rows().filter((d) => matches(d, filter, options));
    const requireNewId = (_id: any) => {
      if (rows().some((d) => equal(d._id, _id, options))) throw Object.assign(new Error("dup"), { code: 11000 });
    };
    const upsert = (filter: Doc, upd: Doc) => {
      const doc: Doc = {};
      for (const [k, v] of Object.entries(filter)) if (!k.startsWith("$") && !(isPlain(v) && Object.keys(v).some((x) => x.startsWith("$")))) doc[k] = clone(v);
      applyUpdate(doc, upd, options, true);
      const row = { ...doc, _id: doc._id ?? new ObjectId() };
      requireNewId(row._id);
      rows().push(row);
      return row;
    };
    return {
      async findOne(filter: Doc = {}) { rec("findOne", filter); const r = find(filter)[0]; return r ? clone(r) : null; },
      find(filter: Doc = {}) {
        rec("find", filter);
        let res = find(filter).map(clone);
        const chain = {
          sort(spec: Doc) {
            const [[k, dir]] = Object.entries(spec);
            const key = (d: Doc) => norm(read(d, k), options);
            res = [...res].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * (dir as number));
            return chain;
          },
          limit(n: number) { res = res.slice(0, n); return chain; },
          async toArray() { return res; },
        };
        return chain;
      },
      async countDocuments(filter: Doc = {}) { rec("countDocuments", filter); return find(filter).length; },
      async insertOne(doc: Doc) {
        rec("insertOne", doc);
        if (name === "invites") {
          if (rows().some((d) => d.tokenHash === doc.tokenHash)) throw Object.assign(new Error("dup"), { code: 11000 });
          if (doc.type === "email" && doc.status === "pending" &&
              rows().some((d) => d.type === "email" && d.status === "pending" && equal(d.inviterId, doc.inviterId, options) && d.inviteeEmailHash === doc.inviteeEmailHash)) {
            throw Object.assign(new Error("dup"), { code: 11000 });
          }
        }
        const _id = doc._id ?? new ObjectId();
        requireNewId(_id);
        rows().push({ ...clone(doc), _id });
        return { insertedId: _id };
      },
      async updateOne(filter: Doc, upd: Doc, opts: Doc = {}) {
        rec("updateOne", filter);
        const d = find(filter)[0];
        if (!d) return { matchedCount: 0, modifiedCount: 0, ...(opts.upsert ? { upsertedId: upsert(filter, upd)._id } : {}) };
        applyUpdate(d, upd, options);
        return { matchedCount: 1, modifiedCount: 1 };
      },
      async updateMany(filter: Doc, upd: Doc) {
        rec("updateMany", filter);
        const hit = find(filter);
        hit.forEach((d) => applyUpdate(d, upd, options));
        return { matchedCount: hit.length, modifiedCount: hit.length };
      },
      async findOneAndUpdate(filter: Doc, upd: Doc, opts: Doc = {}) {
        rec("findOneAndUpdate", filter);
        const d = find(filter)[0];
        const before = d ? clone(d) : null;
        const after = d ?? (opts.upsert ? upsert(filter, upd) : null);
        if (d) applyUpdate(d, upd, options);
        return opts.returnDocument === "after" ? clone(after) : before;
      },
      async deleteOne(filter: Doc) {
        rec("deleteOne", filter);
        const i = rows().findIndex((d) => matches(d, filter, options));
        if (i >= 0) rows().splice(i, 1);
        return { deletedCount: i >= 0 ? 1 : 0 };
      },
      async deleteMany(filter: Doc) {
        rec("deleteMany", filter);
        const keep = rows().filter((d) => !matches(d, filter, options));
        const deletedCount = rows().length - keep.length;
        rows().splice(0, rows().length, ...keep);
        return { deletedCount };
      },
      async createIndex(spec: Doc, opts?: Doc) { rec("createIndex"); state.indexes.push({ spec, opts }); return "ok"; },
    };
  }

  const db = { collection: (n: string) => col(n) };
  return { db: db as any, data, ops, state };
}
