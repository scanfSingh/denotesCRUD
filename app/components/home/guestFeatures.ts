import type { FeatureFlags } from "@/lib/featureFlags";
import { JOB_READY_THRESHOLD, JOB_READY_WINDOW, MIN_ANSWERS_FOR_VERDICT } from "@/lib/interview/jobReadyVerdict";
import { CLIENT_MAX_CV_BYTES } from "@/lib/jobReady/config";
import { canRemoveCvInProfile } from "@/lib/privacy/cvRemoval";
import { NOT_READY_SAMPLE_SCORES, sampleAverage } from "./guestExamples";

export type GuestFeatureId = "linked" | "tasks" | "share" | "private";

export interface GuestFeature {
  id: GuestFeatureId;
  title: string;
  description: string;
}

type Flags = Partial<{ [K in keyof FeatureFlags]: Partial<FeatureFlags[K]> }>;

interface Gates {
  cv: boolean;
  interviews: boolean;
  scores: boolean;
  verdict: boolean;
  feedback: boolean;
  study: boolean;
  tasks: boolean;
  sharing: boolean;
  friends: boolean;
}

/** Every group is optional-chained so a missing group means off. */
function gates(flags: Flags): Gates {
  const study = Boolean(flags.topics?.enabled);
  const cv = study && Boolean(flags.jobReady?.cvOnboarding);
  const interviews = Boolean(flags.interview?.enabled);
  const scores = interviews && Boolean(flags.interview?.progressTracking);
  const verdict = scores && Boolean(flags.interview?.jobReadyVerdict);
  const feedback = scores && cv && Boolean(flags.jobReady?.interviewFeedback);
  return {
    cv,
    interviews,
    scores,
    verdict,
    feedback,
    study,
    tasks: Boolean(flags.notes?.tasks),
    sharing: Boolean(flags.topics?.sharing && flags.social?.sharedTopics),
    friends: Boolean(flags.social?.friends),
  };
}

const MAX_CV_MB = `${CLIENT_MAX_CV_BYTES / 1024 / 1024} MB`;

