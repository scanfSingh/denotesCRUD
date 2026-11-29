import {
  avatarColor,
  formatRelativeTime,
  getFirstName,
  getGreeting,
  getInitials,
  interviewAverage,
  recentTopics,
  sharedSummary,
  stripHtml,
  taskSummary,
} from "../summary";
import type { SharedTopic, Subject, Task, Topic } from "@/app/actions";

const NOW = new Date(2025, 10, 28, 15, 0, 0); // Fri 28 Nov 2025, 15:00 local

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
});
afterEach(() => {
  jest.useRealTimers();
});

describe("getFirstName", () => {
  it("returns the first word, or empty for missing names", () => {
    expect(getFirstName("Sam Kumar")).toBe("Sam");
    expect(getFirstName("  Sam ")).toBe("Sam");
    expect(getFirstName("")).toBe("");
    expect(getFirstName(null)).toBe("");
    expect(getFirstName(undefined)).toBe("");
  });
});

describe("getGreeting", () => {
  it.each([
    [4, "Still up"],
    [5, "Good morning"],
    [11, "Good morning"],
    [12, "Good afternoon"],
    [17, "Good afternoon"],
    [18, "Good evening"],
    [23, "Good evening"],
  ])("hour %i -> %s", (hour, expected) => {
    expect(getGreeting(new Date(2025, 0, 1, hour))).toBe(expected);
  });

  it("uses the current time by default", () => {
    expect(getGreeting()).toBe("Good afternoon");
  });
});

describe("formatRelativeTime", () => {
  const ago = (ms: number) => new Date(NOW.getTime() - ms);
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  it.each([
    [10_000, "just now"],
    [2 * MIN, "2 min ago"],
    [59 * MIN, "59 min ago"],
    [60 * MIN, "1 h ago"],
    [5 * HOUR, "5 h ago"],
    [24 * HOUR, "Yesterday"],
    [47 * HOUR, "Yesterday"],
    [2 * DAY, "2 days ago"],
    [6 * DAY, "6 days ago"],
    [7 * DAY, "Nov 21"],
  ])("%i ms ago -> %s", (ms, expected) => {
    expect(formatRelativeTime(ago(ms), NOW)).toBe(expected);
  });

  it("accepts ISO strings and Dates, and treats future dates as just now", () => {
    expect(formatRelativeTime(ago(5 * HOUR).toISOString(), NOW)).toBe("5 h ago");
    expect(formatRelativeTime(new Date(NOW.getTime() + HOUR), NOW)).toBe("just now");
  });

  it("returns an empty string for invalid or missing input", () => {
    expect(formatRelativeTime("nope", NOW)).toBe("");
    expect(formatRelativeTime(null, NOW)).toBe("");
    expect(formatRelativeTime(undefined, NOW)).toBe("");
  });
});

describe("getInitials / avatarColor", () => {
  it("builds up to two uppercase initials", () => {
    expect(getInitials("priya rao")).toBe("PR");
    expect(getInitials("Arjun Kumar Menon")).toBe("AK");
    expect(getInitials("Sam")).toBe("S");
    expect(getInitials("")).toBe("?");
    expect(getInitials(null)).toBe("?");
  });

  it("picks a stable solid (non-gradient) colour pair", () => {
    expect(avatarColor("Priya")).toBe(avatarColor("Priya"));
    expect(avatarColor("Priya")).toMatch(/^bg-[a-z]+-900 text-[a-z]+-100$/);
    expect(avatarColor("Priya")).not.toMatch(/gradient|from-|to-/);
    expect(avatarColor(undefined)).toMatch(/^bg-/);
  });
});

describe("stripHtml", () => {
  it("removes tags, decodes entities and collapses whitespace", () => {
    expect(stripHtml("<p>Hello <strong>world</strong></p><p>Tom &amp; Jerry&nbsp;&lt;3</p>")).toBe(
      "Hello world Tom & Jerry <3"
    );
    expect(stripHtml("<p></p>")).toBe("");
    expect(stripHtml(undefined)).toBe("");
  });
});

