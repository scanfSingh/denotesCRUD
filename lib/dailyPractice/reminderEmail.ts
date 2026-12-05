import { escapeHtml } from "@/lib/security/escapeHtml";

export interface ReminderEmailContent {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
}

function baseUrl(): string {
  return (process.env.NEXTAUTH_URL || "http://localhost:3000").replace(/\/+$/, "");
}

export function buildUnsubscribeUrl(token: string): string {
  return `${baseUrl()}/api/practice/unsubscribe?t=${encodeURIComponent(token)}`;
}

/** No recipient address anywhere in the content; the only per-user data is the signed unsubscribe link. */
export function buildReminderEmail(unsubscribeToken: string): ReminderEmailContent {
  const unsubscribeUrl = buildUnsubscribeUrl(unsubscribeToken);
  const appUrl = baseUrl();
  const subject = "Your daily practice question is waiting - Denotes";
  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <h1 style="font-size: 22px;">Keep your streak going</h1>
  <p>You have not answered today's practice question yet. It takes about two minutes.</p>
  <p><a href="${escapeHtml(appUrl)}/" style="background: #4f46e5; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">Answer today's question</a></p>
  <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
  <p style="font-size: 12px; color: #666;">You get this because daily practice reminders are on. <a href="${escapeHtml(unsubscribeUrl)}">Unsubscribe</a> or turn them off in your Profile.</p>
</body>
</html>`;
  const text = `Keep your streak going\n\nYou have not answered today's practice question yet. It takes about two minutes.\n\nAnswer it here: ${appUrl}/\n\nUnsubscribe: ${unsubscribeUrl}\n`;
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
