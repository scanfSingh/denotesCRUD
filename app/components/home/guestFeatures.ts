import type { FeatureFlags } from "@/lib/featureFlags";

export type GuestFeatureId = "topics" | "linked" | "tasks" | "share" | "interviews" | "private";

export interface GuestFeature {
  id: GuestFeatureId;
  title: string;
  description: string;
}

type Flags = Partial<{ [K in keyof FeatureFlags]: Partial<FeatureFlags[K]> }>;

/** Hero sentence about interviews: only when the feature is on. */
export function showInterviewHeroLine(flags: Flags): boolean {
  return Boolean(flags.interview?.enabled);
}

/** Ordered guest feature cards, each gated by the flag of the feature it describes. */
export function getGuestFeatures(flags: Flags): GuestFeature[] {
  const topicsOn = Boolean(flags.topics?.enabled);
  const cards: GuestFeature[] = [];

  if (topicsOn) {
    cards.push({
      id: "topics",
      title: "Topics & subjects",
      description: flags.notes?.richTextEditor
        ? "Nest topics under parents, group them by subject and write with rich text."
        : "Nest topics under parents and group them by subject.",
    });
    cards.push({
      id: "linked",
      title: "Linked ideas",
      description: "Connect related topics and jump between them in one click.",
    });
  }

  if (flags.notes?.tasks) {
    cards.push({
      id: "tasks",
      title: "Tasks",
      description: flags.social?.friends
        ? "Keep a to-do list next to your notes and assign tasks to your friends."
        : "Keep a to-do list next to your notes.",
    });
  }

  if (flags.topics?.sharing && flags.social?.sharedTopics) {
    cards.push({
      id: "share",
      title: "Share with friends",
      description: "Send topics to friends; they read them in a clean, read-only view.",
    });
  }

  if (flags.interview?.enabled) {
    const withTracking = flags.interview.progressTracking && flags.interview.learningPlan;
    cards.push({
      id: "interviews",
      title: "Mock interviews",
      description:
        "Practise with a mock interview and get feedback on your answers." +
        (withTracking ? " Track your scores and follow a learning plan." : ""),
    });
  }

  cards.push({
    id: "private",
    title: "Private by default",
    description: "Your notes are yours; only what you share is visible to others.",
  });

  return cards;
}
