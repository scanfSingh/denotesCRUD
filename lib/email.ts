import nodemailer from "nodemailer";
import { logger, logError } from "@/lib/logger";
import { parseSingleEmail } from "@/lib/security/emailAddress";
import { escapeHtml } from "@/lib/security/escapeHtml";
import { buildReminderEmail } from "@/lib/dailyPractice/reminderEmail";
import { mayNotify } from "@/lib/account/marker";
import type { AnnouncementEmailContent } from "@/lib/announcements/email";

const DISPLAY_NAME = "Denotes App";

/**
 * Sender address per provider. Resend needs an address on the verified domain (EMAIL_FROM_RESEND, falling
 * back to EMAIL_FROM); Gmail needs the Gmail account address (EMAIL_FROM). There is no default address.
 */
function resolveSender(provider: "resend" | "gmail"): string {
  const from = provider === "resend" ? process.env.EMAIL_FROM_RESEND || process.env.EMAIL_FROM : process.env.EMAIL_FROM;
  if (!from) {
    throw new Error(
      provider === "resend"
        ? "EMAIL_FROM_RESEND or EMAIL_FROM environment variable is not set"
        : "EMAIL_FROM environment variable is not set"
    );
  }
  return from;
}

// Create reusable transporter object using Gmail SMTP
function createTransporter() {
  const email = resolveSender("gmail");
  const password = process.env.EMAIL_PASSWORD || process.env.EMAIL_APP_PASSWORD;

  if (!password) {
    throw new Error(
      "EMAIL_PASSWORD or EMAIL_APP_PASSWORD environment variable is not set"
    );
  }

  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: email,
      pass: password, // Use Gmail App Password here
    },
  });
}

/**
 * Escapes a URL for a double-quoted href. Unlike escapeHtml it leaves "&" alone, so query strings stay
 * byte-identical (a bare "&" is valid in HTML attributes); quotes and angle brackets can never break out.
 */
function escapeAttrUrl(url: string): string {
  return url.replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const TEXT_ENTITIES: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&amp;": "&",
};

/** Plain-text fallback: drop non-content blocks and tags, then decode the entities escapeHtml emits (single pass). */
function htmlToText(html: string): string {
  return html
    .replace(/<(style|head|script)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:lt|gt|quot|#39|amp);/g, (m) => TEXT_ENTITIES[m])
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
}

export interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  /** Extra message headers (e.g. List-Unsubscribe). */
  headers?: Record<string, string>;
}

async function sendViaResend(apiKey: string, options: EmailOptions): Promise<boolean> {
  const from = resolveSender("resend");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: `${DISPLAY_NAME} <${from}>`,
      to: [options.to],
      subject: options.subject,
      html: options.html,
      text: options.text || htmlToText(options.html),
      ...(options.headers ? { headers: options.headers } : {}),
    }),
  });

  if (response.status < 200 || response.status > 299) {
    // Status only: the response body may echo the recipient.
    logger.warn("provider/resend", "Email send failed", { provider: "resend", operation: "send", status: response.status });
    return false;
  }

  let id: string | undefined;
  try {
    const body = (await response.json()) as { id?: unknown };
    if (typeof body?.id === "string") id = body.id;
  } catch {
    // id is optional
  }
  logger.info("provider/resend", "Email sent successfully", { provider: "resend", operation: "send", status: response.status, id });
  return true;
}

export async function sendEmail(options: EmailOptions): Promise<boolean> {
  const to = parseSingleEmail(options.to);
  if (to === null) {
    logger.warn("lib/email", "Email not sent: recipient is not a single valid address", { operation: "send" });
    return false;
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    try {
      return await sendViaResend(resendKey, { ...options, to });
    } catch (error) {
      logError("provider/resend", error, { provider: "resend", operation: "send" });
      return false;
    }
  }

  try {
    const transporter = createTransporter();
    const emailFrom = resolveSender("gmail");

    const mailOptions = {
      from: `"${DISPLAY_NAME}" <${emailFrom}>`,
      to,
      subject: options.subject,
      text: options.text || htmlToText(options.html), // Plain text fallback
      html: options.html,
      ...(options.headers ? { headers: options.headers } : {}),
    };

    const info = await transporter.sendMail(mailOptions);
    logger.info("provider/smtp", "Email sent successfully", { operation: "sendMail", messageId: info.messageId });
    return true;
  } catch (error) {
    logError("provider/smtp", error, { provider: "smtp", operation: "sendMail" });
    return false;
  }
}

