export const ANNOUNCEMENT_LABELS = ["new", "improved", "fix"] as const;
export type AnnouncementLabel = (typeof ANNOUNCEMENT_LABELS)[number];

export type AnnouncementStatus = "draft" | "published" | "unpublished";

export type AnnouncementEmailStatus =
  | "none"
  | "queued"
  | "partial"
  | "sent"
  | "skipped_not_configured"
  | "skipped_flag_off"
  | "cancelled";

/** What a signed-in user sees in the "What's new" panel. Dates are ISO strings. */
export interface Announcement {
  id: string;
  title: string;
  summary: string;
  label: AnnouncementLabel;
  link?: string;
  linkText?: string;
  publishedAt: string;
  unread: boolean;
}

export interface WhatsNewData {
  items: Announcement[];
  unreadCount: number;
  featureEmails: boolean;
}

export interface AdminAnnouncementRow {
  id: string;
  title: string;
  summary: string;
  label: AnnouncementLabel;
  link?: string;
  linkText?: string;
  status: AnnouncementStatus;
  createdAt: string;
  publishedAt?: string;
  email: {
    requested: boolean;
    status: AnnouncementEmailStatus;
    sentCount: number;
    targetCount: number;
  };
  /** Users with announcementsLastReadAt >= publishedAt. */
  readCount: number;
}

export interface AnnouncementInput {
  title: string;
  summary: string;
  link?: string;
  linkText?: string;
  label: string;
  email: boolean;
}

export type AnnouncementFieldErrors = Partial<Record<"title" | "summary" | "link" | "linkText" | "label", string>>;

export interface SendRunResult {
  ok: boolean;
  considered: number;
  sent: number;
  failed: number;
  skipped?: string;
}
