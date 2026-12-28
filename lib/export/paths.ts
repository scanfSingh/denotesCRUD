/** Safe file names and the ZIP folder layout (subject / topic / sub-topic). */
import { escapeInline, renderNote, renderTopic, type NoteExport, type TopicExport } from "./markdown";

const MAX_NAME = 80;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i;

/** Drops unpaired UTF-16 surrogates, which can't be encoded in a header or file name. */
export const stripLoneSurrogates = (value: string) =>
  Array.from(value)
    .filter((c) => c.length > 1 || c < "\uD800" || c > "\uDFFF")
    .join("");

/** A single path segment: no separators, no traversal, portable across systems. */
export function safeName(value: unknown, fallback = "Untitled"): string {
  const trim = (s: string) => s.replace(/^[.\s]+|[.\s]+$/g, "");
  const cleaned = stripLoneSurrogates(String(value ?? ""))
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .replace(/[/\\:*?"<>|\u0000-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "");
  const name = trim(Array.from(trim(cleaned)).slice(0, MAX_NAME).join("")) || fallback;
  return WINDOWS_RESERVED.test(name) ? `_${name}` : name;
}

/** Returns `name + ext`, adding " (2)", " (3)"... until unused in `used` (case-insensitive). */
export function uniqueName(used: Set<string>, name: string, ext = ""): string {
  let candidate = `${name}${ext}`;
  for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${name} (${n})${ext}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

export interface SubjectRow {
  id: string;
  title: string;
}
export interface TopicRow extends TopicExport {
  subjectId?: string;
  parentTopicId?: string;
}
export interface NoteRow extends NoteExport {
  topicId?: string;
}

export interface Library {
  subjects: SubjectRow[];
  topics: TopicRow[];
  notes: NoteRow[];
}

const key = (id: unknown) => String(id ?? "").toLowerCase();

/** Lookups for a topic's effective subject (own or nearest ancestor's) and title path. */
export function topicIndex(topics: TopicRow[], subjects: SubjectRow[]) {
  const byId = new Map(topics.map((t) => [key(t.id), t]));
  const subjectById = new Map(subjects.map((s) => [key(s.id), s]));

  /** The topic and its ancestors, nearest first; stops at a parent cycle. */
  const chain = (topic: TopicRow): TopicRow[] => {
    const out: TopicRow[] = [];
    const seen = new Set<TopicRow>();
    let current: TopicRow | undefined = topic;
    while (current && !seen.has(current)) {
      seen.add(current);
      out.push(current);
      current = current.parentTopicId ? byId.get(key(current.parentTopicId)) : undefined;
    }
    return out;
  };

  const subjectOf = (topic: TopicRow): SubjectRow | undefined => {
    const owner = chain(topic).find((t) => t.subjectId);
    return owner ? subjectById.get(key(owner.subjectId)) : undefined;
  };

  const meta = (topic: TopicRow) => ({
    subject: subjectOf(topic)?.title,
    topicPath: chain(topic)
      .reverse()
      .map((t) => t.title),
  });

  /** The parent a topic's folder nests under: same subject, and not part of a cycle. */
  const folderParent = (topic: TopicRow): TopicRow | undefined => {
    const parent = topic.parentTopicId ? byId.get(key(topic.parentTopicId)) : undefined;
    if (!parent || parent === topic) return undefined;
    const up = chain(parent);
    const last = up[up.length - 1];
    const inCycle = up.includes(topic) || byId.get(key(last.parentTopicId)) === topic;
    if (inCycle) return undefined;
    return subjectOf(parent) === subjectOf(topic) ? parent : undefined;
  };

  return { byId, subjectOf, meta, folderParent };
}

export interface ZipEntry {
  /** Folder entries end with "/" and have no content. */
  path: string;
  content?: string;
}

/** Every note and topic exactly once, under `prefix`. */
export function libraryEntries(library: Library, prefix = ""): ZipEntry[] {
  const index = topicIndex(library.topics, library.subjects);
  const entries: ZipEntry[] = [];
  const used = new Map<string, Set<string>>();
  const namesIn = (dir: string) => {
    let set = used.get(dir);
    if (!set) used.set(dir, (set = new Set(dir ? ["_topic.md"] : ["readme.md", "no subject", "unfiled"])));
    return set;
  };

  const subjectDirs = new Map<SubjectRow, string>();
  for (const subject of library.subjects) {
    const dir = `${uniqueName(namesIn(""), safeName(subject.title))}/`;
    subjectDirs.set(subject, dir);
    entries.push({ path: prefix + dir });
  }

  const topicDirs = new Map<TopicRow, string>();
  const dirFor = (topic: TopicRow): string => {
    // Iterative, so a very deep chain can't overflow the stack.
    const pending: TopicRow[] = [];
    let current: TopicRow | undefined = topic;
    while (current && !topicDirs.has(current)) {
      pending.push(current);
      current = index.folderParent(current);
    }
    while (pending.length) {
      const t = pending.pop() as TopicRow;
      const parent = index.folderParent(t);
      const subject = index.subjectOf(t);
      const base = parent ? (topicDirs.get(parent) as string) : subject ? (subjectDirs.get(subject) as string) : "No subject/";
      topicDirs.set(t, `${base}${uniqueName(namesIn(base), safeName(t.title))}/`);
    }
    return topicDirs.get(topic) as string;
  };

  for (const topic of library.topics) {
    entries.push({ path: `${prefix}${dirFor(topic)}_topic.md`, content: renderTopic(topic, index.meta(topic)) });
  }

  for (const note of library.notes) {
    const topic = note.topicId ? index.byId.get(key(note.topicId)) : undefined;
    const dir = topic ? dirFor(topic) : "Unfiled/";
    const file = uniqueName(namesIn(dir), safeName(note.title), ".md");
    entries.push({ path: prefix + dir + file, content: renderNote(note, topic ? index.meta(topic) : {}) });
  }

  entries.push({
    path: `${prefix}README.md`,
    content: [
      "# Your denotes notes",
      `${library.notes.length} notes and ${library.topics.length} topics.`,
      "Folders follow subject, topic and sub-topic. Each topic page is `_topic.md`. " +
        "Topics without a subject are in `No subject`; notes without a topic are in `Unfiled`.",
      library.subjects.length ? library.subjects.map((s) => `- ${escapeInline(s.title)}`).join("\n") : "",
    ]
      .filter(Boolean)
      .join("\n\n")
      .concat("\n"),
  });
  return entries;
}
