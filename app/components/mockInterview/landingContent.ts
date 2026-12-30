import type { FeatureFlags } from "@/lib/featureFlags";
import { JOB_READY_THRESHOLD, JOB_READY_WINDOW, MIN_ANSWERS_FOR_VERDICT } from "@/lib/interview/jobReadyVerdict";
import { minAnswersRule } from "@/lib/interview/messages";
import { ROUND_IDS, ROUNDS } from "@/lib/interview/rounds";
import { CLIENT_MAX_CV_BYTES } from "@/lib/jobReady/config";
import type { CvRemovalWay } from "@/lib/privacy/cvRemoval";

/*
 * Copy for the public /mock-interview page. A claim appears only when the flag for that feature is
 * on. Static text only, never user data: the FAQ also feeds the FAQPage JSON-LD.
 */

export interface LandingItem {
  title: string;
  description: string;
}

export interface LandingFaqItem {
  question: string;
  answer: string;
}

export interface LandingContent {
  steps: LandingItem[];
  /** Round types; empty when interview.roundsPractice is off. */
  rounds: LandingItem[];
  /** Difficulty, length and mode choices. */
  setupNote: string;
  feedbackHeading: string;
  feedback: LandingItem[];
  faq: LandingFaqItem[];
}

const MAX_RESUME = `${CLIENT_MAX_CV_BYTES / 1024 / 1024} MB`;

const RESUME_ANSWER =
  "We store the text extracted from it and the file name, not the file. Each mock interview also keeps a copy of that text. The text is sent to an AI service to write your interview questions and feedback.";

/** Added only when that way is available. */
const REMOVAL: Record<NonNullable<CvRemovalWay>, string> = {
  profile: " To remove it while a CV is saved, open Profile, choose Delete CV and tick Also remove my CV text from past mock interviews.",
  account: " To remove it, delete your account in Profile.",
  "privacy-page": " The privacy page says who to ask to remove it.",
};

export function getLandingContent(flags: FeatureFlags, removalWay: CvRemovalWay = null): LandingContent {
  const interview = flags.interview;
  const roundsOn = Boolean(interview.roundsPractice);
  const video = Boolean(interview.video);
  const scores = Boolean(interview.progressTracking);
  const verdict = scores && Boolean(interview.jobReadyVerdict);
  const reportCard = verdict && Boolean(flags.jobReady?.reportCard);

  const feedback: LandingItem[] = [];
  if (scores) {
    feedback.push({
      title: "Scores for your answers",
      description: "See them in your report and track them over time and by topic.",
    });
  }
  if (interview.learningPlan) {
    feedback.push({ title: "Learning plan", description: "A study plan built from your weak topics." });
  }
  const average = `Average ${JOB_READY_THRESHOLD} or more across your last ${JOB_READY_WINDOW} interviews`;
  if (reportCard) {
    feedback.push({
      title: "Job-ready report card",
      description: `${average} and you can share a public report card. Sharing is your choice.`,
    });
  } else if (verdict) {
    feedback.push({ title: "Job-ready verdict", description: `${average} and you're job ready.` });
  }

  const faq: LandingFaqItem[] = [
    {
      question: "Is the mock interview free?",
      answer: "Yes. You need a free account. There is a daily limit on AI requests.",
    },
    {
      question: "Do I need a resume?",
      answer: `Yes, a PDF or DOCX up to ${MAX_RESUME}, so the questions match your experience.`,
    },
    {
      question: "What happens to my resume?",
      answer: RESUME_ANSWER + (removalWay ? REMOVAL[removalWay] : ""),
    },
    {
      question: "Can I answer by voice?",
      answer: "Yes. You can dictate in supported browsers, edit the text, then send it. Typing always works.",
    },
  ];
  if (video) {
    faq.push({
      question: "Is my webcam recorded?",
      answer: "No. The self-view stays in your browser and is not recorded or uploaded.",
    });
  }
  faq.push({
    question: "How long does it take?",
    answer:
      "Choose 30, 60 or 90 minutes. Once you have answered a question, you can end early and still get feedback." +
      (verdict ? ` ${minAnswersRule(MIN_ANSWERS_FOR_VERDICT)}` : ""),
  });

  return {
    steps: [
      { title: "Upload your resume", description: `PDF or DOCX, up to ${MAX_RESUME}.` },
      {
        title: "Set up the interview",
        description: roundsOn ? "Role, skills, round, difficulty and length." : "Role, skills, difficulty and length.",
      },
      {
        title: "Answer questions",
        description: `Type or dictate. Follow-ups build on what you say.${video ? " Questions can be read aloud with a webcam self-view." : ""}`,
      },
      { title: "Read your feedback", description: "A score out of 10, strengths and what to improve." },
    ],
    rounds: roundsOn ? ROUND_IDS.map((id) => ({ title: ROUNDS[id].label, description: ROUNDS[id].description })) : [],
    setupNote:
      "Easy, medium or hard. 30, 60 or 90 minutes." +
      (roundsOn
        ? " Practice mode gives feedback after every answer and lets you retry; a real interview holds feedback to the end. Difficulty can adapt to your answers."
        : ""),
    feedbackHeading: reportCard ? "Feedback and report card" : "Feedback and progress",
    feedback,
    faq,
  };
}
