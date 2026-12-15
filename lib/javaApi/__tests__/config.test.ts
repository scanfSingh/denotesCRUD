/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() } }));
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import {
  JAVA_AREAS,
  getJavaApiConfig,
  isJavaTopicsEnabled,
  isJavaNotesEnabled,
  isJavaDailyPracticeEnabled,
  isJavaSubjectsEnabled,
  isJavaTasksEnabled,
  isJavaTopicLinksEnabled,
} from "../config";
import { logger } from "@/lib/logger";

const DUMMY = "dummy-secret-dummy-secret-dummy-secret-0000";
const keys = ["JAVA_API_ENABLED", "JAVA_API_TOPICS", "JAVA_API_NOTES", "JAVA_API_DAILY_PRACTICE", "JAVA_API_SUBJECTS", "JAVA_API_TASKS", "JAVA_API_TOPIC_LINKS", "JAVA_API_URL", "JAVA_API_SECRET", "JAVA_API_TIMEOUT_MS"];
beforeEach(() => keys.forEach((k) => delete process.env[k]));

function set(o: Record<string, string>) {
  Object.assign(process.env, o);
}

describe("isJavaTopicsEnabled", () => {
  it("is off by default", () => expect(isJavaTopicsEnabled()).toBe(false));
  it("is off unless the switch is exactly true", () => {
    set({ JAVA_API_TOPICS: "1", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: DUMMY });
    expect(isJavaTopicsEnabled()).toBe(false);
  });
  it("is on with https url and long secret", () => {
    set({ JAVA_API_TOPICS: "true", JAVA_API_URL: "https://x.example/", JAVA_API_SECRET: DUMMY });
    expect(getJavaApiConfig()).toEqual({ baseUrl: "https://x.example", secret: DUMMY, timeoutMs: 5000 });
  });
  it("allows http only for localhost", () => {
    set({ JAVA_API_TOPICS: "true", JAVA_API_SECRET: DUMMY, JAVA_API_URL: "http://localhost:8080" });
    expect(isJavaTopicsEnabled()).toBe(true);
    set({ JAVA_API_URL: "http://api.example.com" });
    expect(isJavaTopicsEnabled()).toBe(false);
  });
  it("is off with a missing or short secret or bad url", () => {
    set({ JAVA_API_TOPICS: "true", JAVA_API_URL: "https://x.example" });
    expect(isJavaTopicsEnabled()).toBe(false);
    set({ JAVA_API_SECRET: "short" });
    expect(isJavaTopicsEnabled()).toBe(false);
    set({ JAVA_API_SECRET: DUMMY, JAVA_API_URL: "not a url" });
    expect(isJavaTopicsEnabled()).toBe(false);
  });
  it("honours timeout override", () => {
    set({ JAVA_API_TOPICS: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: DUMMY, JAVA_API_TIMEOUT_MS: "1200" });
    expect(getJavaApiConfig()?.timeoutMs).toBe(1200);
  });
});

describe("isJavaNotesEnabled", () => {
  const base = { JAVA_API_URL: "https://x.example", JAVA_API_SECRET: DUMMY };
  it("is off by default and unless exactly true", () => {
    expect(isJavaNotesEnabled()).toBe(false);
    set({ ...base, JAVA_API_NOTES: "1" });
    expect(isJavaNotesEnabled()).toBe(false);
    set({ JAVA_API_NOTES: "false" });
    expect(isJavaNotesEnabled()).toBe(false);
  });
  it("is on with the notes switch and valid shared config", () => {
    set({ ...base, JAVA_API_NOTES: "true" });
    expect(isJavaNotesEnabled()).toBe(true);
    expect(getJavaApiConfig("notes")).toEqual({ baseUrl: "https://x.example", secret: DUMMY, timeoutMs: 5000 });
  });
  it("is independent of the topics switch", () => {
    set({ ...base, JAVA_API_TOPICS: "true" });
    expect(isJavaNotesEnabled()).toBe(false);
    expect(isJavaTopicsEnabled()).toBe(true);
    delete process.env.JAVA_API_TOPICS;
    set({ JAVA_API_NOTES: "true" });
    expect(isJavaTopicsEnabled()).toBe(false);
    expect(isJavaNotesEnabled()).toBe(true);
  });
  it("warns once for invalid config", () => {
    (logger.warn as jest.Mock).mockClear();
    set({ JAVA_API_NOTES: "true", JAVA_API_URL: "not a url", JAVA_API_SECRET: "short" });
    expect(isJavaNotesEnabled()).toBe(false);
    expect(isJavaNotesEnabled()).toBe(false);
    const notesWarns = (logger.warn as jest.Mock).mock.calls.filter((c) => String(c[1]).includes("JAVA_API_NOTES"));
    expect(notesWarns).toHaveLength(1);
  });
});

