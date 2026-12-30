/* Test-only data: A deletes the account, B shares records with A, C is linked to B only. */
import { ObjectId } from "mongodb";
import { hmacEmail } from "@/lib/invites/token";
import { maskEmail } from "@/lib/privacy/maskEmail";

type Doc = Record<string, any>;

export const A = "a".repeat(24);
export const B = "b".repeat(24);
export const C = "c".repeat(24);
export const A_EMAIL = "Alice.Alpha@example.com";
export const A_NAME = "Alice Alpha";
/** Part of every text A wrote. */
export const A_TEXT = "alphatext";
export const B_EMAIL = "bob@example.com";
export const T0 = new Date("2026-01-01T00:00:00Z");
const LATER = new Date("2099-01-01T00:00:00Z");

/** Ids of records the tests name. */
export const ID = {
  taskByBForA: "b1".padEnd(24, "0"),
  taskByBOldUserId: "b2".padEnd(24, "0"),
  inviteByBAccepted: "b3".padEnd(24, "0"),
  linkByB: "b4".padEnd(24, "0"),
  inviteByBPending: "b5".padEnd(24, "0"),
  inviteByBExpired: "b6".padEnd(24, "0"),
  sharedFamily: "b7".padEnd(24, "0"),
  sharedFamilyItem: "b8".padEnd(24, "0"),
  announcementByA: "b9".padEnd(24, "0"),
  soleFamily: "a1".padEnd(24, "0"),
  linkByA: "a2".padEnd(24, "0"),
  topicOfA: "a3".padEnd(24, "0"),
  topicOfB: "ba".padEnd(24, "0"),
  shareByB: "bc".padEnd(24, "0"),
};
export const CARD_SLUG_A = "alice-abcdefghi";
export const TOKEN_LINK_A = "A".repeat(43);

const oid = (hex: string) => new ObjectId(hex);

/** One record in every collection that is only about its owner, in the stored id form. */
function ownRecords(sid: string, text: string, person: { name: string; email: string }): Record<string, Doc[]> {
  const _id = oid(sid);
  const own = (fields: Doc = {}): Doc => ({ _id: new ObjectId(), userId: _id, ...fields });
  return {
    users: [{ _id, ...person, password: "stored-hash", emailVerified: true, createdAt: T0, lastLoginAt: T0 }],
    passwordResets: [own({ token: `reset-${text}`, used: false, expiresAt: LATER, createdAt: T0 })],
    subjects: [own({ title: text })],
    topics: [own({ title: text, description: text, linkedTopics: [] })],
    notes: [own({ title: text, content: text })],
    interviewSessions: [own({ resumeText: text, resumeFileName: `${text}.pdf`, turns: [{ question: "q", answer: text }] })],
    interviewAnswerScores: [own({ answer: text, score: 7 })],
    interviewInsights: [{ _id, plan: { summary: text } }],
    userResumes: [{ _id, text, fileName: `${text}.pdf` }],
    jobReadyState: [{ _id, topicPlan: [text] }],
    jobMatches: [{ _id: sid, role: text }],
    reportCards: [own({ slug: `${text}-abcdefghi`, displayName: person.name, slugNameFormat: "full", nameFormat: "full", active: true })],
    dailyPractice: [own({ day: "2026-01-01", answer: text })],
    dailyPracticeStreaks: [{ _id, current: 1, best: 1, lastDay: "2026-01-01" }],
    dailyPracticeReminders: [own({ day: "2026-01-01", createdAt: T0 })],
    announcementEmails: [own({ announcementId: oid(ID.announcementByA), status: "sent", claimedAt: T0 })],
    rag_chat_sessions: [{ _id: `${sid}:chat`, userId: sid, messages: [{ role: "user", content: text }] }],
    analyticsEvents: [{ _id: new ObjectId(), userId: sid, name: "signup", createdAt: T0 }],
    ai_usage: [{ _id: new ObjectId(), userId: sid, feature: "rag", day: "2026-01-01", count: 2 }],
    tasks: [
      own({ createdBy: _id, createdByName: person.name, title: text }),
      { _id: new ObjectId(), userId: _id, title: `${text} old` }, // no createdBy
    ],
    inventory: [own({ name: text })],
    blogs: [{ _id: new ObjectId(), authorId: _id, authorName: person.name, authorEmail: person.email, title: text }],
    blogComments: [{ _id: new ObjectId(), authorId: _id, authorName: person.name, content: text }],
  };
}

