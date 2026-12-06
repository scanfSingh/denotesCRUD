import { escapeHtml } from "@/lib/security/escapeHtml";
import { LABEL_TEXT } from "./format";
import type { AnnouncementLabel } from "@/types/announcements";

export interface AnnouncementEmailContent {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
}

export interface AnnouncementEmailInput {
  title: string;
  summary: string;
  label: AnnouncementLabel;
  link?: string;
  linkText?: string;
  /** Recipient first name; falls back to "there". */
  firstName?: string;
  unsubscribeToken: string;
}

function baseUrl(): string {
  return (process.env.NEXTAUTH_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export function buildAnnouncementUnsubscribeUrl(token: string): string {
  return `${baseUrl()}/api/announcements/unsubscribe?t=${encodeURIComponent(token)}`;
}

/** All admin-authored text is HTML-escaped. No recipient address appears in the content. */
export function buildAnnouncementEmail(input: AnnouncementEmailInput): AnnouncementEmailContent {
  const unsubscribeUrl = buildAnnouncementUnsubscribeUrl(input.unsubscribeToken);
  const app = baseUrl();
  const ctaUrl = input.link ? `${app}${input.link}` : `${app}/`;
  const ctaText = input.linkText || (input.link ? "Try it" : "Open denotes");
  const name = (input.firstName || "").trim() || "there";
  const label = LABEL_TEXT[input.label] ?? "New";
  const subject = `New on denotes: ${input.title}`;

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <p style="margin: 0 0 8px;"><span style="border: 1px solid #333; padding: 2px 8px; font-size: 12px; font-weight: bold; text-transform: uppercase;">${escapeHtml(label)}</span></p>
  <h1 style="font-size: 22px; margin: 8px 0;">${escapeHtml(input.title)}</h1>
  <p>Hi ${escapeHtml(name)},</p>
  <p>${escapeHtml(input.summary)}</p>
  <p><a href="${escapeHtml(ctaUrl)}" style="background: #4f46e5; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">${escapeHtml(ctaText)}</a></p>
  <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
  <p style="font-size: 12px; color: #666;">You get this because feature emails are on. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a> or turn them off in the What's new panel.</p>
</body>
</html>`;
  const text = `${label}: ${input.title}\n\nHi ${name},\n\n${input.summary}\n\n${ctaText}: ${ctaUrl}\n\nUnsubscribe: ${unsubscribeUrl}\n`;
  return {
    subject,
    html,
    text,
    headers: {
      "List-Unsubscribe": `<${unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