describe("isJavaDailyPracticeEnabled", () => {
  const base = { JAVA_API_URL: "https://x.example", JAVA_API_SECRET: DUMMY };
  it("is off by default and unless exactly true", () => {
    expect(isJavaDailyPracticeEnabled()).toBe(false);
    set({ ...base, JAVA_API_DAILY_PRACTICE: "1" });
    expect(isJavaDailyPracticeEnabled()).toBe(false);
    set({ JAVA_API_DAILY_PRACTICE: "TRUE" });
    expect(isJavaDailyPracticeEnabled()).toBe(false);
  });
  it("is on with its switch and valid shared config", () => {
    set({ ...base, JAVA_API_DAILY_PRACTICE: "true" });
    expect(isJavaDailyPracticeEnabled()).toBe(true);
    expect(getJavaApiConfig("dailyPractice")).toEqual({ baseUrl: "https://x.example", secret: DUMMY, timeoutMs: 5000 });
  });
  it("each of the three switches enables only its own slice", () => {
    const flags = { topics: "JAVA_API_TOPICS", notes: "JAVA_API_NOTES", dailyPractice: "JAVA_API_DAILY_PRACTICE" } as const;
    for (const [slice, name] of Object.entries(flags)) {
      keys.forEach((k) => delete process.env[k]);
      set({ ...base, [name]: "true" });
      for (const other of Object.keys(flags)) {
        expect(getJavaApiConfig(other as keyof typeof flags) !== null).toBe(other === slice);
      }
    }
  });
  it("warns once for invalid config", () => {
    (logger.warn as jest.Mock).mockClear();
    set({ JAVA_API_DAILY_PRACTICE: "true", JAVA_API_URL: "not a url", JAVA_API_SECRET: "short" });
    expect(isJavaDailyPracticeEnabled()).toBe(false);
    expect(isJavaDailyPracticeEnabled()).toBe(false);
    const warns = (logger.warn as jest.Mock).mock.calls.filter((c) => String(c[1]).includes("JAVA_API_DAILY_PRACTICE"));
    expect(warns).toHaveLength(1);
    expect(JSON.stringify(warns)).not.toContain("short");
  });
});

describe.each([
  ["subjects", "JAVA_API_SUBJECTS", isJavaSubjectsEnabled],
  ["tasks", "JAVA_API_TASKS", isJavaTasksEnabled],
  ["topicLinks", "JAVA_API_TOPIC_LINKS", isJavaTopicLinksEnabled],
] as const)("core data area %s (%s)", (slice, name, isOn) => {
  const base = { JAVA_API_URL: "https://x.example", JAVA_API_SECRET: DUMMY };
  const others = Object.keys(JAVA_AREAS).filter((a) => a !== slice) as (keyof typeof JAVA_AREAS)[];
  it("truth table: exact true on, unset or empty inherits the master, false off, anything else off", () => {
    set(base);
    expect(isOn()).toBe(false);
    set({ [name]: "true" });
    expect(isOn()).toBe(true);
    set({ [name]: "", JAVA_API_ENABLED: "true" });
    expect(isOn()).toBe(true);
    delete process.env[name];
    expect(isOn()).toBe(true);
    set({ [name]: "false" });
    expect(isOn()).toBe(false);
    for (const v of ["TRUE", "1"]) {
      set({ [name]: v });
      expect(isOn()).toBe(false);
    }
  });
  it("is independent of every other area", () => {
    set({ ...base, [name]: "true" });
    expect(isOn()).toBe(true);
    others.forEach((o) => expect(getJavaApiConfig(o)).toBeNull());
    keys.forEach((k) => delete process.env[k]);
    set({ ...base, [JAVA_AREAS[others[0]]]: "true", JAVA_API_ENABLED: "false" });
    expect(isOn()).toBe(false);
  });
  it("warns once for unrecognised values, naming the variable only", () => {
    jest.isolateModules(() => {
      set({ ...base, [name]: "TRUE" });
      const fresh = require("../config") as typeof import("../config");
      const log = (require("@/lib/logger") as { logger: { warn: jest.Mock } }).logger.warn;
      log.mockClear();
      for (let i = 0; i < 3; i++) expect(fresh.getJavaApiConfig(slice)).toBeNull();
      expect(log).toHaveBeenCalledTimes(1);
      expect(String(log.mock.calls[0][1])).toContain(name);
    });
  });
});

describe("JAVA_API_DAILY_PRACTICE is server-only and documented", () => {
  const root = process.cwd();
  const read = (f: string) => readFileSync(join(root, f), "utf8");
  it("is not a NEXT_PUBLIC flag and not in featureFlags.ts", () => {
    expect(read("lib/featureFlags.ts")).not.toContain("JAVA_API_DAILY_PRACTICE");
    expect(read("lib/featureFlags.ts")).not.toContain("NEXT_PUBLIC_JAVA_API");
  });
  it.each(["FEATURE_FLAGS.md", "QUICK_START.md", ".claude/skills/denotes-project/SKILL.md"])("is documented in %s", (f) => {
    expect(read(f)).toContain("JAVA_API_DAILY_PRACTICE");
  });
  it("lib/javaApi is not imported by client components or the profile page", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
      });
    for (const f of [...walk(join(root, "app/components")), ...walk(join(root, "app/profile"))]) {
      expect(readFileSync(f, "utf8")).not.toMatch(/lib\/javaApi/);
    }
  });
});