const friends = (from: string, fromName: string, to: string, toName: string, status = "accepted"): Doc => ({
  _id: new ObjectId(), from: oid(from), fromName, to: oid(to), toName, status, createdAt: T0, updatedAt: T0,
});
const invite = (inviterId: string, fields: Doc): Doc => ({
  _id: new ObjectId(), inviterId: oid(inviterId), tokenHash: new ObjectId().toString(), createdAt: T0, expiresAt: LATER, purgeAt: LATER, ...fields,
});

/** A fresh seed. Needs INVITE_TOKEN_SECRET. */
export function twoUsers(): Record<string, Doc[]> {
  const toA = { type: "email", inviteeEmailHash: hmacEmail(A_EMAIL), inviteeEmailMasked: maskEmail(A_EMAIL) };
  const toC = { type: "email", inviteeEmailHash: hmacEmail("carol@example.com"), inviteeEmailMasked: maskEmail("carol@example.com") };
  const share = (sharedBy: string, sharedByName: string, sharedWith: string, topicId: string, fields: Doc = {}): Doc => ({
    _id: new ObjectId(), sharedBy: oid(sharedBy), sharedByName, sharedWith: oid(sharedWith), topicIds: [oid(topicId)], createdAt: T0, ...fields,
  });
  const shared: Record<string, Doc[]> = {
    topics: [
      { _id: oid(ID.topicOfA), userId: oid(A), title: `${A_TEXT} shared`, linkedTopics: [] },
      { _id: oid(ID.topicOfB), userId: oid(B), title: "bravo shared", linkedTopics: [] },
    ],
    tasks: [
      { _id: new ObjectId(), userId: oid(A), createdBy: oid(A), createdByName: A_NAME, assignedTo: oid(B), assignedToName: "Bob Bravo", title: `${A_TEXT} for B` },
      { _id: oid(ID.taskByBForA), userId: oid(B), createdBy: oid(B), createdByName: "Bob Bravo", assignedTo: oid(A), assignedToName: A_NAME, title: "ask Alice Alpha about it", completed: false, createdAt: T0 },
      { _id: oid(ID.taskByBOldUserId), userId: oid(A), createdBy: oid(B), createdByName: "Bob Bravo", title: "bravo old" },
      { _id: new ObjectId(), userId: oid(B), createdBy: oid(B), assignedTo: oid(C), assignedToName: "Carol", title: "bravo for C" },
      { _id: new ObjectId(), userId: oid(B), createdBy: null, title: "bravo null" },
    ],
    friendRequests: [
      friends(A, A_NAME, B, "Bob Bravo"),
      friends(B, "Bob Bravo", A, A_NAME, "rejected"),
      friends(C, "Carol", B, "Bob Bravo"),
    ],
    sharedTopics: [
      share(A, A_NAME, B, ID.topicOfA),
      share(B, "Bob Bravo", A, ID.topicOfB),
      share(B, "Bob Bravo", C, ID.topicOfB, { _id: oid(ID.shareByB) }),
    ],
    invites: [
      invite(A, { type: "link", status: "active", _id: oid(ID.linkByA), uses: 1, cap: 25, linkNonce: "n", redeemedBy: [oid(B)] }),
      invite(A, { ...toC, status: "pending" }),
      invite(B, { ...toA, _id: oid(ID.inviteByBAccepted), status: "accepted", acceptedBy: oid(A), acceptedAt: T0 }),
      invite(B, { type: "link", _id: oid(ID.linkByB), status: "active", uses: 2, cap: 25, linkNonce: "n", redeemedBy: [oid(A), oid(C)] }),
      invite(B, { ...toA, _id: oid(ID.inviteByBPending), status: "pending" }),
      invite(B, { ...toA, _id: oid(ID.inviteByBExpired), status: "expired" }),
      invite(B, { ...toC, status: "pending" }),
      invite(C, { type: "link", status: "active", uses: 1, cap: 25, linkNonce: "n", redeemedBy: [oid(B)] }),
    ],
    announcements: [
      { _id: oid(ID.announcementByA), title: "News", status: "published", createdBy: A, createdAt: T0 },
      { _id: new ObjectId(), title: "More news", status: "draft", createdBy: B, createdAt: T0 },
    ],
    families: [
      { _id: oid(ID.soleFamily), name: `${A_TEXT} home`, members: [oid(A)], createdBy: oid(A) },
      { _id: oid(ID.sharedFamily), name: "Shared home", members: [oid(A), oid(B)], createdBy: oid(A) },
      { _id: new ObjectId(), name: "Bravo home", members: [oid(B)], createdBy: oid(B) },
    ],
    inventory: [
      { _id: new ObjectId(), familyId: oid(ID.soleFamily), name: `${A_TEXT} milk`, finishedBy: oid(A) },
      { _id: oid(ID.sharedFamilyItem), familyId: oid(ID.sharedFamily), name: "bread", finished: true, finishedBy: oid(A) },
      { _id: new ObjectId(), familyId: oid(ID.sharedFamily), name: "tea", finishedBy: oid(B) },
    ],
    // Records without an owner: a filter without a user id would match these.
    notes: [{ _id: new ObjectId(), title: "no owner" }, { _id: new ObjectId(), userId: null, title: "null owner" }],
    auth_rate_limits: [{ _id: new ObjectId(), key: "signup:email:hash", count: 1 }],
    ai_spend: [{ _id: "openai:2026-01", usd: 1 }],
    settings: [{ _id: "featureFlags", flags: {} }],
  };
  const all: Record<string, Doc[]> = {};
  for (const part of [
    ownRecords(A, A_TEXT, { name: A_NAME, email: A_EMAIL }),
    ownRecords(B, "bravo", { name: "Bob Bravo", email: B_EMAIL }),
    ownRecords(C, "charlie", { name: "Carol", email: "carol@example.com" }),
    shared,
  ]) {
    for (const [name, docs] of Object.entries(part)) (all[name] ??= []).push(...docs);
  }
  return all;
}