export async function sendPasswordResetEmail(
  email: string,
  resetUrl: string,
  resetToken: string
): Promise<boolean> {
  const subject = "Password Reset Request - Denotes App";
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Password Reset</title>
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: white; margin: 0;">Password Reset Request</h1>
      </div>
      <div style="background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; border: 1px solid #e0e0e0;">
        <p style="font-size: 16px; margin-bottom: 20px;">Hello,</p>
        <p style="font-size: 16px; margin-bottom: 20px;">
          We received a request to reset your password for your Denotes account. 
          Click the button below to reset your password:
        </p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${escapeAttrUrl(resetUrl)}" 
             style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); 
                    color: white; 
                    padding: 15px 30px; 
                    text-decoration: none; 
                    border-radius: 5px; 
                    font-weight: bold; 
                    display: inline-block;
                    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
            Reset Password
          </a>
        </div>
        <p style="font-size: 14px; color: #666; margin-top: 30px;">
          Or copy and paste this link into your browser:
        </p>
        <p style="font-size: 12px; color: #999; word-break: break-all; background: #fff; padding: 10px; border-radius: 5px; border: 1px solid #e0e0e0;">
          ${escapeHtml(resetUrl)}
        </p>
        <p style="font-size: 14px; color: #666; margin-top: 30px;">
          <strong>This link will expire in 1 hour.</strong>
        </p>
        <p style="font-size: 14px; color: #666; margin-top: 20px;">
          If you didn't request a password reset, please ignore this email or contact support if you have concerns.
        </p>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
        <p style="font-size: 12px; color: #999; text-align: center; margin: 0;">
          This is an automated message, please do not reply to this email.
        </p>
      </div>
    </body>
    </html>
  `;

  return await sendEmail({
    to: email,
    subject,
    html,
  });
}

// Send notification when topics are shared
export async function sendTopicSharedEmail(
  recipientEmail: string,
  recipientName: string,
  sharerName: string,
  topicTitles: string[]
): Promise<boolean> {
  if (!(await mayNotify(recipientEmail))) return false;
  const subject = `${sharerName} shared topics with you - Denotes`;
  const topicList = topicTitles.map((t) => `<li style="padding: 8px 0; border-bottom: 1px solid #eee;">${escapeHtml(t)}</li>`).join("");
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: white; margin: 0;">📚 Topics Shared With You</h1>
      </div>
      <div style="background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; border: 1px solid #e0e0e0;">
        <p style="font-size: 16px; margin-bottom: 20px;">Hi ${escapeHtml(recipientName)},</p>
        <p style="font-size: 16px; margin-bottom: 20px;">
          <strong>${escapeHtml(sharerName)}</strong> has shared ${topicTitles.length} topic${topicTitles.length > 1 ? "s" : ""} with you:
        </p>
        <ul style="background: white; border-radius: 8px; padding: 15px 25px; list-style: none; margin: 20px 0;">
          ${topicList}
        </ul>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${escapeAttrUrl(process.env.NEXTAUTH_URL || "http://localhost:3000")}/topics?mode=view&shared=1" 
             style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); 
                    color: white; 
                    padding: 15px 30px; 
                    text-decoration: none; 
                    border-radius: 5px; 
                    font-weight: bold; 
                    display: inline-block;">
            View Shared Topics
          </a>
        </div>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
        <p style="font-size: 12px; color: #999; text-align: center;">
          This is an automated notification from Denotes.
        </p>
      </div>
    </body>
    </html>
  `;

  return await sendEmail({ to: recipientEmail, subject, html });
}

