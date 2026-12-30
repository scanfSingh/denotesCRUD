import { render, screen } from "@testing-library/react";
import { featureFlags, mergeWithDefaults, type FeatureFlags } from "@/lib/featureFlags";
import { faqPage } from "@/lib/seo/jsonld";
import { minAnswersRule } from "@/lib/interview/messages";
import { MIN_ANSWERS_FOR_VERDICT } from "@/lib/interview/jobReadyVerdict";
import MockInterviewLanding from "../mockInterview/MockInterviewLanding";
import { getLandingContent } from "../mockInterview/landingContent";
import type { CvRemovalWay } from "@/lib/privacy/cvRemoval";

import { PrivacyLinkProvider } from "../PrivacyLink";
const ON = {
  enabled: true,
  roundsPractice: true,
  video: true,
  progressTracking: true,
  learningPlan: true,
  jobReadyVerdict: true,
};

const flags = (off: string[] = []): FeatureFlags => {
  const value = (k: string, v: boolean) => (off.includes(k) ? false : v);
  return mergeWithDefaults({
    interview: { ...featureFlags.interview, ...Object.fromEntries(Object.entries(ON).map(([k, v]) => [k, value(k, v)])) },
    jobReady: { ...featureFlags.jobReady, reportCard: value("reportCard", true) },
  });
};

const GATED: Record<string, RegExp> = {
  rounds: /Interview rounds you can practise|Practice mode|System design|can adapt/,
  video: /webcam|read aloud/i,
  scores: /Scores for your answers/,
  plan: /Learning plan/,
  verdict: /job.ready/i,
  report: /report card/i,
};

const CASES: [string[], (keyof typeof GATED)[]][] = [
  [["roundsPractice"], ["rounds"]],
  [["video"], ["video"]],
  [["progressTracking"], ["scores", "verdict", "report"]],
  [["learningPlan"], ["plan"]],
  [["jobReadyVerdict"], ["verdict", "report"]],
  [["reportCard"], ["report"]],
  [["roundsPractice", "video", "progressTracking", "learningPlan"], ["rounds", "video", "scores", "plan", "verdict", "report"]],
];

describe("MockInterviewLanding", () => {
  it("shows every section with all flags on", () => {
    const { container } = render(<MockInterviewLanding flags={flags()} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    for (const re of Object.values(GATED)) expect(container.textContent).toMatch(re);
  });

  it("says where the scores are without promising one for every answer", () => {
    const { container } = render(<MockInterviewLanding flags={flags()} />);
    expect(screen.getByText("See them in your report and track them over time and by topic.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/score every answer/i);
  });

  it("states the minimum number of answers in the FAQ only with the verdict on", () => {
    const length = (off: string[] = []) => getLandingContent(flags(off)).faq.find((q) => q.question === "How long does it take?")?.answer;
    const rule = minAnswersRule(MIN_ANSWERS_FOR_VERDICT);
    expect(length()).toMatch(/still get feedback\. An interview needs at least/);
    expect(length()).toContain(rule);
    expect(length(["jobReadyVerdict"])).toMatch(/still get feedback\.$/);
    expect(length(["progressTracking"])).toMatch(/still get feedback\.$/);
  });

  it.each(CASES)("with %j off, hides only what depends on it", (off, hidden) => {
    const { container } = render(<MockInterviewLanding flags={flags(off)} />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    for (const [name, re] of Object.entries(GATED)) {
      if (hidden.includes(name)) expect(container.textContent).not.toMatch(re);
      else expect(container.textContent).toMatch(re);
    }
    // setup choices stay explained either way
    expect(container.textContent).toContain("Easy, medium or hard. 30, 60 or 90 minutes.");
  });

  it.each([[[] as string[]], ...CASES.map(([off]) => [off])])("FAQ JSON-LD equals the visible FAQ with %j off", (off) => {
    const { container } = render(<MockInterviewLanding flags={flags(off)} />);
    const visible = Array.from(container.querySelectorAll("details")).map((d) => [
      d.querySelector("summary")!.textContent,
      d.querySelector("p")!.textContent,
    ]);
    const marked = faqPage(getLandingContent(flags(off)).faq).mainEntity.map((q) => [q.name, q.acceptedAnswer.text]);
    expect(marked).toEqual(visible);
  });

  it("AC-1.1 AC-1.2 AC-1.5 opens the matching form with the return address, and links home", () => {
    render(<MockInterviewLanding flags={flags()} />);
    const signUps = [
      ...screen.getAllByRole("link", { name: "Start practising" }),
      screen.getByRole("link", { name: "Start a free mock interview" }),
    ];
    expect(signUps).toHaveLength(3); // header, closing band, hero
    signUps.forEach((l) => expect(l).toHaveAttribute("href", "/login?mode=signup&next=%2Fmock-interview"));
    const signIns = screen.getAllByRole("link", { name: "Sign in" });
    expect(signIns).toHaveLength(2);
    signIns.forEach((l) => expect(l).toHaveAttribute("href", "/login?next=%2Fmock-interview"));
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
    screen.getAllByRole("link").forEach((l) => expect(l.className).toContain("min-h-11"));
  });
});

it("links to the privacy page in the footer, only while published", () => {
  const element = <MockInterviewLanding flags={flags()} />;
  const { rerender } = render(element);
  expect(screen.queryByRole("link", { name: "Privacy" })).toBeNull();
  rerender(<PrivacyLinkProvider published>{element}</PrivacyLinkProvider>);
  expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
});

it("links to the denotes LinkedIn Page in the footer", () => {
  render(<MockInterviewLanding flags={flags()} />);
  expect(screen.getByRole("link", { name: /follow on linkedin/i })).toHaveAttribute(
    "href",
    "https://www.linkedin.com/company/144311869/"
  );
});

describe("what happens to the resume", () => {
  const BASE =
    "We store the text extracted from it and the file name, not the file. Each mock interview also keeps a copy of that text. The text is sent to an AI service to write your interview questions and feedback.";
  const answer = (way: CvRemovalWay) =>
    getLandingContent(flags(), way).faq.find((q) => q.question === "What happens to my resume?")!.answer;

  it.each<[CvRemovalWay, string]>([
    ["profile", " To remove it while a CV is saved, open Profile, choose Delete CV and tick Also remove my CV text from past mock interviews."],
    ["account", " To remove it, delete your account in Profile."],
    ["privacy-page", " The privacy page says who to ask to remove it."],
    [null, ""],
  ])("names the way to remove the copy: %s", (way, suffix) => {
    expect(answer(way)).toBe(BASE + suffix);
  });

  it("shows the same answer as the structured data for the way it is given", () => {
    render(<MockInterviewLanding flags={flags()} removalWay="account" />);
    expect(screen.getByText(BASE + " To remove it, delete your account in Profile.")).toBeInTheDocument();
  });
});