/** Type, key order and value of everything in `value`. */
export function exact(value: any): string {
  if (value instanceof Date) return `Date(${value.toISOString()})`;
  if (value instanceof ObjectId) return `ObjectId(${value.toString()})`;
  if (Array.isArray(value)) return `[${value.map(exact).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value).map(([k, v]) => `${k}:${exact(v)}`).join(",")}}`;
  }
  return `${typeof value}(${String(value)})`;
}

/** Every record, by collection and id. */
export function snapshot(data: Record<string, Doc[]>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, docs] of Object.entries(data)) for (const d of docs) out[`${name}/${String(d._id)}`] = exact(d);
  return out;
}

/** What each changed record of B looks like afterwards. */
export function expectedChanges(before: Record<string, Doc[]>): Record<string, string> {
  const without = (d: Doc, ...keys: string[]) => Object.fromEntries(Object.entries(d).filter(([k]) => !keys.includes(k)));
  const removed = "Address removed";
  const rules: [string, string, (d: Doc) => Doc][] = [
    ["tasks", ID.taskByBForA, (d) => without(d, "assignedTo", "assignedToName")],
    ["tasks", ID.taskByBOldUserId, (d) => without(d, "userId")],
    ["invites", ID.inviteByBAccepted, (d) => ({ ...without(d, "acceptedBy", "inviteeEmailHash"), inviteeEmailMasked: removed })],
    ["invites", ID.linkByB, (d) => ({ ...d, redeemedBy: [oid(C)] })],
    ["invites", ID.inviteByBPending, (d) => ({ ...without(d, "inviteeEmailHash"), inviteeEmailMasked: removed, status: "revoked" })],
    ["invites", ID.inviteByBExpired, (d) => ({ ...without(d, "inviteeEmailHash"), inviteeEmailMasked: removed })],
    ["families", ID.sharedFamily, (d) => ({ ...without(d, "createdBy"), members: [oid(B)] })],
    ["inventory", ID.sharedFamilyItem, (d) => without(d, "finishedBy")],
    ["announcements", ID.announcementByA, (d) => ({ ...d, createdBy: "deleted" })],
  ];
  return Object.fromEntries(
    rules.map(([name, id, change]) => {
      const doc = before[name].find((d) => String(d._id) === id) as Doc;
      return [`${name}/${id}`, exact(change(doc))];
    })
  );
}

/** Keys of `snapshot` that belong to A and must be gone. */
export function ownedByA(before: Record<string, Doc[]>): string[] {
  const isA = (v: unknown) => String(v) === A;
  const createdByA = (d: Doc) => (d.createdBy ? isA(d.createdBy) : isA(d.userId));
  const own = (name: string, d: Doc): boolean => {
    if (name === "tasks") return createdByA(d);
    if (name === "announcements") return false;
    if (name === "families") return String(d._id) === ID.soleFamily;
    if (name === "inventory") return isA(d.userId) || String(d.familyId) === ID.soleFamily;
    return [d._id, d.userId, d.authorId, d.inviterId, d.sharedBy, d.sharedWith, d.from, d.to].some(isA);
  };
  return Object.entries(before).flatMap(([name, docs]) => docs.filter((d) => own(name, d)).map((d) => `${name}/${String(d._id)}`));
}
