import { getGuestFeatures, showInterviewHeroLine } from "../guestFeatures";

const all = () => ({
  topics: { enabled: true, sharing: true },
  notes: { tasks: true, richTextEditor: true },
  social: { friends: true, sharedTopics: true },
  interview: { enabled: true, progressTracking: true, learningPlan: true },
});
const ids = (f: ReturnType<typeof all>) => getGuestFeatures(f).map((c) => c.id);
const byId = (f: ReturnType<typeof all>, id: string) => getGuestFeatures(f).find((c) => c.id === id);

describe("getGuestFeatures gating", () => {
  it("returns all six cards in order with every flag on", () => {
    expect(ids(all())).toEqual(["topics", "linked", "tasks", "share", "interviews", "private"]);
    expect(getGuestFeatures(all()).map((c) => c.title)).toEqual([
      "Topics & subjects",
      "Linked ideas",
      "Tasks",
      "Share with friends",
      "Mock interviews",
      "Private by default",
    ]);
  });

  it("hides Mock interviews when interview.enabled is off", () => {
    const f = all();
    f.interview.enabled = false;
    expect(ids(f)).not.toContain("interviews");
  });

  it("hides Topics and Linked cards when topics.enabled is off", () => {
    const f = all();
    f.topics.enabled = false;
    expect(ids(f)).not.toContain("topics");
    expect(ids(f)).not.toContain("linked");
  });

  it("hides Tasks when notes.tasks is off", () => {
    const f = all();
    f.notes.tasks = false;
    expect(ids(f)).not.toContain("tasks");
  });

  it("hides Share when topics.sharing or social.sharedTopics is off", () => {
    const a = all();
    a.topics.sharing = false;
    expect(ids(a)).not.toContain("share");
    const b = all();
    b.social.sharedTopics = false;
    expect(ids(b)).not.toContain("share");
  });

  it("always shows Private by default, even with no flags", () => {
    expect(getGuestFeatures({}).map((c) => c.id)).toEqual(["private"]);
  });
});

describe("getGuestFeatures copy", () => {
  it("mentions friends in Tasks and drops the assign clause when social.friends is off", () => {
    expect(byId(all(), "tasks")?.description).toMatch(/assign tasks to your friends/);
    const f = all();
    f.social.friends = false;
    const d = byId(f, "tasks")?.description ?? "";
    expect(d).not.toMatch(/assign|friends/);
    expect(d).toMatch(/to-do list/);
  });

  it("mentions scores and learning plan only when both tracking flags are on", () => {
    expect(byId(all(), "interviews")?.description).toMatch(/scores.*learning plan/);
    const a = all();
    a.interview.progressTracking = false;
    expect(byId(a, "interviews")?.description).not.toMatch(/scores|learning plan/);
    const b = all();
    b.interview.learningPlan = false;
    expect(byId(b, "interviews")?.description).not.toMatch(/scores|learning plan/);
  });

  it("drops rich text from Topics when notes.richTextEditor is off", () => {
    expect(byId(all(), "topics")?.description).toMatch(/rich text/);
    const f = all();
    f.notes.richTextEditor = false;
    expect(byId(f, "topics")?.description).not.toMatch(/rich text/);
  });

  it("contains no overclaims", () => {
    for (const c of getGuestFeatures(all())) {
      expect(`${c.title} ${c.description}`).not.toMatch(/enterprise|images|deadline|assistant/i);
    }
  });
});

describe("showInterviewHeroLine", () => {
  it("follows interview.enabled", () => {
    expect(showInterviewHeroLine({ interview: { enabled: true } })).toBe(true);
    expect(showInterviewHeroLine({ interview: { enabled: false } })).toBe(false);
    expect(showInterviewHeroLine({})).toBe(false);
  });
});
