"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ProtectedRoute from "../components/ProtectedRoute";
import Navigation from "../components/Navigation";
import AudioRecorder from "../components/AudioRecorder";
import Tabs from "../components/Tabs";
import ProgressPanel from "./ProgressPanel";
import LearningPlanPanel from "./LearningPlanPanel";
import InterviewVideoPanel from "./InterviewVideoPanel";
import * as tts from "@/lib/interview/tts";
import { useInterviewMedia } from "@/lib/interview/useInterviewMedia";
import { useInterviewerVoice } from "@/lib/interview/useInterviewerVoice";
import { MIN_ANSWERS_FOR_VERDICT } from "@/lib/interview/jobReadyVerdict";
import { useFeatureFlags } from "../components/FeatureFlagsProvider";
import CvBanner from "./CvBanner";
import {
  MAX_ROLE_CHARS,
  MAX_SKILLS_CHARS,
  ROLE_REQUIRED,
  ROLE_TOO_LONG,
  SKILLS_TOO_LONG,
  parseSetupPrefill,
} from "@/lib/interview/setupPrefill";
import RoundModePicker from "./RoundModePicker";
import AnswerFeedbackPanel from "./AnswerFeedbackPanel";
import InlineConfirm from "./InlineConfirm";
import { FeedbackView, InterviewDetailView, type Feedback } from "./InterviewReport";
import LeaveGuard from "./LeaveGuard";
import { liveNoticeFor, type NoticeAction } from "./liveNotice";
import LiveSlot from "./LiveSlot";
import PastInterviews, { pastInterviewId } from "./PastInterviews";
import type { InterviewFailure, SavedTurn } from "@/types/interview";
import { INTERVIEW_START_FAILED, LEARNING_PLAN_FAILED } from "@/lib/ai/messages";
import PrivacyLink from "@/app/components/PrivacyLink";
import {
  ANSWER_COUNTER_FROM,
  MAX_ANSWER_CHARS,
  MESSAGES,
  answerCounter,
  answerTooLong,
  minAnswersRule,
  questionFailed,
  scoringFailed,
} from "@/lib/interview/messages";
import {
  DEFAULT_MODE,
  DEFAULT_ROUND,
  DEFAULT_SETUP_MODE,
  ROUNDS,
  buildStartLabel,
  parseMode,
  parseRound,
  type AnswerFeedback,
  type InterviewLevel,
  type InterviewMode,
  type InterviewRound,
  type LevelTrend,
} from "@/lib/interview/rounds";
import {
  submitInterviewAnswer,
  continueInterview,
  retryInterviewAnswer,
  endInterviewEarly,
  getMyInterviewSessions,
  getMyInterviewDetail,
  getLearningInsights,
  generateMyLearningInsights,
  type InterviewSummary,
  type InterviewDetail,
  type LearningInsightsSummary,
} from "../interview-actions";

interface ChatTurn {
  question: string;
  answer?: string;
}

type Phase = "setup" | "interview" | "feedback";
type Duration = 30 | 60 | 90;
type TabId = "interview" | "report" | "progress" | "learningPlan";

const DIFFICULTY_DESCRIPTIONS = {
  easy: "Fundamentals and warm-up questions",
  medium: "Practical, role-level questions",
  hard: "Deep dives and system design",
} as const;

const DURATION_DESCRIPTIONS = {
  30: "Quick practice session",
  60: "Standard session",
  90: "Extended deep-dive session",
} as const;

/** Events after which the page no longer scrolls by itself. */
const USER_INPUT = ["wheel", "touchmove", "pointerdown", "keydown"] as const;

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

// Keep in sync with INTERVIEW_MAX_RESUME_BYTES / lib/interview/config.ts -
// checked here too so a bad file is caught before the upload round trip,
// not just with a generic error after the fact.
const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = [".pdf", ".docx"];

function validateResumeFile(file: File): string | null {
  const name = file.name.toLowerCase();
  if (name.endsWith(".doc") && !name.endsWith(".docx")) {
    return "Legacy .doc files aren't supported - save as .docx or .pdf instead.";
  }
  if (!ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext))) {
    return "Upload a PDF or Word (.docx) file.";
  }
  if (file.size > MAX_RESUME_BYTES) {
    return `That file is too large (max ${Math.round(MAX_RESUME_BYTES / 1024 / 1024)}MB).`;
  }
  return null;
}

/** Tells screen readers the length only when it crosses a limit, once typing pauses. */
function AnswerLengthStatus({ length }: { length: number }) {
  const [said, setSaid] = useState({ zone: 0, text: "" });
  useEffect(() => {
    const zone = length > MAX_ANSWER_CHARS ? 2 : length >= ANSWER_COUNTER_FROM ? 1 : 0;
    const timer = setTimeout(
      () => setSaid((prev) => (prev.zone === zone ? prev : { zone, text: zone ? answerCounter(length) : "" })),
      1000
    );
    return () => clearTimeout(timer);
  }, [length]);
  return (
    <p role="status" className="sr-only">
      {said.text}
    </p>
  );
}

