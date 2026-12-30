import * as guestFeatures from "../guestFeatures";
import { getGuestExamples, getGuestFaq, getGuestFeatures, getGuestHero, getGuestSteps } from "../guestFeatures";
import { JOB_READY_THRESHOLD, JOB_READY_WINDOW, MIN_ANSWERS_FOR_VERDICT } from "@/lib/interview/jobReadyVerdict";
import { CLIENT_MAX_CV_BYTES } from "@/lib/jobReady/config";

const allOn = () => ({
  topics: { enabled: true, sharing: true },
  notes: { tasks: true },
  social: { friends: true, sharedTopics: true },
  interview: { enabled: true, progressTracking: true, jobReadyVerdict: true },
  jobReady: { cvOnboarding: true, interviewFeedback: true },
});
type F = ReturnType<typeof allOn>;
const stepIds = (f: unknown) => getGuestSteps(f as F).map((s) => s.id);
const stepText = (f: unknown) => getGuestSteps(f as F).map((s) => `${s.title} ${s.description}`).join(" ");

describe("constants", () => {
  it("default values are noticed deliberately (8, 5, 5 MB)", () => {
    expect(JOB_READY_THRESHOLD).toBe(8);
    expect(JOB_READY_WINDOW).toBe(5);
    expect(CLIENT_MAX_CV_BYTES).toBe(5 * 1024 * 1024);
  });
});

describe("getGuestSteps", () => {
  it("returns the five steps in order with every flag on", () => {
    expect(stepIds(allOn())).toEqual(["account", "cv", "study", "practise", "verdict"]);
    expect(getGuestSteps(allOn()).map((s) => s.title)).toEqual([
      "Create your account",
      "Upload your CV",
      "Study and organise",
      "Practise interviews",
      "Improve and get the verdict",
    ]);
  });

  it("builds the CV size and verdict numbers from the constants and shows defaults", () => {
    const text = stepText(allOn());
    expect(text).toContain(`up to ${CLIENT_MAX_CV_BYTES / 1024 / 1024} MB`);
    expect(text).toContain(`Average ${JOB_READY_THRESHOLD} or more across your last ${JOB_READY_WINDOW} interviews`);
    expect(text).toContain("5 MB");
    expect(text).toContain("last 5 interviews");
  });

  it("removes the CV step when cvOnboarding or topics are off", () => {
    const f = allOn();
    f.jobReady.cvOnboarding = false;
    expect(stepIds(f)).toEqual(["account", "study", "practise", "verdict"]);
    const g = allOn();
    g.topics.enabled = false;
    expect(stepIds(g)).toEqual(["account", "study", "practise", "verdict"]); // tasks keep the study step
    expect(getGuestSteps(g).find((s) => s.id === "study")?.title).toBe("Organise your tasks");
  });

  it("with interviews off the list is account and study, renumbered", () => {
    const f = allOn();
    f.interview.enabled = false;
    f.jobReady.cvOnboarding = false;
    expect(stepIds(f)).toEqual(["account", "study"]);
    f.jobReady.cvOnboarding = true;
    expect(stepIds(f)).toEqual(["account", "cv", "study"]);
    expect(stepText(f)).not.toMatch(/score|verdict|job ready/i);
  });

  it("says where the scores are without promising one for every answer", () => {
    expect(stepText(allOn())).toContain("Your report shows scores out of 10 for your answers.");
    expect(stepText(allOn())).not.toMatch(/every answer/i);
  });

  it("drops score wording when progressTracking is off but keeps practise", () => {
    const f = allOn();
    f.interview.progressTracking = false;
    expect(stepIds(f)).toEqual(["account", "cv", "study", "practise"]);
    expect(stepText(f)).not.toMatch(/score|verdict/i);
  });

  it("replaces the verdict with progress when only the verdict flag is off", () => {
    const f = allOn();
    f.interview.jobReadyVerdict = false;
    expect(stepIds(f)).toEqual(["account", "cv", "study", "practise", "progress"]);
    expect(stepText(f)).not.toMatch(/job ready|verdict/i);
  });

  it("drops the feedback sentence when interviewFeedback is off", () => {
    expect(stepText(allOn())).toContain("Feedback is saved on your CV topics.");
    const f = allOn();
    f.jobReady.interviewFeedback = false;
    expect(stepText(f)).not.toContain("Feedback is saved");
    expect(stepIds(f)).toContain("verdict");
  });

  it("asks for the CV at interview start when CV onboarding is off", () => {
    const f = allOn();
    f.jobReady.cvOnboarding = false;
    expect(stepText(f)).toContain("You upload your CV when you start an interview.");
    expect(stepText(allOn())).not.toContain("You upload your CV when you start");
  });

  it("returns [] when only the account step is left", () => {
    expect(getGuestSteps({})).toEqual([]);
    expect(getGuestSteps({ topics: { enabled: false } })).toEqual([]);
  });

  it("step 1 mentions email and never Google", () => {
    const first = getGuestSteps(allOn())[0];
    expect(first.description).toMatch(/email/i);
    expect(stepText(allOn())).not.toMatch(/google/i);
  });
});

