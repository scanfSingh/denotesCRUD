/**
 * Feature Flags Configuration
 * 
 * Toggle features on/off by changing the values below.
 * These can also be driven by environment variables for production flexibility.
 */

export const featureFlags = {
  // Audio Notes Features
  audioNotes: {
    /** Enable/disable the entire audio notes feature */
    enabled: process.env.NEXT_PUBLIC_FF_AUDIO_NOTES !== "false",
    
    /** Enable AI processing of transcriptions (requires OpenAI API key) */
    aiProcessing: process.env.NEXT_PUBLIC_FF_AI_PROCESSING === "true",
    
    /** Show live transcription preview while recording */
    liveTranscriptionPreview: process.env.NEXT_PUBLIC_FF_LIVE_PREVIEW !== "false",
    
    /** Allow linking notes to topics */
    topicLinking: process.env.NEXT_PUBLIC_FF_TOPIC_LINKING !== "false",
  },

  // Topics Features
  topics: {
    /** Enable/disable topics feature */
    enabled: process.env.NEXT_PUBLIC_FF_TOPICS !== "false",
    
    /** Enable sharing topics with friends */
    sharing: process.env.NEXT_PUBLIC_FF_TOPIC_SHARING !== "false",
    
    /** Read-only mode and mode toggle on /topics (off = Edit-only) */
    viewPage: process.env.NEXT_PUBLIC_FF_TOPICS_VIEW !== "false",
  },

  // Notes Features
  notes: {
    /** Enable/disable notes feature */
    enabled: process.env.NEXT_PUBLIC_FF_NOTES !== "false",
    
    /** Enable rich text editor for notes */
    richTextEditor: process.env.NEXT_PUBLIC_FF_RICH_TEXT !== "false",
    
    /** Enable note summaries */
    summaries: process.env.NEXT_PUBLIC_FF_SUMMARIES !== "false",
    
    /** Enable tasks/crud page */
    tasks: process.env.NEXT_PUBLIC_FF_TASKS !== "false",
  },

  // Social Features
  social: {
    /** Enable friends feature */
    friends: process.env.NEXT_PUBLIC_FF_FRIENDS !== "false",
    
    /** Show "Shared with me" in Topics, plus the home section and tile */
    sharedTopics: process.env.NEXT_PUBLIC_FF_SHARED_TOPICS !== "false",
    

    /** Invite people who aren't on Denotes yet (email invite + personal link) */
    invites: process.env.NEXT_PUBLIC_FF_INVITES !== "false",
  },

  // Auth Features
  auth: {
    /** Enable Google OAuth login */
    googleAuth: process.env.NEXT_PUBLIC_FF_GOOGLE_AUTH !== "false",
    
    /** Enable email/password login */
    emailAuth: process.env.NEXT_PUBLIC_FF_EMAIL_AUTH !== "false",
    
    /** Enable forgot password feature */
    forgotPassword: process.env.NEXT_PUBLIC_FF_FORGOT_PASSWORD !== "false",
  },

  // RAG Chat Feature (AI assistant grounded on ingested docs content)
  ragChat: {
    /** Enable the floating chat widget. Off by default since it needs
     * Upstash Vector + OpenAI configured (see RAG_CHAT_SETUP.md). */
    enabled: process.env.NEXT_PUBLIC_FF_RAG_CHAT === "true",
  },

  // Mock Interview Feature (AI-run interview grounded on an uploaded
  // resume, see MOCK_INTERVIEW_SETUP.md)
  interview: {
    /** Enable the mock interview page. Off by default since it needs
     * GEMINI_API_KEY/GROQ_API_KEY configured. */
    enabled: process.env.NEXT_PUBLIC_FF_INTERVIEW === "true",

    /** Level 1 "video interview": self-view webcam + spoken questions
     * (Kokoro TTS in-browser). On by default; set the env var to "false"
     * (or flip it in the admin dashboard) to turn it off. It prompts for
     * the camera and downloads a ~90 MB model on first use. */
    video: process.env.NEXT_PUBLIC_FF_INTERVIEW_VIDEO !== "false",

    /** Per-answer scores, the Progress tab and revision suggestions.
     * On by default; set the env var to "false" to turn it off. */
    progressTracking: process.env.NEXT_PUBLIC_FF_INTERVIEW_PROGRESS !== "false",

    /** Dedicated "Learning Plan" tab: an actionable plan built from weak
     * topics and interview feedback. On by default; set the env var to
     * "false" to turn it off (the plan card stays on the Report tab). */
    learningPlan: process.env.NEXT_PUBLIC_FF_INTERVIEW_LEARNING_PLAN !== "false",

    /** "Interview progress" widget on the home page for signed-in users.
     * On by default; set the env var to "false" to hide it. Needs
     * interview.enabled; its sections also follow progressTracking and
     * learningPlan. */
    homeProgress: process.env.NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS !== "false",

    /** "Job ready" verdict and graph (average of the last 5 completed
     * interviews >= 8) on the Progress tab and home. On by default; set the
     * env var to "false" to turn it off (home then keeps its sparkline).
     * Needs interview.enabled and interview.progressTracking. */
    jobReadyVerdict: process.env.NEXT_PUBLIC_FF_INTERVIEW_JOB_READY_VERDICT !== "false",

    /** Interview rounds (technical, behavioral, system design, HR), Practice
     * vs Real mode with per-answer feedback and retry, and adaptive
     * difficulty. Off by default; set the env var to "true" (or enable it in
     * /admin/flags) to turn it on. Needs interview.enabled. */
    roundsPractice: process.env.NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE === "true",

    /** Buttons in the Report tab that finish or close an interrupted
     * interview. On by default; set the env var to "false" to turn it off
     * (those rows then show "In progress"). Needs interview.enabled. */
    finishRecovery: process.env.NEXT_PUBLIC_FF_INTERVIEW_FINISH_RECOVERY !== "false",
  },

  // Job ready (CV onboarding: CV upload on home, topics generated from it)
  jobReady: {
    /** "Get job ready" CV card on home, CV section on Profile, and the
     * topics generated from an uploaded CV. On by default; set the env
     * var to "false" to turn it off. Needs topics.enabled and
     * GEMINI_API_KEY and/or GROQ_API_KEY. */
    cvOnboarding: process.env.NEXT_PUBLIC_FF_JOB_READY_CV !== "false",

    /** Interviews seeded from the saved CV topics, per-CV-topic scores on
     * the Progress tab and interview feedback appended to CV topic pages.
     * On by default; set the env var to "false" to turn it off. Needs
     * interview.enabled, interview.progressTracking, jobReady.cvOnboarding
     * and topics.enabled. */
    interviewFeedback: process.env.NEXT_PUBLIC_FF_JOB_READY_INTERVIEW !== "false",

    /** "How job-ready am I?" summary on home (replaces the "CV topics
     * ready" state). On by default; set the env var to "false" to turn it
     * off. Same dependencies as interviewFeedback. */
    readinessSummary: process.env.NEXT_PUBLIC_FF_JOB_READY_SUMMARY !== "false",

    /** "Share my report card" for job-ready users and the public /u/<slug>
     * page. On by default; set the env var to "false" to turn it off. Needs
     * interview.enabled, interview.progressTracking and
     * interview.jobReadyVerdict. */
    reportCard: process.env.NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD !== "false",
  },

  // Daily practice (one question a day, streaks, reminder email)
  dailyPractice: {
    /** Daily practice card on the signed-in home. On by default; set the env
     * var to "false" to turn it off. */
    enabled: process.env.NEXT_PUBLIC_FF_DAILY_PRACTICE !== "false",

    /** Reminder emails (cron) and the Profile opt-out toggle. On by default;
     * set the env var to "false" to turn it off. Needs dailyPractice.enabled. */
    reminders: process.env.NEXT_PUBLIC_FF_DAILY_PRACTICE_REMINDERS !== "false",

    /** Dictate the answer with the browser speech recognizer (Type/Speak toggle).
     * On by default; set the env var to "false" to turn it off. Needs
     * dailyPractice.enabled and audioNotes.enabled. */
    voice: process.env.NEXT_PUBLIC_FF_DAILY_PRACTICE_VOICE !== "false",
  },

  // Job match (paste a job description, compare with CV and topics)
  jobMatch: {
    /** /job-match page and its actions. On by default; set the env var to
     * "false" to turn it off. Needs GEMINI_API_KEY and/or GROQ_API_KEY. */
    enabled: process.env.NEXT_PUBLIC_FF_JOB_MATCH !== "false",
  },

  // Announcements ("What's new" bell, admin authoring, optional feature email)
  announcements: {
    /** "What's new" bell and panel, /admin/announcements, the unsubscribe
     * route and the email cron. On by default; set the env var to "false" to
     * turn it off. */
    enabled: process.env.NEXT_PUBLIC_FF_ANNOUNCEMENTS !== "false",

    /** Email opted-in users when an announcement is published. On by
     * default; set the env var to "false" to turn it off. Needs
     * announcements.enabled, CRON_SECRET and RESEND_API_KEY. */
    email: process.env.NEXT_PUBLIC_FF_ANNOUNCEMENTS_EMAIL !== "false",
  },

  // Analytics (server-side first-time funnel events, no PII)
  analytics: {
    /** Record funnel events and show the admin "Growth funnel" section. On
     * by default; set the env var to "false" to turn it off. */
    enabled: process.env.NEXT_PUBLIC_FF_ANALYTICS !== "false",
  },

  // Account (self-service deletion in Profile)
  account: {
    /** "Delete account" in Profile and its actions. Off by default; set the
     * env var to "true" (or enable it in /admin/flags) to turn it on. Turning
     * it off stops new requests only; a started deletion still finishes. */
    selfDeletion: process.env.NEXT_PUBLIC_FF_ACCOUNT_DELETION === "true",
  },

  // Public privacy page
  privacy: {
    /** /privacy and the links to it. Off by default; set the env var to "true"
     * (or enable it in /admin/flags). The page also needs the three details at
     * /admin/privacy. */
    page: process.env.NEXT_PUBLIC_FF_PRIVACY_PAGE === "true",
  },

  // UI Features
  ui: {
    /** Enable dark mode toggle */
    darkMode: process.env.NEXT_PUBLIC_FF_DARK_MODE !== "false",
    
    /** Show API status indicator */
    apiStatusIndicator: process.env.NEXT_PUBLIC_FF_API_STATUS !== "false",
  },

  // Navigation Features
  navigation: {
    /** Show Home link */
    home: process.env.NEXT_PUBLIC_FF_NAV_HOME !== "false",

    
    /** Show Tasks link */
    tasks: process.env.NEXT_PUBLIC_FF_NAV_TASKS !== "false",
    
    /** Show Topics link */
    topics: process.env.NEXT_PUBLIC_FF_NAV_TOPICS !== "false",
    
    /** Show Audio Notes link */
    audioNotes: process.env.NEXT_PUBLIC_FF_NAV_AUDIO_NOTES !== "false",
    
    /** Show Mock Interview link */
    interview: process.env.NEXT_PUBLIC_FF_NAV_INTERVIEW !== "false",

    /** Show Friends link */
    friends: process.env.NEXT_PUBLIC_FF_NAV_FRIENDS !== "false",

    /** Show Job Match link */
    jobMatch: process.env.NEXT_PUBLIC_FF_NAV_JOB_MATCH !== "false",
    
    
    /** Show the "What's new" bell. Needs announcements.enabled. */
    announcements: process.env.NEXT_PUBLIC_FF_NAV_ANNOUNCEMENTS !== "false",

    /** Show Profile link */
    profile: process.env.NEXT_PUBLIC_FF_NAV_PROFILE !== "false",
  },
};

