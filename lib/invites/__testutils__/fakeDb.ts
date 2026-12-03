/* Test-only in-memory Mongo fake supporting the operators the invite code uses. */
import { ObjectId } from "mongodb";

type Doc = Record<string, any>;

const norm = (v: any): any => {
  if (v instanceof Date) return v.getTime();
  if (v && typeof v === "object" && typeof v.toHexString === "function") return v.toHexString();
  return v;
};

function cmp(value: any, op: string, arg: any): boolean {
  const a = norm(value);
  const b = norm(arg);
  switch (op) {
    case "$gt": return a !== undefined && a > b;
    case "$gte": return a !== undefined && a >= b;
    case "$lt": return a !== undefined && a < b;
    case "$lte": return a !== undefined && a <= b;
    default: return false;
  }
}

function fieldMatches(value: any, cond: any): boolean {
  const isOps =
    cond && typeof cond === "object" && !(cond instanceof Date) && !(cond instanceof RegExp) &&
    typeof cond.toHexString !== "function" && !Array.isArray(cond) &&
    Object.keys(cond).some((k) => k.startsWith("$"));
  if (isOps) {
    return Object.entries(cond).every(([op, arg]: [string, any]) => {
      if (op === "$ne") return Array.isArray(value) ? !value.some((v) => norm(v) === norm(arg)) : norm(value) !== norm(arg);
      if (op === "$in") return arg.some((x: any) => (Array.isArray(value) ? value.some((v) => norm(v) === norm(x)) : norm(value) === norm(x)));
      if (op === "$regex") return typeof value === "string" && new RegExp(arg, cond.$options).test(value);
      if (op === "$options") return true;
      return cmp(value, op, arg);
    });
  }
  if (Array.isArray(value)) return value.some((v) => norm(v) === norm(cond));
  return norm(value) === norm(cond);
}

export function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([k, cond]) => {
    if (k === "$or") return (cond as Doc[]).some((f) => matches(doc, f));
    if (k === "$and") return (cond as Doc[]).every((f) => matches(doc, f));
    return fieldMatches(doc[k], cond);
  });
}

export type Op = { collection: string; method: string; filter?: Doc };

export function createFakeDb(seed: Record<string, Doc[]> = {}) {
  const data: Record<string, Doc[]> = {};
  for (const [k, v] of Object.entries(seed)) data[k] = v.map((d) => ({ ...d }));
  const ops: Op[] = [];
  const state = { failOn: null as null | ((op: Op) => boolean), indexes: [] as any[] };

  function col(name: string) {
    const rows = () => (data[name] ??= []);
    const rec = (method: string, filter?: Doc) => {
      const op = { collection: name, method, filter };
      ops.push(op);
      if (state.failOn?.(op)) throw new Error("fake db failure");
    };
    const find = (filter: Doc = {}) => rows().filter((d) => matches(d, filter));
    const applyUpdate = (d: Doc, upd: Doc) => {
      for (const [op, fields] of Object.entries(upd) as [string, Doc][]) {
        for (const [f, v] of Object.entries(fields)) {
          if (op === "$set") d[f] = v;
          else if (op === "$unset") delete d[f];
          else if (op === "$inc") d[f] = (d[f] ?? 0) + v;
          else if (op === "$addToSet") {
            d[f] = d[f] ?? [];
            if (!d[f].some((x: any) => norm(x) === norm(v))) d[f].push(v);
          } else if (op === "$pull") d[f] = (d[f] ?? []).filter((x: any) => norm(x) !== norm(v));
          else throw new Error(`unsupported update op ${op}`);
        }
      }
    };
    return {
      async findOne(filter: Doc = {}) { rec("findOne", filter); const r = find(filter)[0]; return r ? { ...r } : null; },
      find(filter: Doc = {}) {
        rec("find", filter);
        let res = find(filter).map((d) => ({ ...d }));
        const chain = {
          sort(spec: Doc) {
            const [[k, dir]] = Object.entries(spec);
            res = [...res].sort((a, b) => (norm(a[k]) < norm(b[k]) ? -1 : norm(a[k]) > norm(b[k]) ? 1 : 0) * (dir as number));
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
              rows().some((d) => d.type === "email" && d.status === "pending" && norm(d.inviterId) === norm(doc.inviterId) && d.inviteeEmailHash === doc.inviteeEmailHash)) {
            throw Object.assign(new Error("dup"), { code: 11000 });
          }
        }
        const _id = doc._id ?? new ObjectId();
        rows().push({ ...doc, _id });
        return { insertedId: _id };
      },
      async updateOne(filter: Doc, upd: Doc) {
        rec("updateOne", filter);
        const d = find(filter)[0];
        if (!d) return { matchedCount: 0, modifiedCount: 0 };
        applyUpdate(d, upd);
        return { matchedCount: 1, modifiedCount: 1 };
      },
      async updateMany(filter: Doc, upd: Doc) {
        rec("updateMany", filter);
        const hit = find(filter);
        hit.forEach((d) => applyUpdate(d, upd));
        return { matchedCount: hit.length, modifiedCount: hit.length };
      },
      async deleteOne(filter: Doc) {
        rec("deleteOne", filter);
        const i = rows().findIndex((d) => matches(d, filter));
        if (i >= 0) rows().splice(i, 1);
        return { deletedCount: i >= 0 ? 1 : 0 };
      },
      async deleteMany(filter: Doc) {
        rec("deleteMany", filter);
        const keep = rows().filter((d) => !matches(d, filter));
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