describe("getGuestHero", () => {
  it("job-ready variant when the verdict is on", () => {
    const h = getGuestHero(allOn());
    expect(h.variant).toBe("job-ready");
    expect(`${h.line1} ${h.accent}`).toBe("Get job ready, one interview at a time.");
    expect(h.figure).toBe("chart");
    expect(h.subcopy).toMatch(/CV/);
    expect(h.subcopy).toMatch(/feedback on each topic/);
  });

  it("interview variant when interviews are on and the verdict is off", () => {
    const f = allOn();
    f.interview.jobReadyVerdict = false;
    const h = getGuestHero(f);
    expect(h.variant).toBe("interview");
    expect(`${h.badge} ${h.line1} ${h.accent} ${h.subcopy}`).not.toMatch(/job ready|verdict/i);
    expect(h.subcopy).toMatch(/ and see scores for your answers\.$/);
  });

  it("study variant when interviews are off", () => {
    const f = allOn();
    f.interview.enabled = false;
    const h = getGuestHero(f);
    expect(h.variant).toBe("study");
    expect(`${h.line1} ${h.accent}`).toBe("Your notes, organised and connected.");
    expect(h.subcopy).toBe("Write topics, link related ideas, track tasks and share with friends.");
    expect(h.subcopy).not.toMatch(/CV|feedback|score|verdict/i);
    expect(h.badge).toBe("Notes and tasks, in one place");
    expect(h.figure).toBe("preview");
  });

  it("mentions CV, feedback and scores only when their gates hold", () => {
    const noCv = allOn();
    noCv.jobReady.cvOnboarding = false;
    expect(getGuestHero(noCv).subcopy).not.toMatch(/\bCV\b|feedback/);
    const noFeedback = allOn();
    noFeedback.jobReady.interviewFeedback = false;
    expect(getGuestHero(noFeedback).subcopy).not.toMatch(/feedback/);
    const noScores = allOn();
    noScores.interview.progressTracking = false;
    noScores.interview.jobReadyVerdict = true; // verdict needs scores, so this is the interview variant
    const h = getGuestHero(noScores);
    expect(h.variant).toBe("interview");
    expect(h.subcopy).not.toMatch(/score/);
  });

  it("falls back safely with missing groups", () => {
    const h = getGuestHero({});
    expect(h.variant).toBe("study");
    expect(h.figure).toBeNull();
    expect(h.subcopy.length).toBeGreaterThan(0);
  });
});

describe("getGuestExamples", () => {
  it("returns cv-topics, feedback, verdict with everything on", () => {
    const ex = getGuestExamples(allOn());
    expect(ex.map((e) => e.id)).toEqual(["cv-topics", "feedback", "verdict"]);
    ex.forEach((e) => expect(e.label).toMatch(/^Example/));
    expect(ex.map((e) => e.caption)).toEqual([
      "Topics built from your CV",
      "Feedback saved on your CV topics",
      "A clear job-ready verdict",
    ]);
  });

  it("gates each example", () => {
    const a = allOn();
    a.jobReady.interviewFeedback = false;
    expect(getGuestExamples(a).map((e) => e.id)).toEqual(["cv-topics", "verdict"]);
    const b = allOn();
    b.jobReady.cvOnboarding = false;
    expect(getGuestExamples(b).map((e) => e.id)).toEqual(["verdict"]);
    const c = allOn();
    c.interview.jobReadyVerdict = false;
    expect(getGuestExamples(c).map((e) => e.id)).toEqual(["cv-topics", "feedback"]);
    expect(getGuestExamples({})).toEqual([]);
  });
});