describe("recentTopics", () => {
  const subjects: Subject[] = [{ _id: "s1", title: "Algorithms", description: "", color: "#C084FC" }];
  const topic = (id: string, extra: Partial<Topic> = {}): Topic => ({
    _id: id,
    title: `T${id}`,
    description: "",
    linkedTopics: [],
    ...extra,
  });

  it("returns the 5 most recently updated, falling back to createdAt", () => {
    const topics = [
      topic("1", { updatedAt: new Date(2025, 0, 1) }),
      topic("2", { updatedAt: new Date(2025, 0, 7) }),
      topic("3", { createdAt: new Date(2025, 0, 5) }), // no updatedAt
      topic("4", { updatedAt: new Date(2025, 0, 3) }),
      topic("5", { updatedAt: new Date(2025, 0, 4) }),
      topic("6", { updatedAt: new Date(2025, 0, 2) }),
      topic("7"), // no dates at all -> last
    ];
    const result = recentTopics(topics, subjects);
    expect(result.map((r) => r.id)).toEqual(["2", "3", "5", "4", "6"]);
  });

  it("joins the subject name/colour and handles no subject", () => {
    const [withSubject, without] = recentTopics(
      [
        topic("1", { subjectId: "s1", updatedAt: "2025-01-02" as unknown as Date }),
        topic("2", { updatedAt: new Date(2025, 0, 1) }),
      ],
      subjects
    );
    expect(withSubject).toMatchObject({ subjectName: "Algorithms", subjectColor: "#C084FC" });
    expect(withSubject.at).toBeInstanceOf(Date);
    expect(without).toMatchObject({ subjectName: null, subjectColor: null });
  });

  it("skips topics without an id and respects the limit", () => {
    const topics = [topic("1"), { ...topic("2"), _id: undefined }, topic("3")];
    expect(recentTopics(topics, [], 5)).toHaveLength(2);
    expect(recentTopics(topics, [], 1)).toHaveLength(1);
  });
});

describe("taskSummary", () => {
  it("counts open and done tasks", () => {
    const t = (completed: boolean): Task => ({ title: "x", description: "", completed });
    expect(taskSummary([t(false), t(true), t(false), t(true), t(true)])).toEqual({ open: 2, done: 3 });
    expect(taskSummary([])).toEqual({ open: 0, done: 0 });
  });
});

describe("sharedSummary", () => {
  const topic = (id: string, extra: Partial<Topic> = {}): Topic => ({
    _id: id,
    title: `Topic ${id}`,
    description: `<p>Desc ${id}</p>`,
    linkedTopics: [],
    ...extra,
  });
  const share = (id: string, by: string, name: string | undefined, topics: Topic[], at: Date): SharedTopic => ({
    _id: id,
    sharedBy: by,
    sharedByName: name,
    sharedWith: ["me"],
    topicIds: topics.map((t) => t._id as string),
    topics,
    createdAt: at,
  });

  it("de-duplicates topics, counts distinct sharers and orders newest share first", () => {
    const shares = [
      share("a", "u1", "Priya", [topic("t1"), topic("t2")], new Date(2025, 10, 1)),
      share("b", "u2", "Arjun", [topic("t2"), topic("t3")], new Date(2025, 10, 5)),
      share("c", "u1", "Priya", [topic("t4")], new Date(2025, 10, 3)),
    ];
    const s = sharedSummary(shares);
    expect(s.topicCount).toBe(4);
    expect(s.peopleCount).toBe(2);
    expect(s.cards.map((c) => c.id)).toEqual(["t2", "t3", "t4", "t1"]);
    // t2 appears first in the newest share (Arjun)
    expect(s.cards[0]).toMatchObject({ title: "Topic t2", excerpt: "Desc t2", sharerName: "Arjun" });
  });

  it("falls back to Unknown for a missing sharer name and handles empty input", () => {
    const s = sharedSummary([share("a", "u1", undefined, [topic("t1")], new Date())]);
    expect(s.cards[0].sharerName).toBe("Unknown");
    expect(sharedSummary([])).toEqual({ topicCount: 0, peopleCount: 0, cards: [] });
  });
});

describe("interviewAverage", () => {
  it("rounds the mean to one decimal and counts scored interviews", () => {
    expect(interviewAverage([{ score: 5 }, { score: 7 }, { score: 8 }])).toEqual({ average: 6.7, count: 3 });
    expect(interviewAverage([{ score: 7 }])).toEqual({ average: 7, count: 1 });
  });

  it("returns null for no scores", () => {
    expect(interviewAverage([])).toEqual({ average: null, count: 0 });
  });
});

describe("stripHtml is plain text only", () => {
  it("returns a string for script payloads (never rendered as HTML; see noRawHtmlSinks.test.ts)", () => {
    const out = stripHtml("<script>alert(1)</script>x");
    expect(typeof out).toBe("string");
    expect(out).toContain("x");
    // entities decode to literal "<": the reason this output must stay React text
    expect(stripHtml("&lt;img src=x onerror=alert(1)&gt;")).toBe("<img src=x onerror=alert(1)>");
  });
});