// Send notification when friend request is received
export async function sendFriendRequestEmail(
  recipientEmail: string,
  recipientName: string,
  senderName: string
): Promise<boolean> {
  if (!(await mayNotify(recipientEmail))) return false;
  const subject = `${senderName} sent you a friend request - Denotes`;
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: white; margin: 0;">👋 New Friend Request</h1>
      </div>
      <div style="background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; border: 1px solid #e0e0e0;">
        <p style="font-size: 16px; margin-bottom: 20px;">Hi ${escapeHtml(recipientName)},</p>
        <p style="font-size: 16px; margin-bottom: 20px;">
          <strong>${escapeHtml(senderName)}</strong> wants to connect with you on Denotes!
        </p>
        <p style="font-size: 14px; color: #666; margin-bottom: 20px;">
          Once you accept, you'll be able to share topics and assign tasks to each other.
        </p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${escapeAttrUrl(process.env.NEXTAUTH_URL || "http://localhost:3000")}/friends" 
             style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); 
                    color: white; 
                    padding: 15px 30px; 
                    text-decoration: none; 
                    border-radius: 5px; 
                    font-weight: bold; 
                    display: inline-block;">
            View Friend Request
          </a>
        </div>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
        <p style="font-size: 12px; color: #999; text-align: center;">
          This is an automated notification from Denotes.
        </p>
      </div>
    </body>
    </html>
  `;

  return await sendEmail({ to: recipientEmail, subject, html });
}

// Send notification when task is assigned
export async function sendTaskAssignedEmail(
  recipientEmail: string,
  recipientName: string,
  assignerName: string,
  taskTitle: string,
  taskDescription?: string
): Promise<boolean> {
  if (!(await mayNotify(recipientEmail))) return false;
  const subject = `${assignerName} assigned you a task - Denotes`;
  
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: white; margin: 0;">✅ New Task Assigned</h1>
      </div>
      <div style="background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; border: 1px solid #e0e0e0;">
        <p style="font-size: 16px; margin-bottom: 20px;">Hi ${escapeHtml(recipientName)},</p>
        <p style="font-size: 16px; margin-bottom: 20px;">
          <strong>${escapeHtml(assignerName)}</strong> has assigned you a new task:
        </p>
        <div style="background: white; border-radius: 8px; padding: 20px; margin: 20px 0; border-left: 4px solid #f59e0b;">
          <h3 style="margin: 0 0 10px 0; color: #333;">${escapeHtml(taskTitle)}</h3>
          ${taskDescription ? `<p style="margin: 0; color: #666; font-size: 14px;">${escapeHtml(taskDescription)}</p>` : ""}
        </div>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${escapeAttrUrl(process.env.NEXTAUTH_URL || "http://localhost:3000")}/crud" 
             style="background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); 
                    color: white; 
                    padding: 15px 30px; 
                    text-decoration: none; 
                    border-radius: 5px; 
                    font-weight: bold; 
                    display: inline-block;">
            View Tasks
          </a>
        </div>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
        <p style="font-size: 12px; color: #999; text-align: center;">
          This is an automated notification from Denotes.
        </p>
      </div>
    </body>
    </html>
  `;

  return await sendEmail({ to: recipientEmail, subject, html });
}

// Send email verification link
export async function sendVerificationEmail(
  email: string,
  name: string,
  verificationToken: string
): Promise<boolean> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
  const confirmUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(verificationToken)}`;

  const subject = "Confirm your email - Denotes";

  // The address is visible text because the plain-text version drops link targets.
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Confirm your email</title>
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: white; margin: 0;">Confirm your email</h1>
      </div>
      <div style="background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; border: 1px solid #e0e0e0;">
        <p style="font-size: 16px; margin-bottom: 20px;">Hi ${escapeHtml(name || "there")},</p>
        <p style="font-size: 16px; margin-bottom: 20px;">
          Welcome to <strong>Denotes</strong>! Confirm your email address and choose a password to finish your account.
        </p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${escapeAttrUrl(confirmUrl)}" 
             style="background: #764ba2; 
                    color: white; 
                    padding: 15px 30px; 
                    text-decoration: none; 
                    border-radius: 5px; 
                    font-weight: bold; 
                    display: inline-block;
                    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
            Confirm and choose a password
          </a>
        </div>
        <p style="font-size: 14px; color: #666; margin-top: 30px;">
          Or copy and paste this link into your browser:
        </p>
        <p style="font-size: 12px; color: #666; word-break: break-all; background: #fff; padding: 10px; border-radius: 5px; border: 1px solid #e0e0e0;">
          ${escapeHtml(confirmUrl)}
        </p>
        <p style="font-size: 14px; color: #666; margin-top: 30px;">
          <strong>This link will expire in 24 hours.</strong> If you asked for more than one, only the newest works.
        </p>
        <p style="font-size: 14px; color: #666; margin-top: 20px;">
          If you didn't sign up for Denotes, you can ignore this email.
        </p>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
        <p style="font-size: 12px; color: #666; text-align: center; margin: 0;">
          This is an automated message, please do not reply to this email.
        </p>
      </div>
    </body>
    </html>
  `;

  return await sendEmail({ to: email, subject, html });
}