// Type for accessing feature flags
export type FeatureFlags = typeof featureFlags;

// Helper function to check if a feature is enabled
export function isFeatureEnabled(
  category: keyof FeatureFlags,
  feature: string
): boolean {
  const categoryFlags = featureFlags[category] as Record<string, boolean>;
  return categoryFlags?.[feature] ?? false;
}

// Helper hook for client components
export function useFeatureFlag(
  category: keyof FeatureFlags,
  feature: string
): boolean {
  return isFeatureEnabled(category, feature);
}

// ---------------------------------------------------------------------
// Database-backed flags (admin dashboard)
// ---------------------------------------------------------------------
//
// The static `featureFlags` object above is env-var-driven and still
// exists as (a) the TypeScript shape every flag doc must match, (b)
// the "factory default" seed for a brand new deployment's DB doc and
// for the admin dashboard's "Reset" action, and (c) a safe fallback if
// the database is ever unreachable. The database (see
// lib/featureFlagOverrides.ts) is the actual runtime source of truth -
// every flag lives there, not just the ones an admin has touched.
//
// Everything below is pure (no I/O), so it's safe to import from both
// server and client code.

/** Categories intentionally left out of the runtime-toggleable
 * dashboard. Auth methods stay env-only so an admin can never
 * accidentally lock everyone - including themselves - out of login by
 * flipping a switch in the UI. */