/** "a, b and c" */
function joinClauses(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export type GuestHeroVariant = "job-ready" | "interview" | "study";

export interface GuestHero {
  variant: GuestHeroVariant;
  badge: string;
  line1: string;
  accent: string;
  subcopy: string;
  /** Figure shown beside the hero text. */
  figure: "chart" | "preview" | null;
}

export function getGuestHero(flags: Flags): GuestHero {
  const g = gates(flags);
  const cvSentence = "Upload your CV and denotes turns it into study topics.";

  if (g.verdict) {
    return {
      variant: "job-ready",
      badge: "Notes + interview practice, in one place",
      line1: "Get job ready,",
      accent: "one interview at a time.",
      subcopy:
        `${g.cv ? `${cvSentence} ` : ""}Practise mock interviews` +
        `${g.feedback ? ", read the feedback on each topic," : ""} and know exactly when you're ready.`,
      figure: "chart",
    };
  }

  if (g.interviews) {
    return {
      variant: "interview",
      badge: "Notes + interview practice, in one place",
      line1: "Prepare for interviews,",
      accent: "one answer at a time.",
      subcopy: `${g.cv ? `${cvSentence} ` : ""}Practise mock interviews${g.scores ? " and see scores for your answers" : ""}.`,
      figure: g.study ? "preview" : null,
    };
  }

  const clauses: string[] = [];
  if (g.study) clauses.push("write topics", "link related ideas");
  if (g.tasks) clauses.push("track tasks");
  if (g.sharing) clauses.push("share with friends");
  const sentence = joinClauses(clauses);
  return {
    variant: "study",
    badge: g.tasks ? "Notes and tasks, in one place" : "Your study notes, in one place",
    line1: "Your notes,",
    accent: "organised and connected.",
    subcopy: sentence
      ? `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`
      : "Sign up free and keep your work private by default.",
    figure: g.study ? "preview" : null,
  };
}

export type GuestStepId = "account" | "cv" | "study" | "practise" | "verdict" | "progress";

export interface GuestStep {
  id: GuestStepId;
  title: string;
  description: string;
}

/** Ordered "How it works" steps (numbered by index). Returns [] when fewer than 2 apply. */
export function getGuestSteps(flags: Flags): GuestStep[] {
  const g = gates(flags);
  const steps: GuestStep[] = [
    {
      id: "account",
      title: "Create your account",
      description: "Sign up free with email. You'll confirm your email address with a link, then sign in.",
    },
  ];

  if (g.cv) {
    steps.push({
      id: "cv",
      title: "Upload your CV",
      description: `Upload a PDF or DOCX up to ${MAX_CV_MB}. We read your skills, tools and projects and create a “From my CV” set of study topics with short notes.`,
    });
  }

  if (g.study || g.tasks) {
    let description: string;
    if (g.study) {
      const parts = ["Edit topics", "link related ideas"];
      if (g.tasks) parts.push("keep tasks next to your notes");
      if (g.sharing) parts.push("share with friends");
      description = `${joinClauses(parts)}.`;
    } else {
      description = "Keep your tasks next to your notes.";
    }
    steps.push({ id: "study", title: g.study ? "Study and organise" : "Organise your tasks", description });
  }

  if (g.interviews) {
    steps.push({
      id: "practise",
      title: "Practise interviews",
      description:
        "Mock interviews ask about your experience from your CV." +
        (g.scores ? " Your report shows scores out of 10 for your answers." : "") +
        (g.cv ? "" : " You upload your CV when you start an interview."),
    });
  }

  if (g.verdict) {
    steps.push({
      id: "verdict",
      title: "Improve and get the verdict",
      description:
        `${g.feedback ? "Feedback is saved on your CV topics. " : ""}` +
        `Average ${JOB_READY_THRESHOLD} or more across your last ${JOB_READY_WINDOW} interviews and you're job ready.`,
    });
  } else if (g.scores) {
    steps.push({
      id: "progress",
      title: "Review your progress",
      description: "See your scores and which topics to revise next.",
    });
  }

  return steps.length < 2 ? [] : steps;
}

export type GuestExampleId = "cv-topics" | "feedback" | "verdict";

export interface GuestExample {
  id: GuestExampleId;
  caption: string;
  /** Accessible name of the role="img" figure. */
  label: string;
}

export function getGuestExamples(flags: Flags): GuestExample[] {
  const g = gates(flags);
  const out: GuestExample[] = [];
  if (g.cv) {
    out.push({ id: "cv-topics", caption: "Topics built from your CV", label: "Example: topics created from a CV" });
  }
  if (g.feedback) {
    out.push({
      id: "feedback",
      caption: "Feedback saved on your CV topics",
      label: "Example: interview feedback added to a topic",
    });
  }
  if (g.verdict) {
    out.push({
      id: "verdict",
      caption: "A clear job-ready verdict",
      label: `Example: job-ready verdict not reached yet, average ${sampleAverage(NOT_READY_SAMPLE_SCORES).toFixed(1)}, need ${JOB_READY_THRESHOLD.toFixed(1)}`,
    });
  }
  return out;
}

export interface GuestFaqItem {
  id: "cv-needed" | "job-ready" | "cv-privacy";
  question: string;
  answer: string;
}

export function getGuestFaq(flags: Flags): GuestFaqItem[] {
  const g = gates(flags);
  const items: GuestFaqItem[] = [];

  if (g.interviews || g.cv) {
    items.push({
      id: "cv-needed",
      question: "Do I need a CV to use denotes?",
      answer:
        "Notes, topics and tasks work without a CV." +
        (g.interviews
          ? ` Mock interviews need a CV (PDF or DOCX, up to ${MAX_CV_MB}) to ask about your experience, so you upload one when you start your first interview.`
          : "") +
        (g.cv ? " Uploading it on your dashboard also gives you a head start with study topics." : ""),
    });
  }

  if (g.verdict) {
    items.push({
      id: "job-ready",
      question: "How is “job ready” decided?",
      answer: `When the average score of your last ${JOB_READY_WINDOW} completed mock interviews is ${JOB_READY_THRESHOLD} or more out of 10. Practice interviews don't count, and new interviews need at least ${MIN_ANSWERS_FOR_VERDICT} answers.`,
    });
  }

  if (g.cv || g.interviews) {
    const uses = !g.interviews
      ? "your topics"
      : g.cv
        ? "your topics, interview questions and feedback"
        : "your interview questions and feedback";
    // Delete CV is named only where Profile shows it.
    const removable = canRemoveCvInProfile(flags as FeatureFlags);
    items.push({
      id: "cv-privacy",
      question: "What happens to my CV?",
      answer:
        "We store the text extracted from your CV and the file name, not the file." +
        ` The text is sent to an AI service to write ${uses}.` +
        (removable ? " You can replace or delete it any time from your profile." : "") +
        (g.interviews
          ? ` Past mock interviews keep their own copy of the text${removable ? " unless you choose to remove it when you delete your CV" : ""}.`
          : ""),
    });
  }

  return items;
}

/** "Also in denotes" row, each item gated by the flag of the feature it describes. */
export function getGuestFeatures(flags: Flags): GuestFeature[] {
  const g = gates(flags);
  const cards: GuestFeature[] = [];

  if (g.tasks) cards.push({ id: "tasks", title: "Tasks", description: "next to your notes" });
  if (g.sharing) cards.push({ id: "share", title: "Share", description: "topics with friends" });
  if (g.study) cards.push({ id: "linked", title: "Link", description: "related topics" });
  cards.push({ id: "private", title: "Private", description: "by default" });

  return cards;
}