// Send the reply to a sign-up for an address that already has a confirmed account
export async function sendAccountExistsEmail(email: string): Promise<boolean> {
  const baseUrl = process.env.NEXTAUTH_URL || "http://localhost:3000";
  const signInUrl = `${baseUrl}/login`;
  const resetUrl = `${baseUrl}/forgot-password`;

  const subject = "You already have an account - Denotes";

  // Both addresses are visible text because the plain-text version drops link targets.
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>You already have an account</title>
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: white; margin: 0;">You already have an account</h1>
      </div>
      <div style="background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; border: 1px solid #e0e0e0;">
        <p style="font-size: 16px; margin-bottom: 20px;">Hello,</p>
        <p style="font-size: 16px; margin-bottom: 20px;">
          Someone used this email address to sign up for Denotes. It already has an account, so nothing has changed.
        </p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${escapeAttrUrl(signInUrl)}" 
             style="background: #764ba2; 
                    color: white; 
                    padding: 15px 30px; 
                    text-decoration: none; 
                    border-radius: 5px; 
                    font-weight: bold; 
                    display: inline-block;
                    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
            Sign in
          </a>
        </div>
        <p style="font-size: 14px; color: #666; margin-top: 30px;">
          Or copy and paste this link into your browser:
        </p>
        <p style="font-size: 12px; color: #666; word-break: break-all; background: #fff; padding: 10px; border-radius: 5px; border: 1px solid #e0e0e0;">
          ${escapeHtml(signInUrl)}
        </p>
        <p style="font-size: 14px; color: #666; margin-top: 30px;">
          Forgot your password? Reset it here:
          <a href="${escapeAttrUrl(resetUrl)}" style="color: #764ba2; word-break: break-all;">${escapeHtml(resetUrl)}</a>
        </p>
        <p style="font-size: 14px; color: #666; margin-top: 20px;">
          When you sign in or reset your password, type your address exactly as you signed up, including any capital letters.
        </p>
        <p style="font-size: 14px; color: #666; margin-top: 20px;">
          If you normally sign in with Google, choose Sign in with Google on the sign-in page.
        </p>
        <p style="font-size: 14px; color: #666; margin-top: 20px;">
          If this wasn't you, you can ignore this email.
        </p>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
        <p style="font-size: 12px; color: #666; text-align: center; margin: 0;">
          This is an automated message, please do not reply to this email.
        </p>
      </div>
    </body>
    </html>
  `;

  return await sendEmail({ to: email, subject, html });
}

/** True when a provider is configured: Resend key, or SMTP credentials (same env vars `createTransporter` reads). */
export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY || process.env.EMAIL_PASSWORD || process.env.EMAIL_APP_PASSWORD);
}

/** Flattens control characters (including CR/LF) so user text cannot inject headers into the subject. */
function flattenForSubject(value: string): string {
  let out = "";
  for (const ch of value) {
    const c = ch.charCodeAt(0);
    out += c < 0x20 || (c >= 0x7f && c <= 0x9f) || c === 0x2028 || c === 0x2029 ? " " : ch;
  }
  return out.replace(/\s+/g, " ").trim();
}

// Invite a person who is not on Denotes yet. No custom message; the invited address is never in subject or body.
export async function sendInviteEmail(
  toEmail: string,
  inviterName: string,
  inviteUrl: string
): Promise<boolean> {
  const name = flattenForSubject(inviterName || "") || "A friend";
  const subject = `${name} invited you to Denotes`;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: white; margin: 0;">You're invited to Denotes</h1>
      </div>
      <div style="background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; border: 1px solid #e0e0e0;">
        <p style="font-size: 16px; margin-bottom: 20px;">
          <strong>${escapeHtml(name)}</strong> invited you to join Denotes and connect as friends.
        </p>
        <div style="text-align: center; margin: 30px 0;">
          <a href="${escapeAttrUrl(inviteUrl)}"
             style="background: linear-gradient(135deg, #10b981 0%, #059669 100%);
                    color: white;
                    padding: 15px 30px;
                    text-decoration: none;
                    border-radius: 5px;
                    font-weight: bold;
                    display: inline-block;">
            Accept invitation
          </a>
        </div>
        <p style="font-size: 14px; color: #666; margin-top: 30px;">
          Or copy and paste this link into your browser:
        </p>
        <p style="font-size: 12px; color: #999; word-break: break-all; background: #fff; padding: 10px; border-radius: 5px; border: 1px solid #e0e0e0;">
          ${escapeHtml(inviteUrl)}
        </p>
        <p style="font-size: 14px; color: #666; margin-top: 30px;">
          <strong>This invitation expires in 14 days.</strong> If you weren't expecting it, you can ignore this email.
        </p>
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
        <p style="font-size: 12px; color: #999; text-align: center; margin: 0;">
          This is an automated message, please do not reply to this email.
        </p>
      </div>
    </body>
    </html>
  `;

  return await sendEmail({ to: toEmail, subject, html });
}