export default function MockInterviewApp() {
  const flags = useFeatureFlags();
  const { interview } = flags;
  // CV-seeded interviews and per-CV scoring (jobReady.interviewFeedback and its dependencies).
  const cvFeedbackOn =
    Boolean(interview.enabled) &&
    Boolean(interview.progressTracking) &&
    Boolean(flags.jobReady?.cvOnboarding) &&
    Boolean(flags.jobReady?.interviewFeedback) &&
    Boolean(flags.topics?.enabled);
  const [phase, setPhase] = useState<Phase>("setup");
  const [activeTab, setActiveTab] = useState<TabId>("interview");
  // Treated as off when the flag is missing (e.g. older flag payloads).
  const showProgress = Boolean(interview.progressTracking);
  const showLearningPlan = Boolean(interview.learningPlan);
  const verdictOn = showProgress && Boolean(interview.jobReadyVerdict);

  // Setup form
  const [role, setRole] = useState("");
  const [roleError, setRoleError] = useState<string | null>(null);
  // The role comes from an earlier interview and was not edited.
  const [roleSuggested, setRoleSuggested] = useState(false);
  // Set by typing, by a role in the link and by the first list: from then on nothing is suggested.
  const roleSettledRef = useRef(false);
  const roleRef = useRef<HTMLInputElement>(null);
  const resumeRef = useRef<HTMLInputElement>(null);
  const [skills, setSkills] = useState("");
  const [skillsError, setSkillsError] = useState<string | null>(null);
  const skillsRef = useRef<HTMLInputElement>(null);
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [duration, setDuration] = useState<Duration>(30);
  // Rounds / practice mode (interview.roundsPractice). Off when the flag is missing.
  const roundsOn = Boolean(interview.roundsPractice);
  const [round, setRound] = useState<InterviewRound>(DEFAULT_ROUND);
  const [mode, setMode] = useState<InterviewMode>(DEFAULT_SETUP_MODE);
  const [adaptive, setAdaptive] = useState(true);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [starting, setStarting] = useState(false);
  const [opening, setOpening] = useState(false);
  // Set at once and shared by Start and Continue, so only one of them opens an interview.
  const enteringRef = useRef(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [timeUp, setTimeUp] = useState(false);
  const [pastLoaded, setPastLoaded] = useState(false);
  const [pastError, setPastError] = useState<string | null>(null);
  const [detail, setDetail] = useState<InterviewDetail | null>(null);
  // The time left in the rows counts from `receivedAt`, so a wrong device clock doesn't matter.
  const [{ rows: pastSessions, receivedAt }, setPast] = useState<{ rows: InterviewSummary[]; receivedAt: number }>({
    rows: [],
    receivedAt: 0,
  });
  // The resume saved from a previous visit, if any - lets the setup
  // screen skip asking for an upload every time. "Replace" swaps this
  // out for a fresh upload, which also updates what's saved for next time.
  const [storedResume, setStoredResume] = useState<{ fileName: string; updatedAt: string } | null>(null);
  const [showResumeInput, setShowResumeInput] = useState(false);
  // CV topics that will be covered (from the Get job ready state), and what
  // the server reported when the interview started.
  const [cvTopicCount, setCvTopicCount] = useState(0);
  const [startInfo, setStartInfo] = useState<{ source: "saved" | "upload"; fileName: string } | null>(null);

  // Cumulative "what to study next" plan, built from every completed
  // interview's feedback. Cached in Mongo (not recomputed on every
  // load) and refreshed only when the user asks.
  const [insights, setInsights] = useState<LearningInsightsSummary | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  // Interview
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  // Opened with Continue: the clock kept running while the user was away.
  const [continued, setContinued] = useState(false);
  // The last question on screen is answered and the one after it is to be requested.
  const [fetchNext, setFetchNext] = useState(false);
  const [answer, setAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // The answer currently being sent. Rendered as a chat bubble but only
  // merged into `turns` once the server accepts it, so a failure needs
  // no rollback and the textarea keeps the typed text.
  const [pendingAnswer, setPendingAnswer] = useState<string | null>(null);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  // The last refused or failed request, and any other text for the message slot.
  const [failure, setFailure] = useState<InterviewFailure | null>(null);
  const [slotText, setSlotText] = useState<string | null>(null);
  const [scoring, setScoring] = useState(false);
  // Set at once, unlike `submitting`, so clicks and the timer never start a second request.
  const busyRef = useRef(false);
  // Time ran out during a request: finish once its reply is in.
  const finishWhenIdleRef = useRef(false);
  // "speak" shows the microphone recorder above the textarea - the
  // transcript still lands in the same editable textarea rather than
  // auto-submitting, so a misheard word can be fixed before sending.
  const [answerMode, setAnswerMode] = useState<"type" | "speak">("type");
  // Epoch ms when the chosen duration runs out - set from the server's
  // own startedAt + durationMinutes so the countdown matches what the
  // backend actually enforces, not just a client-side guess.
  const [deadline, setDeadline] = useState<number | null>(null);
  // Changes at once, so a timer tick that comes before the next render can see it is out of date.
  const deadlineRef = useRef<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const autoEndedRef = useRef(false);
  // Always points at the latest function so the timer effect never calls a stale closure.
  const timeUpRef = useRef<() => void>(() => {});

  // Settings of the running session, as confirmed by the server.
  const [session, setSession] = useState<{ round: InterviewRound; mode: InterviewMode; adaptive: boolean }>({
    round: DEFAULT_ROUND,
    mode: DEFAULT_MODE,
    adaptive: false,
  });
  const [currentLevel, setCurrentLevel] = useState<InterviewLevel>("medium");
  // Practice mode: feedback on the answer just given. The next question is
  // already generated (same AI call) but held back until "Next question".
  const [practiceFb, setPracticeFb] = useState<{
    feedback: AnswerFeedback | null;
    heldQuestion: string;
    bestScore: number | null;
    /** Number of retries done for this answer (best score shows only after one). */
    retryCount: number;
    level?: InterviewLevel;
    trend?: LevelTrend;
    nextLevel?: InterviewLevel;
  } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const practiceActive = roundsOn && session.mode === "practice";

  // Feedback
  const [feedback, setFeedback] = useState<(Feedback & { excluded: boolean; detail?: InterviewDetail }) | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  // The next scroll of the conversation goes to its end without animation.
  const jumpRef = useRef(false);
  const mountedRef = useRef(false);
  const cardRef = useRef<HTMLDivElement>(null);
  // Continue has just opened the interview: show its top, so focus must not scroll the page.
  const justOpenedRef = useRef(false);
  const answerRef = useRef<HTMLTextAreaElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const endButtonRef = useRef<HTMLButtonElement>(null);
  // Moves focus after the next render, when the target exists.
  const [focusNext, setFocusNext] = useState<{ el: () => HTMLElement | null; preventScroll?: boolean } | null>(null);
  const answerOrSlotRef = useMemo(() => ({ get current() { return answerRef.current ?? slotRef.current; } }), []);

  const lastTurn = turns[turns.length - 1];
  // Practice: the next question is held back, so the interview can go on.
  const questionOpen = practiceFb !== null || (lastTurn !== undefined && lastTurn.answer === undefined);
  const answeredOnScreen = turns.filter((t) => t.answer).length;
  const liveNotice = failure && liveNoticeFor(failure, { questionOpen, timeUp });
  const finishedElsewhere = failure?.code === "ALREADY_FINISHED";
  const formHidden = !questionOpen || liveNotice?.form === "hidden";
  const canSend = !submitting && !finishedElsewhere;
  const answerLength = answer.trim().length;
  const answerFits = answerLength <= MAX_ANSWER_CHARS;
  const counterShown = answerLength >= ANSWER_COUNTER_FROM;
  const listVisible = phase !== "feedback" && !detail;
  // What is on screen now, for replies that arrive later.
  const screenRef = useRef({ phase, activeTab, detail });
  screenRef.current = { phase, activeTab, detail };

  // Deep link: /mock-interview?tab=progress|learningPlan opens that tab (flag-aware).
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "progress" && showProgress) setActiveTab("progress");
    else if (tab === "learningPlan" && showLearningPlan) setActiveTab("learningPlan");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Setup prefill: /mock-interview?role=...&skills=a,b (from /job-match). Read once on load.
  useEffect(() => {
    const prefill = parseSetupPrefill(window.location.search);
    if (prefill.role) {
      setRole(prefill.role);
      roleSettledRef.current = true;
    }
    if (prefill.skills.length > 0) setSkills(prefill.skills.join(", "));
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const pastRequestRef = useRef(0);
  const refreshPast = useCallback(async () => {
    const request = ++pastRequestRef.current;
    try {
      const rows = await getMyInterviewSessions();
      if (request === pastRequestRef.current) setPast({ rows, receivedAt: Date.now() });
    } catch {
      // Keep the list that is shown.
    }
  }, []);

  useEffect(() => {
    void refreshPast().finally(() => setPastLoaded(true));
  }, [refreshPast]);

  // Once per page load, from the first list that arrives. Rows are newest first.
  useEffect(() => {
    if (receivedAt === 0 || roleSettledRef.current) return;
    roleSettledRef.current = true;
    // A longer role from an earlier interview would only be refused.
    const earlier = pastSessions.find((s) => s.roleGiven && s.role.trim().length <= MAX_ROLE_CHARS);
    if (!earlier) return;
    setRole(earlier.role.trim());
    setRoleSuggested(true);
    setRoleError(null);
  }, [receivedAt, pastSessions]);

  // A suggestion that arrives while the field has focus is selected, so typing replaces it.
  useEffect(() => {
    if (roleSuggested && document.activeElement === roleRef.current) roleRef.current?.select();
  }, [roleSuggested]);

  useEffect(() => {
    getLearningInsights().then(setInsights).catch(() => {});
  }, []);

  useEffect(() => {
    fetch("/api/interview/resume")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.resumeFileName) {
          setStoredResume({ fileName: data.resumeFileName, updatedAt: data.updatedAt });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!cvFeedbackOn) return;
    let cancelled = false;
    // Loaded on demand so the setup screen only pulls in the action when the feature is on.
    import("@/app/job-ready-actions")
      .then((mod) => mod.getJobReadyState())
      .then((view) => {
        if (!cancelled) setCvTopicCount(view.enabled ? view.generation?.done ?? 0 : 0);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cvFeedbackOn]);

  useEffect(() => {
    const behavior = jumpRef.current ? "auto" : "smooth";
    jumpRef.current = false;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior });
  }, [turns, submitting]);

  useEffect(() => {
    if (phase === "interview") answerRef.current?.focus({ preventScroll: justOpenedRef.current });
  }, [phase, turns.length, sessionId]);

  // The refusal of a long answer goes once an edit makes the text fit.
  useEffect(() => {
    if (answerFits) setFailure((prev) => (prev?.code === "ANSWER_TOO_LONG" ? null : prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer]);

  // After "Retry this question" the answer box replaces the feedback panel: focus it.
  useEffect(() => {
    if (retrying) answerRef.current?.focus();
  }, [retrying]);

  // After the effects above, so an explicit target wins.
  useEffect(() => {
    if (!focusNext) return;
    // A question about leaving keeps focus; it gives it back itself.
    if (!document.querySelector('[aria-modal="true"]')) focusNext.el()?.focus({ preventScroll: focusNext.preventScroll });
    setFocusNext(null);
  }, [focusNext]);

  // Countdown ticks every second while the interview is live, and
  // auto-ends it the moment time runs out - the server enforces the
  // same deadline independently (see isInterviewTimeUp), this is just
  // what drives the on-screen timer and saves the candidate a click.
  useEffect(() => {
    if (phase !== "interview" || deadline === null) return;

    const tick = () => {
      if (deadlineRef.current !== deadline) return;
      const secondsLeft = Math.round((deadline - Date.now()) / 1000);
      setRemainingSeconds(secondsLeft);
      if (secondsLeft <= 0 && !autoEndedRef.current) {
        autoEndedRef.current = true;
        timeUpRef.current();
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [phase, deadline]);

  // After the countdown, so nothing is requested when time is already up.
  // An effect does not run after the page was left.
  useEffect(() => {
    if (!fetchNext) return;
    setFetchNext(false);
    if (sessionId && lastTurn?.answer) void sendAnswer(sessionId, lastTurn.answer, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchNext]);

  // After the effects above, which still need to know that the interview has just opened.
  useEffect(() => {
    if (!justOpenedRef.current) return;
    justOpenedRef.current = false;
    const card = cardRef.current;
    if (!card) return;
    card.scrollIntoView({ block: "start" });
    // The answer box is at the end of the card. Keep it on screen until the user does something.
    const showEnd = () => {
      if (card.getBoundingClientRect().bottom > window.innerHeight) card.scrollIntoView({ block: "end" });
    };
    showEnd();
    const observer = new ResizeObserver(showEnd);
    observer.observe(card);
    const stop = () => {
      observer.disconnect();
      USER_INPUT.forEach((type) => window.removeEventListener(type, stop));
    };
    USER_INPUT.forEach((type) => window.addEventListener(type, stop, { passive: true }));
    return stop;
  }, [phase, sessionId]);

  // Level 1 video interview (camera self-view + spoken questions). Hooks
  // are always called, but do nothing unless the flag is on.
  const videoOn = Boolean(interview.video);
  const media = useInterviewMedia(videoOn && phase === "interview");
  const voice = useInterviewerVoice();
  const { speakQuestion, cancel: cancelVoice } = voice;
  const openQuestion = lastTurn && lastTurn.answer === undefined ? lastTurn.question : "";

  // Speak each new question (first + follow-ups) unless muted. Answered ones are never spoken.
  useEffect(() => {
    if (!videoOn || phase !== "interview" || !openQuestion || timeUp) return;
    speakQuestion(openQuestion);
    // Keyed on the question count so re-renders never re-speak.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoOn, phase, turns.length, sessionId]);

  // Silence the interviewer once the interview is over / left, or no answer is possible.
  useEffect(() => {
    if (videoOn && (phase !== "interview" || formHidden)) cancelVoice();
  }, [videoOn, phase, formHidden, cancelVoice]);

  if (!interview.enabled) {
    return (
      <ProtectedRoute>
        <Navigation />
        <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center px-4">
          <p className="text-slate-400">Mock interview isn't enabled on this deployment.</p>
        </div>
      </ProtectedRoute>
    );
  }

  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    if (enteringRef.current) return;
    setSetupError(null);
    setNotice(null);
    setTimeUp(false);
    let cvProblem: string | null = null;
    if (resumeFile) cvProblem = validateResumeFile(resumeFile);
    else if (!storedResume) cvProblem = "Upload your resume (PDF or DOCX) to get started";
    const givenRole = role.trim();
    setResumeError(cvProblem);
    const roleProblem = !givenRole
      ? MESSAGES.roleRequired
      : givenRole.length > MAX_ROLE_CHARS
        ? MESSAGES.roleTooLong
        : null;
    const skillsProblem = skills.trim().length > MAX_SKILLS_CHARS ? MESSAGES.skillsTooLong : null;
    setRoleError(roleProblem);
    setSkillsError(skillsProblem);
    if (cvProblem || roleProblem || skillsProblem) {
      setFocusNext({ el: () => (cvProblem ? resumeRef.current : roleProblem ? roleRef.current : skillsRef.current) });
      return;
    }

    // Must run synchronously inside the click handler (before any await)
    // so the browser allows audio playback for the first question.
    if (videoOn) tts.prime();

    enteringRef.current = true;
    setStarting(true);
    try {
      const formData = new FormData();
      // Omitted when reusing the resume already on file - the server
      // falls back to that saved copy.
      if (resumeFile) formData.append("resume", resumeFile);
      formData.append("skills", skills);
      formData.append("role", givenRole);
      formData.append("difficulty", difficulty);
      formData.append("duration", String(duration));
      if (roundsOn) {
        formData.append("round", round);
        formData.append("mode", mode);
        formData.append("adaptive", String(adaptive));
      }

      const res = await fetch("/api/interview/start", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) {
        if (data?.code === ROLE_REQUIRED || data?.code === ROLE_TOO_LONG) {
          setRoleError(data.code === ROLE_REQUIRED ? MESSAGES.roleRequired : MESSAGES.roleTooLong);
          setFocusNext({ el: () => roleRef.current });
          return;
        }
        if (data?.code === SKILLS_TOO_LONG) {
          setSkillsError(MESSAGES.skillsTooLong);
          setFocusNext({ el: () => skillsRef.current });
          return;
        }
        setSetupError(typeof data?.error === "string" ? data.error : INTERVIEW_START_FAILED);
        return;
      }

      setSessionId(data.sessionId);
      setTurns([{ question: data.question }]);
      // A server that returned no settings is authoritative: use the defaults, not the picker values.
      setSession(
        roundsOn
          ? {
              round: parseRound(data.round ?? DEFAULT_ROUND),
              mode: parseMode(data.mode ?? DEFAULT_MODE),
              adaptive: Boolean(data.adaptive ?? false),
            }
          : { round: DEFAULT_ROUND, mode: DEFAULT_MODE, adaptive: false }
      );
      setCurrentLevel((data.level as InterviewLevel) ?? difficulty);
      clearLiveState();
      changeDeadline(new Date(data.startedAt).getTime() + data.durationMinutes * 60_000);
      if (data.resumeFileName) {
        setStoredResume({ fileName: data.resumeFileName, updatedAt: new Date().toISOString() });
      }
      setStartInfo(
        data.resumeSource
          ? { source: data.resumeSource === "upload" ? "upload" : "saved", fileName: data.resumeFileName || "" }
          : null
      );
      if (typeof data.cvTopicCount === "number") setCvTopicCount(data.cvTopicCount);
      setShowResumeInput(false);
      setResumeFile(null);
      setPhase("interview");
      void refreshPast();
    } catch {
      // No reply, or a platform error page that is not JSON.
      setSetupError(INTERVIEW_START_FAILED);
    } finally {
      enteringRef.current = false;
      setStarting(false);
    }
  }

  /** Continue in the list. Returns the failure to show there, or null. */
  async function openInterview(id: string): Promise<InterviewFailure | null> {
    if (enteringRef.current) return null;
    enteringRef.current = true;
    setOpening(true);
    // Inside the click handler, as in handleStart.
    if (videoOn) tts.prime();
    const result = await continueInterview(id).catch(
      (): InterviewFailure => ({ success: false, code: "OPEN_FAILED", error: MESSAGES.openFailed })
    );
    const repliedAt = Date.now();
    enteringRef.current = false;
    setOpening(false);
    if (!mountedRef.current) return null;
    if (!result.success) return result;
    // A report opened meanwhile stays.
    if (screenRef.current.detail || screenRef.current.phase === "feedback") return null;

    clearLiveState();
    setStartInfo(null);
    setNotice(null);
    setSetupError(null);
    setResumeError(null);
    setRoleError(null);
    setPastError(null);
    setSessionId(id);
    showSavedTurns(result.turns);
    setSession({ round: DEFAULT_ROUND, mode: DEFAULT_MODE, adaptive: false });
    changeDeadline(repliedAt + result.remainingMs);
    setContinued(true);
    justOpenedRef.current = true;
    setPhase("interview");
    setActiveTab("interview");
    void refreshPast();
    return null;
  }

  /** Replaces the conversation with what is saved, and requests the next question if none is open. */
  function showSavedTurns(saved: SavedTurn[]) {
    jumpRef.current = true;
    setTurns(saved);
    if (saved[saved.length - 1]?.answer) setFetchNext(true);
  }

  /** Clears the message for a new try. A finished interview stays finished. */
  function clearSlot() {
    setSlotText(null);
    setFailure((prev) => (prev?.code === "ALREADY_FINISHED" ? prev : null));
  }

  function beginRequest() {
    busyRef.current = true;
    setSubmitting(true);
    setShowEndConfirm(false);
    clearSlot();
    if (videoOn) cancelVoice();
  }

  /** `scored`: this request already was a finishing attempt, so the timer must not add another. */
  function endRequest({ scored }: { scored: boolean }) {
    busyRef.current = false;
    setSubmitting(false);
    setScoring(false);
    const finishNow = finishWhenIdleRef.current && !scored;
    finishWhenIdleRef.current = false;
    if (finishNow) void handleEnd();
  }

  function refuse(refusal: InterviewFailure, focus: () => HTMLElement | null) {
    setFailure(refusal);
    setFocusNext({ el: focus });
    // Signed out, the list would come back empty.
    if (refusal.code !== "UNAUTHORIZED") void refreshPast();
  }

  function showFeedback(result: { feedback: Feedback; excludedFromVerdict?: true; detail?: InterviewDetail }) {
    setFeedback({ ...result.feedback, excluded: result.excludedFromVerdict === true, detail: result.detail });
    clearLiveTexts();
    setDetail(null);
    setPhase("feedback");
    setActiveTab("report");
    void refreshPast();
  }

  const setLastAnswer = (text: string, next?: string) =>
    setTurns((prev) => [
      ...prev.slice(0, -1),
      { ...prev[prev.length - 1], answer: text },
      ...(next === undefined ? [] : [{ question: next }]),
    ]);

  async function submitAnswer() {
    if (!sessionId || busyRef.current || !canSend) return;
    const trimmed = answer.trim();
    if (!trimmed) {
      setSlotText("Enter an answer first");
      return;
    }
    if (!answerFits) {
      refuseLongAnswer();
      return;
    }
    await (retrying ? sendRetry(sessionId, trimmed) : sendAnswer(sessionId, trimmed));
  }

  /** Nothing is sent. The message is set a frame after clearing it, so a repeat is announced again. */
  function refuseLongAnswer() {
    clearSlot();
    setFocusNext({ el: () => answerRef.current });
    requestAnimationFrame(() => {
      // Not when the text changed or a request started meanwhile.
      if (busyRef.current || answerRef.current?.value !== answer) return;
      setFailure({ success: false, code: "ANSWER_TOO_LONG", error: answerTooLong(answerLength) });
    });
  }

  /** `resend`: the answer is already saved and only its next question is missing. */
  async function sendAnswer(id: string, text: string, resend = false) {
    if (busyRef.current) return;
    beginRequest();
    setPendingAnswer(text);
    if (resend) {
      setSlotText(MESSAGES.gettingQuestion);
      setFocusNext({ el: () => slotRef.current, preventScroll: justOpenedRef.current });
    }
    // Without a reply, or when saving again failed, the first answer is still saved.
    const lost: InterviewFailure = resend
      ? { success: false, code: "QUESTION_FAILED", stage: "question", answerSaved: true, error: questionFailed() }
      : { success: false, code: "ANSWER_NOT_SAVED", error: MESSAGES.sendFailed };
    let scored = false;
    try {
      const result = await submitInterviewAnswer(id, { text, turnIndex: turns.length - 1 }).catch(() => lost);
      if (resend) setSlotText(null);
      if (!result.success) {
        const refusal = result.code === "ANSWER_NOT_SAVED" ? lost : result;
        scored = refusal.stage === "scoring" || refusal.code === "ALREADY_FINISHED";
        if (refusal.answerSaved) {
          setLastAnswer(text);
          setAnswer("");
        }
        refuse(refusal, () => (scored ? slotRef.current : answerOrSlotRef.current));
        return;
      }
      setAnswer("");
      if (result.done) {
        scored = true;
        showFeedback(result);
      } else if (result.turns) {
        // Time ran out meanwhile: a question that is still open is not shown.
        showSavedTurns(finishWhenIdleRef.current ? result.turns.filter((t) => t.answer) : result.turns);
        setPracticeFb(null);
        if (result.nextLevel) setCurrentLevel(result.nextLevel);
      } else if (practiceActive && result.feedback !== undefined) {
        setLastAnswer(text);
        setPracticeFb({
          feedback: result.feedback,
          heldQuestion: result.question,
          bestScore: result.feedback ? result.feedback.score : null,
          retryCount: 0,
          level: result.level,
          trend: result.levelTrend,
          nextLevel: result.nextLevel,
        });
      } else {
        setLastAnswer(text, finishWhenIdleRef.current ? undefined : result.question);
      }
    } finally {
      setPendingAnswer(null);
      endRequest({ scored });
    }
  }

  /** Practice: a new attempt at the question on screen. A refusal keeps the text in the box. */
  async function sendRetry(id: string, text: string) {
    beginRequest();
    const lost: InterviewFailure = { success: false, code: "RETRY_FAILED", error: MESSAGES.sendFailed };
    let finished = false;
    try {
      const retry = await retryInterviewAnswer(id, { text, turnIndex: turns.length - 1 }).catch(() => lost);
      if (!retry.success) {
        finished = retry.code === "ALREADY_FINISHED";
        refuse(retry, () => (finished ? slotRef.current : answerOrSlotRef.current));
        return;
      }
      const { feedback: attempt, bestScore } = retry;
      if (!attempt) {
        setSlotText("Feedback unavailable for this attempt. Your earlier result is kept.");
        setFocusNext({ el: () => answerOrSlotRef.current });
        return;
      }
      setAnswer("");
      setRetrying(false);
      const prevBest = practiceFb?.bestScore ?? null;
      // The server keeps the best attempt's answer; mirror that in the chat.
      if (bestScore !== null && attempt.score === bestScore && (prevBest === null || bestScore > prevBest)) {
        setLastAnswer(text);
      }
      setPracticeFb((prev) => prev && { ...prev, feedback: attempt, bestScore, retryCount: prev.retryCount + 1 });
    } finally {
      endRequest({ scored: finished });
    }
  }

  function handleNextQuestion() {
    if (!practiceFb || busyRef.current) return;
    const held = practiceFb.heldQuestion;
    if (practiceFb.nextLevel) setCurrentLevel(practiceFb.nextLevel);
    setPracticeFb(null);
    setRetrying(false);
    clearSlot();
    setTurns((prev) => [...prev, { question: held }]);
  }

  function handleBackToFeedback() {
    if (busyRef.current) return;
    setRetrying(false);
    setAnswer("");
    clearSlot();
  }

  function handleRetryQuestion() {
    if (busyRef.current) return;
    clearSlot();
    setAnswer("");
    setRetrying(true);
  }

  function handleSubmitAnswer(e: React.FormEvent) {
    e.preventDefault();
    void submitAnswer();
  }

  function handleAnswerKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      void submitAnswer();
    }
  }

  /** Finishes the interview open in this page. `sessionId` is the only state it reads. */
  async function handleEnd() {
    if (!sessionId || busyRef.current) return;
    beginRequest();
    setScoring(true);
    setFocusNext({ el: () => slotRef.current });
    try {
      const result = await endInterviewEarly(sessionId).catch(
        (): InterviewFailure => ({ success: false, code: "SCORING_FAILED", stage: "scoring", error: scoringFailed() })
      );
      if (!result.success) {
        refuse(result, () => slotRef.current);
      } else if (result.noAnswers) {
        const ranOut = autoEndedRef.current;
        resetToSetup("interview");
        setNotice("The interview ended without any answers, so no score or feedback was saved.");
        setTimeUp(ranOut);
        setFocusNext({ el: selectedTab });
      } else {
        showFeedback(result);
      }
    } finally {
      endRequest({ scored: true });
    }
  }

  timeUpRef.current = () => {
    setTimeUp(true);
    if (finishedElsewhere) return;
    if (busyRef.current) finishWhenIdleRef.current = true;
    else void handleEnd();
  };

  function handleNoticeAction(action: NoticeAction) {
    if (!failure || !sessionId) return;
    if (action === "retry-question") void sendAnswer(sessionId, lastTurn?.answer ?? "", true);
    else if (action === "setup") {
      resetToSetup("interview");
      setFocusNext({ el: selectedTab });
    } else if (action === "open-report") {
      setActiveTab("report");
      void openDetail(sessionId);
    } else void handleEnd();
  }

  async function openDetail(id: string) {
    setPastError(null);
    const result = await getMyInterviewDetail(id).catch(() => null);
    if (!result) setPastError("Couldn't load that interview.");
    // The live interview may have finished meanwhile; its report stays.
    else if (screenRef.current.phase !== "feedback") setDetail(result);
  }

  /** Opens a just-finished report unless the user has moved on. */
  function showDetail(result: InterviewDetail) {
    const now = screenRef.current;
    if (now.activeTab === "report" && now.phase !== "feedback" && !now.detail) setDetail(result);
  }

  const selectedTab = () => document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');

  function closeDetail() {
    const rowId = detail ? pastInterviewId(detail.id) : "";
    setDetail(null);
    setPastError(null);
    setFocusNext({ el: () => document.getElementById(rowId) ?? selectedTab() });
    void refreshPast();
  }

  async function handleGenerateInsights() {
    setInsightsLoading(true);
    setInsightsError(null);
    try {
      const result = await generateMyLearningInsights();
      if (!result.success) {
        setInsightsError(result.error);
        return;
      }
      setInsights(result.insights);
    } catch {
      setInsightsError(LEARNING_PLAN_FAILED);
    } finally {
      setInsightsLoading(false);
    }
  }

  function clearLiveTexts() {
    setAnswer("");
    setPendingAnswer(null);
    setPracticeFb(null);
    setRetrying(false);
    setShowEndConfirm(false);
    setFailure(null);
    setSlotText(null);
  }

  function changeDeadline(ms: number | null) {
    deadlineRef.current = ms;
    setDeadline(ms);
  }

  function clearLiveState() {
    changeDeadline(null);
    clearLiveTexts();
    setTimeUp(false);
    setContinued(false);
    setFetchNext(false);
    setRemainingSeconds(null);
    autoEndedRef.current = false;
    finishWhenIdleRef.current = false;
  }

  function resetToSetup(targetTab: TabId = "interview") {
    clearLiveState();
    setPhase("setup");
    setActiveTab(targetTab);
    setSessionId(null);
    setTurns([]);
    setFeedback(null);
    setDetail(null);
    setNotice(null);
    setSetupError(null);
    setResumeError(null);
    setRoleError(null);
    setPastError(null);
    setResumeFile(null);
    setShowResumeInput(false);
    void refreshPast();
  }

  return (
    <ProtectedRoute>
      <Navigation />
      <div className="min-h-screen bg-slate-950 text-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="mb-8">
            <p className="text-purple-300 font-medium text-xs uppercase tracking-wider mb-2">Mock interview</p>
            <h1 className="text-2xl font-bold text-white">Practice with an AI interviewer</h1>
            <p className="text-sm text-slate-400 mt-1">
              Upload your resume, pick the skills you want to be tested on, and get asked real
              interview questions with feedback at the end.
            </p>
          </div>

          <Tabs
            aria-label="Mock interview sections"
            tabs={[
              { id: "interview", label: "Interview" },
              { id: "report", label: "Report" },
              ...(showProgress ? [{ id: "progress", label: "Progress" }] : []),
              ...(showLearningPlan ? [{ id: "learningPlan", label: "Learning Plan" }] : []),
            ]}
            value={activeTab}
            onValueChange={(id) => {
              setActiveTab(id as TabId);
              if (id === "report") void refreshPast();
            }}
            panels={{
              interview: (
                <>
          {phase !== "interview" && (
            <>
              {phase === "setup" && <CvBanner />}

              {phase === "setup" && (timeUp || notice) && (
                <div role="status" className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
                  {timeUp && <p className="font-medium">Time&apos;s up</p>}
                  {notice && <p>{notice}</p>}
                </div>
              )}

              <form
                onSubmit={handleStart}
                className="rounded-2xl border border-purple-500/20 bg-gradient-to-br from-purple-500/[0.07] via-white/[0.03] to-transparent p-6 space-y-5"
              >
                <div>
                  <label htmlFor="resume-input" className="block text-sm font-medium text-white mb-1.5">Resume (PDF or DOCX)</label>
                  {storedResume && !showResumeInput ? (
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.1] bg-white/[0.04] px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="text-sm text-white truncate">{storedResume.fileName}</p>
                        <p className="text-xs text-slate-500">
                          On file · updated {new Date(storedResume.updatedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowResumeInput(true)}
                        className="shrink-0 text-xs font-medium text-purple-300 hover:text-purple-200"
                      >
                        Replace
                      </button>
                    </div>
                  ) : (
                    <>
                      <input
                        ref={resumeRef}
                        id="resume-input"
                        aria-invalid={resumeError ? true : undefined}
                        aria-describedby={resumeError ? "resume-error" : undefined}
                        type="file"
                        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null;
                          if (file) {
                            const fileError = validateResumeFile(file);
                            if (fileError) {
                              setResumeError(fileError);
                              setResumeFile(null);
                              e.target.value = "";
                              return;
                            }
                          }
                          setResumeError(null);
                          setResumeFile(file);
                        }}
                        className="block w-full text-sm text-slate-300 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-purple-600 file:text-white file:text-sm file:font-medium hover:file:bg-purple-500 file:cursor-pointer cursor-pointer rounded-lg border border-white/[0.1] bg-white/[0.04]"
                      />
                      {resumeFile && <p className="mt-1.5 text-xs text-slate-500">{resumeFile.name}</p>}
                      {storedResume && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowResumeInput(false);
                            setResumeFile(null);
                            setResumeError(null);
                          }}
                          className="mt-1.5 text-xs font-medium text-slate-400 hover:text-slate-300"
                        >
                          Keep current resume ({storedResume.fileName})
                        </button>
                      )}
                    </>
                  )}
                  {cvFeedbackOn && (resumeFile || storedResume) && !resumeError && (
                    <p id="resume-source-note" className="mt-1.5 text-xs text-slate-300">
                      {resumeFile
                        ? `Using uploaded file: ${resumeFile.name} for this interview. Your CV topics still track your scores.`
                        : `Using your saved CV: ${storedResume?.fileName}.${
                            cvTopicCount > 0
                              ? ` ${cvTopicCount} CV ${cvTopicCount === 1 ? "topic" : "topics"} will be covered.`
                              : ""
                          }`}
                    </p>
                  )}
                  {resumeError && (
                    <p id="resume-error" role="alert" className="mt-1.5 text-xs text-red-400">
                      {resumeError}
                    </p>
                  )}
                  <PrivacyLink variant="form" className="mt-1.5 flex min-h-11 w-fit items-center text-xs text-purple-300 underline" />
                </div>

                <div>
                  <label htmlFor="role-input" className="block text-sm font-medium text-white mb-1.5">Target role</label>
                  <input
                    ref={roleRef}
                    id="role-input"
                    type="text"
                    value={role}
                    onChange={(e) => {
                      roleSettledRef.current = true;
                      setRole(e.target.value);
                      setRoleSuggested(false);
                      setRoleError(null);
                    }}
                    placeholder="e.g. Backend Engineer"
                    // Not `required`: the browser's own bubble would replace our message.
                    aria-required="true"
                    aria-invalid={roleError ? true : undefined}
                    aria-describedby={roleError ? "role-error" : roleSuggested ? "role-hint" : undefined}
                    className={`w-full rounded-lg border bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none ${
                      roleError ? "border-red-400 focus:border-red-400" : "border-white/[0.1] focus:border-purple-500"
                    }`}
                  />
                  {roleError ? (
                    <p id="role-error" role="alert" className="mt-1.5 text-xs text-red-400">
                      {roleError}
                    </p>
                  ) : (
                    roleSuggested && (
                      <p id="role-hint" className="mt-1.5 text-xs text-slate-400">
                        {MESSAGES.roleSuggested}
                      </p>
                    )
                  )}
                </div>

                <div>
                  <label htmlFor="skills-input" className="block text-sm font-medium text-white mb-1.5">Skills to focus on</label>
                  <input
                    ref={skillsRef}
                    id="skills-input"
                    type="text"
                    value={skills}
                    onChange={(e) => {
                      setSkills(e.target.value);
                      setSkillsError(null);
                    }}
                    placeholder="e.g. Node.js, MongoDB, system design"
                    aria-invalid={skillsError ? true : undefined}
                    aria-describedby={skillsError ? "skills-error" : undefined}
                    className={`w-full rounded-lg border bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none ${
                      skillsError ? "border-red-400 focus:border-red-400" : "border-white/[0.1] focus:border-purple-500"
                    }`}
                  />
                  {skillsError ? (
                    <p id="skills-error" role="alert" className="mt-1.5 text-xs text-red-400">
                      {skillsError}
                    </p>
                  ) : (
                    <p className="mt-1.5 text-xs text-slate-400">
                      {cvFeedbackOn && cvTopicCount > 0
                        ? "Comma-separated. Leave blank to cover your CV topics."
                        : "Comma-separated. Leave blank to let it infer from your resume."}
                    </p>
                  )}
                </div>

                {roundsOn && (
                  <RoundModePicker round={round} mode={mode} onRoundChange={setRound} onModeChange={setMode} />
                )}

                <div role="group" aria-labelledby="difficulty-label">
                  <p id="difficulty-label" className="block text-sm font-medium text-white mb-1.5">
                    {roundsOn ? "Starting level" : "Difficulty"}
                  </p>
                  <div className="flex gap-2">
                    {(["easy", "medium", "hard"] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={difficulty === d}
                        onClick={() => setDifficulty(d)}
                        className={`flex-1 py-2 px-2 rounded-lg text-sm font-medium transition-colors ${
                          difficulty === d
                            ? "bg-purple-600 text-white"
                            : "bg-white/[0.04] text-slate-400 border border-white/[0.08] hover:bg-white/[0.06]"
                        }`}
                      >
                        <span className="block capitalize">{d}</span>
                        <span className="block text-[11px] font-normal opacity-80">{DIFFICULTY_DESCRIPTIONS[d]}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {roundsOn && (
                  <label className="flex min-h-11 items-center gap-2 text-sm text-white">
                    <input
                      type="checkbox"
                      checked={adaptive}
                      onChange={(e) => setAdaptive(e.target.checked)}
                      className="h-4 w-4 accent-purple-600"
                    />
                    <span>
                      Adapt difficulty to my answers{" "}
                      <span className="text-xs text-slate-400">(harder after strong answers, easier after weak ones)</span>
                    </span>
                  </label>
                )}

                <div role="group" aria-labelledby="duration-label">
                  <p id="duration-label" className="block text-sm font-medium text-white mb-1.5">Duration</p>
                  <div className="flex gap-2">
                    {([30, 60, 90] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={duration === d}
                        onClick={() => setDuration(d)}
                        className={`flex-1 py-2 px-2 rounded-lg text-sm font-medium transition-colors ${
                          duration === d
                            ? "bg-purple-600 text-white"
                            : "bg-white/[0.04] text-slate-400 border border-white/[0.08] hover:bg-white/[0.06]"
                        }`}
                      >
                        <span className="block">{d} min</span>
                        <span className="block text-[11px] font-normal opacity-80">{DURATION_DESCRIPTIONS[d]}</span>
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    The interview wraps up automatically and gives you feedback once time is up.
                  </p>
                </div>

                {verdictOn && (
                  <p id="verdict-rule" role="status" className="text-xs text-slate-300">
                    {roundsOn && mode === "practice"
                      ? MESSAGES.practiceNotCounted
                      : minAnswersRule(MIN_ANSWERS_FOR_VERDICT)}
                  </p>
                )}

                {setupError && <p role="alert" className="text-xs text-red-400">{setupError}</p>}

                {starting && (
                  <p role="status" className="text-xs text-purple-300">
                    Analysing your resume and preparing your first question…
                  </p>
                )}

                <button
                  type="submit"
                  // Not disabled, so focus stays here. handleStart ignores a second submit.
                  aria-disabled={starting || opening || undefined}
                  aria-describedby={verdictOn ? "verdict-rule" : undefined}
                  className="w-full py-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-medium transition-colors aria-disabled:opacity-50"
                >
                  {starting
                    ? "Analysing your resume…"
                    : roundsOn
                      ? buildStartLabel(round, mode, duration)
                      : "Start interview"}
                </button>
              </form>

            </>
          )}

          {phase === "interview" && (
            <div
              ref={cardRef}
              data-live-interview=""
              className="scroll-mt-20 rounded-2xl border border-purple-500/20 bg-gradient-to-br from-purple-500/[0.08] via-white/[0.03] to-transparent overflow-hidden"
            >
              <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-purple-600 to-indigo-600">
                <div className="flex items-center gap-3">
                  <p className="text-sm font-semibold text-white">
                    {questionOpen ? `Question ${turns.length}` : `${answeredOnScreen} answered`}
                  </p>
                  {practiceActive && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-black/20 text-purple-100">
                      {ROUNDS[session.round].label} · Practice mode
                    </span>
                  )}
                  {practiceActive && session.adaptive && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-black/20 text-purple-100 capitalize">
                      Level: {practiceFb?.level ?? currentLevel}
                      {practiceFb?.trend ? ` -> next one ${practiceFb.trend}` : ""}
                    </span>
                  )}
                  {remainingSeconds !== null && (
                    <span
                      role="timer"
                      aria-label="Time remaining"
                      className={`text-xs font-mono tabular-nums px-2 py-0.5 rounded-full ${
                        remainingSeconds <= 60 && !timeUp
                          ? "bg-red-500/90 text-white animate-pulse"
                          : "bg-black/20 text-purple-100"
                      }`}
                    >
                      {formatCountdown(remainingSeconds)}
                    </span>
                  )}
                </div>
                {!timeUp && !finishedElsewhere && (
                  <button
                    ref={endButtonRef}
                    type="button"
                    onClick={() => {
                      if (!busyRef.current) setShowEndConfirm(true);
                    }}
                    aria-disabled={submitting || undefined}
                    className="rounded text-xs font-medium text-purple-100 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white aria-disabled:opacity-50"
                  >
                    End interview
                  </button>
                )}
              </div>

              {continued && (
                <p id="clock-note" className="px-5 pt-3 text-xs text-slate-300">
                  {MESSAGES.clockKeptRunning}
                </p>
              )}

              {startInfo?.source === "upload" && startInfo.fileName && (
                <p className="px-5 pt-3 text-xs text-slate-300">Using uploaded file: {startInfo.fileName}</p>
              )}

              {showEndConfirm && !timeUp && !finishedElsewhere && (
                <InlineConfirm
                  title="End this interview?"
                  description="You will get feedback on the questions you have answered so far. If you have not answered any, nothing is saved."
                  confirmLabel="End interview"
                  busy={submitting}
                  onConfirm={() => void handleEnd()}
                  onCancel={() => {
                    setShowEndConfirm(false);
                    setFocusNext({ el: () => endButtonRef.current });
                  }}
                  className="border-b border-white/[0.06] px-5 py-3"
                />
              )}

              {videoOn && (
                <InterviewVideoPanel
                  stream={media.stream}
                  cameraStatus={media.status}
                  cameraOn={media.cameraOn}
                  onToggleCamera={media.toggleCamera}
                  voiceState={voice.state}
                  muted={voice.muted}
                  onToggleMute={() => voice.setMuted(!voice.muted)}
                  onReplay={voice.replay}
                  canReplay={questionOpen}
                  voiceSupported={voice.isSupported()}
                />
              )}

              <div
                ref={scrollRef}
                role="log"
                aria-live="polite"
                aria-label="Interview conversation"
                tabIndex={0}
                className="max-h-[28rem] min-h-[16rem] space-y-4 overflow-y-auto px-5 py-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-purple-500"
              >
                {turns.map((t, i) => {
                  const shownAnswer = t.answer ?? (i === turns.length - 1 ? pendingAnswer ?? undefined : undefined);
                  return (
                  <div key={i} className="space-y-2">
                    <div className="flex justify-start">
                      <div
                        id={i === turns.length - 1 ? "current-question" : undefined}
                        className="max-w-[85%] rounded-lg bg-white/[0.06] px-3 py-2 text-sm text-slate-100"
                      >
                        {t.question}
                      </div>
                    </div>
                    {shownAnswer && (
                      <div className="flex justify-end">
                        <div className="max-w-[85%] rounded-lg bg-purple-600 px-3 py-2 text-sm text-white whitespace-pre-wrap">
                          {shownAnswer}
                        </div>
                      </div>
                    )}
                  </div>
                  );
                })}
                {submitting && !scoring && questionOpen && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-1 rounded-lg bg-white/[0.06] px-3 py-2.5">
                      <span className="sr-only">Interviewer is typing</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:-0.3s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce [animation-delay:-0.15s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-bounce" />
                    </div>
                  </div>
                )}
              </div>

              <LiveSlot
                ref={slotRef}
                scoring={scoring}
                timeUp={timeUp}
                failure={failure}
                notice={liveNotice}
                text={slotText}
                answeredOnScreen={answeredOnScreen}
                onAction={handleNoticeAction}
              />

              {practiceFb && (!retrying || formHidden) ? (
                <AnswerFeedbackPanel
                  feedback={practiceFb.feedback}
                  bestScore={practiceFb.feedback ? practiceFb.bestScore : null}
                  showBest={practiceFb.retryCount > 0}
                  busy={submitting}
                  hideActions={timeUp || formHidden || finishedElsewhere}
                  onRetry={handleRetryQuestion}
                  onNext={handleNextQuestion}
                />
              ) : !formHidden && (
              <form onSubmit={handleSubmitAnswer} className="border-t border-white/[0.06] px-5 py-3 space-y-3">
                {retrying && (
                  <div className="flex flex-wrap items-center gap-3">
                    <p className="text-xs text-purple-300">Retrying the previous question. Your best attempt is the one that counts.</p>
                    <button
                      type="button"
                      onClick={handleBackToFeedback}
                      aria-disabled={submitting || undefined}
                      className="min-h-11 rounded-lg border border-white/[0.15] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.06] aria-disabled:opacity-50"
                    >
                      Back to feedback
                    </button>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={answerMode === "type"}
                    onClick={() => setAnswerMode("type")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                      answerMode === "type"
                        ? "bg-purple-600 text-white"
                        : "bg-white/[0.04] text-slate-400 border border-white/[0.08] hover:bg-white/[0.06]"
                    }`}
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h.01M12 12h.01M15 12h.01M17 20H7a2 2 0 01-2-2V8a2 2 0 012-2h12a2 2 0 012 2v10a2 2 0 01-2 2z" />
                    </svg>
                    Type
                  </button>
                  <button
                    type="button"
                    aria-pressed={answerMode === "speak"}
                    onClick={() => setAnswerMode("speak")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                      answerMode === "speak"
                        ? "bg-purple-600 text-white"
                        : "bg-white/[0.04] text-slate-400 border border-white/[0.08] hover:bg-white/[0.06]"
                    }`}
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11a7 7 0 01-14 0M12 18v3m-4 0h8M12 1a3 3 0 00-3 3v7a3 3 0 006 0V4a3 3 0 00-3-3z" />
                    </svg>
                    Speak
                  </button>
                </div>

                {answerMode === "speak" && (
                  <AudioRecorder
                    showLivePreview
                    disabled={voice.state === "speaking" || submitting}
                    onTranscriptionComplete={(transcription) =>
                      setAnswer((prev) => (prev ? `${prev} ${transcription}` : transcription))
                    }
                    onError={setSlotText}
                  />
                )}

                <textarea
                  ref={answerRef}
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  onKeyDown={handleAnswerKeyDown}
                  aria-label="Your answer"
                  // A log that appears already filled is not read out.
                  aria-describedby={
                    [continued && "clock-note current-question", counterShown && "answer-counter"]
                      .filter(Boolean)
                      .join(" ") || undefined
                  }
                  aria-invalid={!answerFits || undefined}
                  placeholder={answerMode === "speak" ? "Your transcribed answer will appear here - edit if needed..." : "Type your answer..."}
                  // Read-only instead of disabled, so focus stays in the box.
                  readOnly={submitting}
                  rows={3}
                  className={`read-only:opacity-60 w-full resize-none rounded-lg border bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none ${
                    answerFits ? "border-white/[0.1] focus:border-purple-500" : "border-red-400 focus:border-red-400"
                  }`}
                />
                {counterShown && (
                  <p id="answer-counter" className={`text-xs ${answerFits ? "text-slate-300" : "font-medium text-red-400"}`}>
                    {answerCounter(answerLength)}
                  </p>
                )}
                <AnswerLengthStatus length={answerLength} />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">Ctrl/Cmd + Enter to send</span>
                  <button
                    type="submit"
                    disabled={!answer.trim()}
                    aria-disabled={!canSend || undefined}
                    className="rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-500 disabled:opacity-50 aria-disabled:opacity-50"
                  >
                    Submit answer
                  </button>
                </div>
              </form>
              )}
            </div>
          )}

                </>
              ),
              report: (
                <>
          {listVisible && (
            <>
              {pastLoaded && pastSessions.length === 0 && (
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5">
                  <p className="text-sm font-medium text-white mb-1">Your first mock interview</p>
                  <p className="text-sm text-slate-400">
                    Upload your resume and the AI interviewer asks questions tailored to it, one at a
                    time, within the time you choose. When it wraps up you get a score, strengths, and
                    areas to improve, and you can reopen it here later.
                  </p>
                </div>
              )}

            </>
          )}
          <PastInterviews
            visible={listVisible}
            sessions={pastSessions}
            receivedAt={receivedAt}
            openSessionId={phase === "interview" && !finishedElsewhere ? sessionId : null}
            recoveryOn={Boolean(interview.finishRecovery)}
            roundsOn={roundsOn}
            error={pastError}
            onOpen={openDetail}
            onDetail={showDetail}
            onRefresh={refreshPast}
            continueOn={!starting && (phase !== "interview" || finishedElsewhere)}
            onContinue={openInterview}
          />
          {listVisible && (
            <>
              {!showLearningPlan && (insights || pastSessions.some((s) => s.status === "completed")) && (
                <div className="mt-8">
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Your learning plan</p>
                    <button
                      type="button"
                      onClick={handleGenerateInsights}
                      disabled={insightsLoading}
                      className="text-xs font-medium text-purple-300 hover:text-purple-200 disabled:opacity-50"
                    >
                      {insightsLoading ? "Analyzing…" : insights ? "Refresh" : "Generate"}
                    </button>
                  </div>

                  {insightsError && <p className="mb-2 text-xs text-red-400">{insightsError}</p>}

                  {insights ? (
                    <div className="rounded-2xl border border-purple-500/20 bg-gradient-to-br from-purple-500/[0.07] via-white/[0.03] to-transparent p-5">
                      <p className="text-sm text-slate-200 leading-relaxed mb-4">{insights.overallSummary}</p>
                      <div className="space-y-2.5">
                        {insights.topics.map((t, i) => (
                          <div
                            key={i}
                            className="flex items-start gap-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2.5"
                          >
                            <span
                              className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                t.priority === "high"
                                  ? "bg-red-500/20 text-red-300"
                                  : t.priority === "medium"
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-slate-500/20 text-slate-300"
                              }`}
                            >
                              {t.priority}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-white">{t.topic}</p>
                              <p className="text-xs text-slate-400 mt-0.5">{t.reason}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="mt-4 text-xs text-slate-500">
                        Based on {insights.basedOnSessionCount} interview{insights.basedOnSessionCount === 1 ? "" : "s"} · updated{" "}
                        {new Date(insights.generatedAt).toLocaleDateString()}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 text-center">
                      <p className="text-sm text-slate-400">
                        See a cumulative view of the topics you keep needing to work on, based on all your
                        past interview feedback.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {phase === "feedback" && feedback && (
            <FeedbackView
              feedback={feedback}
              detail={feedback.detail}
              roundsOn={roundsOn}
              verdictOn={verdictOn}
              timeUp={timeUp}
              sessionId={sessionId}
            >
              {showLearningPlan ? (
                <button
                  onClick={() => setActiveTab("learningPlan")}
                  className="w-full py-2.5 mb-3 rounded-lg border border-purple-500/30 text-purple-300 hover:bg-purple-500/10 text-sm font-medium transition-colors"
                >
                  View my learning plan
                </button>
              ) : (
                <>
                {insightsError && <p className="mb-2 text-xs text-red-400">{insightsError}</p>}

                <button
                  onClick={handleGenerateInsights}
                  disabled={insightsLoading}
                  className="w-full py-2.5 mb-3 rounded-lg border border-purple-500/30 text-purple-300 hover:bg-purple-500/10 text-sm font-medium transition-colors disabled:opacity-50"
                >
                  {insightsLoading ? "Updating your learning plan…" : "Update my learning plan"}
                </button>
                </>
              )}

              <button
                onClick={() => resetToSetup("interview")}
                className="w-full py-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-medium transition-colors"
              >
                Start another interview
              </button>
            </FeedbackView>
          )}

          {detail && (
            <InterviewDetailView
              key={detail.id}
              detail={detail}
              roundsOn={roundsOn}
              verdictOn={verdictOn}
              onBack={closeDetail}
            />
          )}
                </>
              ),
              ...(showProgress
                ? { progress: <ProgressPanel active={activeTab === "progress"} /> }
                : {}),
              ...(showLearningPlan
                ? { learningPlan: <LearningPlanPanel active={activeTab === "learningPlan"} /> }
                : {}),
            }}
          />
        </div>
      </div>
      <LeaveGuard
        active={phase === "interview" && !timeUp && !finishedElsewhere}
        fallbackFocusRef={answerOrSlotRef}
      />
    </ProtectedRoute>
  );
}
