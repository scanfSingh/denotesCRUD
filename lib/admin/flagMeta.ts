/**
 * Static admin-console metadata for feature flags. Plain labels and
 * dependencies only exist as comments in lib/featureFlags.ts and
 * FEATURE_FLAGS.md, so they are transcribed here. A test
 * (lib/admin/__tests__/flagMeta.test.ts) pins every key to a real flag
 * path so this cannot drift silently. Flags not listed fall back to the
 * humanised label and show no dependency text.
 */

/** Category (first segment of a flag path) to section heading. */
export const FLAG_GROUP_LABELS: Record<string, string> = {
  audioNotes: "Audio notes",
  topics: "Topics",
  notes: "Notes",
  social: "Social",
  ragChat: "AI chat",
  interview: "Interview",
  jobReady: "Job ready",
  dailyPractice: "Daily practice",
  jobMatch: "Job match",
  announcements: "Announcements",
  analytics: "Analytics",
  account: "Account",
  privacy: "Privacy",
  ui: "Interface",
  navigation: "Navigation",
};

export interface FlagMeta {
  /** Plain label shown instead of the humanised key. */
  label?: string;
  /** Flag paths that must also be on for this flag to have any effect. */
  needs?: string[];
  /** Environment requirement, shown as plain text (names only). */
  needsEnv?: string;
}

export const FLAG_META: Record<string, FlagMeta> = {
  "audioNotes.enabled": { label: "Audio notes" },
  "audioNotes.aiProcessing": { label: "AI processing", needs: ["audioNotes.enabled"], needsEnv: "an OpenAI API key" },
  "audioNotes.liveTranscriptionPreview": { label: "Live transcription preview", needs: ["audioNotes.enabled"] },
  "audioNotes.topicLinking": { label: "Link notes to topics", needs: ["audioNotes.enabled"] },

  "topics.enabled": { label: "Topics" },
  "topics.sharing": { label: "Topic sharing", needs: ["topics.enabled"] },
  "topics.viewPage": { label: "Read-only mode", needs: ["topics.enabled"] },

  "notes.enabled": { label: "Notes" },
  "notes.richTextEditor": { label: "Rich text editor", needs: ["notes.enabled"] },
  "notes.summaries": { label: "Note summaries", needs: ["notes.enabled"] },
  "notes.tasks": { label: "Tasks" },

  "social.friends": { label: "Friends" },
  "social.sharedTopics": { label: "Shared with me" },
  "social.invites": { label: "Friend invites" },

  "ragChat.enabled": {
    label: "AI chat widget",
    needsEnv: "UPSTASH_VECTOR_REST_URL, UPSTASH_VECTOR_REST_TOKEN and GEMINI_API_KEY or GROQ_API_KEY",
  },

  "interview.enabled": { label: "Mock interviews", needsEnv: "GEMINI_API_KEY or GROQ_API_KEY" },
  "interview.video": { label: "Video interview", needs: ["interview.enabled"] },
  "interview.progressTracking": { label: "Progress tracking", needs: ["interview.enabled"] },
  "interview.learningPlan": { label: "Learning plan tab", needs: ["interview.enabled"] },
  "interview.homeProgress": { label: "Interview progress on home", needs: ["interview.enabled"] },
  "interview.jobReadyVerdict": {
    label: "Job-ready verdict",
    needs: ["interview.enabled", "interview.progressTracking"],
  },
  "interview.roundsPractice": { label: "Interview rounds and practice mode", needs: ["interview.enabled"] },
  "interview.finishRecovery": { label: "Finish or continue interrupted interviews", needs: ["interview.enabled"] },

  "dailyPractice.enabled": { label: "Daily practice", needsEnv: "GEMINI_API_KEY or GROQ_API_KEY" },
  "dailyPractice.reminders": {
    label: "Practice reminder emails",
    needs: ["dailyPractice.enabled"],
    needsEnv: "CRON_SECRET and RESEND_API_KEY",
  },
  "dailyPractice.voice": {
    label: "Voice answers",
    needs: ["dailyPractice.enabled"],
  },

  "jobReady.cvOnboarding": {
    label: "CV onboarding",
    needs: ["topics.enabled"],
    needsEnv: "GEMINI_API_KEY or GROQ_API_KEY",
  },
  "jobReady.interviewFeedback": {
    label: "Interview feedback on CV topics",
    needs: ["interview.enabled", "interview.progressTracking", "jobReady.cvOnboarding", "topics.enabled"],
  },
  "jobReady.readinessSummary": {
    label: "Job-readiness summary",
    needs: ["interview.enabled", "interview.progressTracking", "jobReady.cvOnboarding", "topics.enabled"],
  },

  "jobMatch.enabled": { label: "Job match", needsEnv: "GEMINI_API_KEY or GROQ_API_KEY" },
  "announcements.enabled": { label: "Announcements" },
  "announcements.email": {
    label: "Announcement emails",
    needs: ["announcements.enabled"],
    needsEnv: "CRON_SECRET and RESEND_API_KEY",
  },
  "analytics.enabled": { label: "Growth analytics" },
  "account.selfDeletion": { label: "Account deletion" },
  "privacy.page": { label: "Privacy page" },

  "ui.darkMode": { label: "Dark mode toggle" },
  "ui.apiStatusIndicator": { label: "API status indicator" },

  "navigation.home": { label: "Home link" },
  "navigation.tasks": { label: "Tasks link" },
  "navigation.topics": { label: "Topics link" },
  "navigation.audioNotes": { label: "Audio notes link" },
  "navigation.interview": { label: "Mock interview link" },
  "navigation.friends": { label: "Friends link" },
  "navigation.jobMatch": { label: "Job match link", needs: ["jobMatch.enabled"] },
  "navigation.announcements": { label: "What's new bell", needs: ["announcements.enabled"] },
  "navigation.profile": { label: "Profile link" },
};