// Daily practice reminder. Carries List-Unsubscribe headers; the address is never in the subject or body.
export async function sendPracticeReminderEmail(toEmail: string, unsubscribeToken: string): Promise<boolean> {
  if (!(await mayNotify(toEmail))) return false;
  const { subject, html, text, headers } = buildReminderEmail(unsubscribeToken);
  return await sendEmail({ to: toEmail, subject, html, text, headers });
}

// Feature announcement. Content (with List-Unsubscribe headers) is built by lib/announcements/email.ts.
export async function sendAnnouncementEmail(toEmail: string, content: AnnouncementEmailContent): Promise<boolean> {
  if (!(await mayNotify(toEmail))) return false;
  const { subject, html, text, headers } = content;
  return await sendEmail({ to: toEmail, subject, html, text, headers });
}

/** A short account message: heading and body are trusted markup. */
function accountMessage(heading: string, body: string): string {
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${heading}</title>
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #764ba2; padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: white; margin: 0;">${heading}</h1>
      </div>
      <div style="background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; border: 1px solid #e0e0e0; font-size: 16px;">
        ${body}
        <hr style="border: none; border-top: 1px solid #e0e0e0; margin: 30px 0;">
        <p style="font-size: 12px; color: #666; text-align: center; margin: 0;">
          This is an automated message, please do not reply to this email.
        </p>
      </div>
    </body>
    </html>
  `;
}

// One-time code that confirms the deletion of an account without a password
export async function sendAccountDeletionCodeEmail(email: string, code: string): Promise<boolean> {
  const html = accountMessage(
    "Delete your account",
    `<p>Enter this code in your profile to delete your Denotes account:</p>
        <p style="font-size: 28px; font-weight: bold; letter-spacing: 6px; text-align: center;">${escapeHtml(code)}</p>
        <p>It works for 15 minutes. Deletion cannot be undone.</p>
        <p>If you didn't ask for this, don't share the code. Nothing is deleted without it.</p>`
  );
  return await sendEmail({ to: email, subject: "Your code to delete your account - Denotes", html });
}

// Reply to a sign-up for an address whose account is still being deleted
export async function sendDeletionInProgressEmail(email: string): Promise<boolean> {
  const html = accountMessage(
    "This account is still being deleted",
    `<p>This account is still being deleted. You can't sign up with this address yet. Try again later.</p>
        <p>If this wasn't you, you can ignore this email.</p>`
  );
  return await sendEmail({ to: email, subject: "This account is still being deleted - Denotes", html });
}