const NON_TOGGLEABLE_CATEGORIES: (keyof FeatureFlags)[] = ["auth"];

export interface FeatureFlagEntry {
  /** Dot path used as the flag's key in the database, e.g. "ragChat.enabled". */
  path: string;
  category: string;
  key: string;
  /** Human-readable label derived from the key, e.g. "Enabled". */
  label: string;
  envDefault: boolean;
}

function humanizeFlagKey(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Flat list of every boolean flag eligible for the admin dashboard,
 * derived from the static `featureFlags` object above so it can never
 * drift out of sync with new flags added there. */
export function listToggleableFlags(): FeatureFlagEntry[] {
  const entries: FeatureFlagEntry[] = [];
  for (const [category, group] of Object.entries(featureFlags)) {
    if (NON_TOGGLEABLE_CATEGORIES.includes(category as keyof FeatureFlags)) continue;
    for (const [key, value] of Object.entries(group as Record<string, unknown>)) {
      if (typeof value !== "boolean") continue;
      entries.push({
        path: `${category}.${key}`,
        category,
        key,
        label: humanizeFlagKey(key),
        envDefault: value,
      });
    }
  }
  return entries;
}

/** Reads a single dot-path boolean straight out of the static
 * `featureFlags` object, e.g. getStaticFlag("ragChat.enabled"). Used
 * as the "factory default" a flag resets back to. */
export function getStaticFlag(path: string): boolean {
  const [category, key] = path.split(".");
  const group = (featureFlags as unknown as Record<string, Record<string, unknown>>)[category];
  return Boolean(group?.[key]);
}

/** Reads a single dot-path boolean out of any FeatureFlags-shaped
 * object - used for both the static defaults and a flag set loaded
 * from the database. */
export function getFlagAtPath(flags: FeatureFlags, path: string): boolean {
  const [category, key] = path.split(".");
  const group = (flags as unknown as Record<string, Record<string, unknown>>)[category];
  return Boolean(group?.[key]);
}

/**
 * Deep-merges a (possibly partial/legacy) flag set loaded from the
 * database on top of the current factory defaults. This is what makes
 * it safe to add a brand new flag to `featureFlags` above at any time:
 * an older database doc that predates that flag simply won't have it,
 * and this fills the gap with the env-var default instead of
 * `undefined`, category by category.
 */
export function mergeWithDefaults(dbFlags: Partial<FeatureFlags> | null | undefined): FeatureFlags {
  const merged = JSON.parse(JSON.stringify(featureFlags)) as Record<string, Record<string, unknown>>;
  if (dbFlags) {
    for (const [category, group] of Object.entries(dbFlags)) {
      if (!group || typeof group !== "object") continue;
      merged[category] = { ...(merged[category] || {}), ...(group as Record<string, unknown>) };
    }
  }
  return merged as unknown as FeatureFlags;
}