describe("JAVA_API_ENABLED master switch", () => {
  const base = { JAVA_API_URL: "https://x.example", JAVA_API_SECRET: DUMMY };
  const areas = Object.entries(JAVA_AREAS) as [keyof typeof JAVA_AREAS, string][];
  const on = (a: keyof typeof JAVA_AREAS) => getJavaApiConfig(a) !== null;

  it("registry has the six areas with JAVA_API_ names", () => {
    expect(JAVA_AREAS).toEqual({
      topics: "JAVA_API_TOPICS",
      notes: "JAVA_API_NOTES",
      dailyPractice: "JAVA_API_DAILY_PRACTICE",
      subjects: "JAVA_API_SUBJECTS",
      tasks: "JAVA_API_TASKS",
      topicLinks: "JAVA_API_TOPIC_LINKS",
    });
    Object.values(JAVA_AREAS).forEach((v) => expect(v.startsWith("JAVA_API_")).toBe(true));
  });
  it("nothing set: all off", () => {
    set(base);
    areas.forEach(([a]) => expect(on(a)).toBe(false));
  });
  it("master on enables every area", () => {
    set({ ...base, JAVA_API_ENABLED: "true" });
    areas.forEach(([a]) => expect(getJavaApiConfig(a)).toEqual({ baseUrl: "https://x.example", secret: DUMMY, timeoutMs: 5000 }));
    expect(
      isJavaTopicsEnabled() &&
        isJavaNotesEnabled() &&
        isJavaDailyPracticeEnabled() &&
        isJavaSubjectsEnabled() &&
        isJavaTasksEnabled() &&
        isJavaTopicLinksEnabled()
    ).toBe(true);
  });
  it("area=false is an emergency off for that area only", () => {
    for (const [slice, name] of areas) {
      keys.forEach((k) => delete process.env[k]);
      set({ ...base, JAVA_API_ENABLED: "true", [name]: "false" });
      areas.forEach(([a]) => expect(on(a)).toBe(a !== slice));
    }
  });
  it("per-area opt-in works with master unset or false", () => {
    for (const master of [undefined, "false"]) {
      for (const [slice, name] of areas) {
        keys.forEach((k) => delete process.env[k]);
        set({ ...base, [name]: "true" });
        if (master) set({ JAVA_API_ENABLED: master });
        areas.forEach(([a]) => expect(on(a)).toBe(a === slice));
      }
    }
  });
  it("unknown area values fail safe to off", () => {
    for (const v of ["off", "0", "False", "TRUE", " true", "yes", "1"]) {
      for (const [slice, name] of areas) {
        keys.forEach((k) => delete process.env[k]);
        set({ ...base, JAVA_API_ENABLED: "true", [name]: v });
        areas.forEach(([a]) => expect(on(a)).toBe(a !== slice));
      }
    }
  });
  it("master must be exactly true", () => {
    for (const v of ["1", "TRUE", "yes", "false", "", " true"]) {
      keys.forEach((k) => delete process.env[k]);
      set({ ...base, JAVA_API_ENABLED: v });
      areas.forEach(([a]) => expect(on(a)).toBe(false));
    }
  });
  it("master does not bypass validation and warns once per area without the secret", () => {
    set({ JAVA_API_ENABLED: "true", JAVA_API_URL: "http://api.example.com", JAVA_API_SECRET: "short" });
    jest.isolateModules(() => {
      const fresh = require("../config") as typeof import("../config");
      const log = (require("@/lib/logger") as { logger: { warn: jest.Mock } }).logger.warn;
      log.mockClear();
      for (let i = 0; i < 3; i++) areas.forEach(([a]) => expect(fresh.getJavaApiConfig(a)).toBeNull());
      for (const [, name] of areas) expect(log.mock.calls.filter((c) => String(c[1]).includes(name))).toHaveLength(1);
      expect(JSON.stringify(log.mock.calls)).not.toContain("short");
    });
  });
  it("unrecognised area value warns once, by name only", () => {
    set({ ...base, JAVA_API_ENABLED: "true", JAVA_API_NOTES: "sekret-value" });
    jest.isolateModules(() => {
      const fresh = require("../config") as typeof import("../config");
      const log = (require("@/lib/logger") as { logger: { warn: jest.Mock } }).logger.warn;
      log.mockClear();
      for (let i = 0; i < 3; i++) expect(fresh.getJavaApiConfig("notes")).toBeNull();
      expect(log).toHaveBeenCalledTimes(1);
      expect(String(log.mock.calls[0][1])).toContain("JAVA_API_NOTES");
      expect(JSON.stringify(log.mock.calls)).not.toContain("sekret-value");
    });
  });
  it("is not a client-visible flag", () => {
    const ff = readFileSync(join(process.cwd(), "lib/featureFlags.ts"), "utf8");
    expect(ff).not.toContain("JAVA_API_ENABLED");
  });
});