describe("getGuestFaq", () => {
  it("has three items with everything on", () => {
    expect(getGuestFaq(allOn()).map((i) => i.id)).toEqual(["cv-needed", "job-ready", "cv-privacy"]);
  });

  it("CV answer says notes work without one, interviews need one, 5 MB, not 'any skills'", () => {
    const a = getGuestFaq(allOn()).find((i) => i.id === "cv-needed")!.answer;
    expect(a).toMatch(/notes, topics and tasks work without a CV/i);
    expect(a).toMatch(/mock interviews need/i);
    expect(a).toContain("5 MB");
    expect(a).toMatch(/PDF or DOCX/);
    expect(a).not.toMatch(/any skills/i);
  });

  it("verdict answer is built from the constants", () => {
    const a = getGuestFaq(allOn()).find((i) => i.id === "job-ready")!.answer;
    expect(a).toContain(`last ${JOB_READY_WINDOW}`);
    expect(a).toContain(`${JOB_READY_THRESHOLD} or more out of 10`);
    expect(a).toContain("last 5");
    expect(a).toContain("8 or more");
    expect(a).toContain(`Practice interviews don't count, and new interviews need at least ${MIN_ANSWERS_FOR_VERDICT} answers.`);
  });

  it("privacy answer: never the file, AI service, Profile only with cvOnboarding, past copy only with interviews", () => {
    const a = getGuestFaq(allOn()).find((i) => i.id === "cv-privacy")!.answer;
    expect(a).toContain("We store the text extracted from your CV and the file name, not the file.");
    expect(a).toMatch(/sent to an AI service/);
    expect(a).toMatch(/profile/i);
    expect(a).toContain("Past mock interviews keep");

    const noCv = allOn();
    noCv.jobReady.cvOnboarding = false;
    const b = getGuestFaq(noCv).find((i) => i.id === "cv-privacy")!.answer;
    expect(b).not.toMatch(/profile/i);
    expect(b).toContain("Past mock interviews keep");

    const noInt = allOn();
    noInt.interview.enabled = false;
    const c = getGuestFaq(noInt).find((i) => i.id === "cv-privacy")!.answer;
    expect(c).toMatch(/profile/i);
    expect(c).not.toContain("Past mock interviews keep");
  });

  it.each([
    [true, true, "your topics, interview questions and feedback", true],
    [true, false, "your topics", false],
    [false, true, "your interview questions and feedback", true],
  ])("privacy answer with CV %s and interviews %s", (cv, interviews, uses, copy) => {
    const f = allOn();
    f.jobReady.cvOnboarding = cv;
    f.interview.enabled = interviews;
    const a = getGuestFaq(f).find((i) => i.id === "cv-privacy")!.answer;
    expect(a).toContain(`The text is sent to an AI service to write ${uses}.`);
    expect(a.includes("Past mock interviews keep their own copy of the text.")).toBe(copy && !cv);
    expect(a.includes("remove it when you delete your CV")).toBe(copy && cv);
  });

  it("gates items and returns [] when nothing applies", () => {
    const f = allOn();
    f.interview.jobReadyVerdict = false;
    expect(getGuestFaq(f).map((i) => i.id)).toEqual(["cv-needed", "cv-privacy"]);
    expect(getGuestFaq({})).toEqual([]);
    const g = allOn();
    g.interview.enabled = false;
    g.jobReady.cvOnboarding = false;
    expect(getGuestFaq(g)).toEqual([]);
  });
});

describe("getGuestFeatures (Also in denotes)", () => {
  const ids = (f: unknown) => getGuestFeatures(f as F).map((c) => c.id);

  it("lists tasks, share, linked, private with every flag on", () => {
    expect(ids(allOn())).toEqual(["tasks", "share", "linked", "private"]);
  });

  it("gates tasks, share and linked", () => {
    const a = allOn();
    a.notes.tasks = false;
    expect(ids(a)).not.toContain("tasks");
    const b = allOn();
    b.social.sharedTopics = false;
    expect(ids(b)).not.toContain("share");
    const c = allOn();
    c.topics.sharing = false;
    expect(ids(c)).not.toContain("share");
    const d = allOn();
    d.topics.enabled = false;
    expect(ids(d)).not.toContain("linked");
  });

  it("always has private, even with no flags", () => {
    expect(ids({})).toEqual(["private"]);
  });

  it("has no topics or interviews cards", () => {
    expect(ids(allOn())).not.toContain("topics");
    expect(ids(allOn())).not.toContain("interviews");
  });

  it("no longer exports showInterviewHeroLine", () => {
    expect("showInterviewHeroLine" in guestFeatures).toBe(false);
  });
});
