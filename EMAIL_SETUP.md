# Email Setup

This guide explains how to configure email sending: confirmation links, password reset, invites and notifications.

The confirmation link in the sign-up email opens `/verify-email`, where the person chooses a password. It lasts 24 hours, and only the newest link works. The reset link opens `/reset-password`, lasts 1 hour and works once. Links use `NEXTAUTH_URL` as their base address.

## Gmail Setup

Gmail SMTP is the fallback sender when `RESEND_API_KEY` is not set (see QUICK_START.md, "Email (Resend)"). `EMAIL_FROM` is required for the Gmail path and has no default address.

### Step 1: Enable 2-Step Verification

1. Go to your Google Account settings: https://myaccount.google.com/
2. Navigate to **Security** → **2-Step Verification**
3. Enable 2-Step Verification if not already enabled

### Step 2: Generate App Password

1. Go to: https://myaccount.google.com/apppasswords
2. Select **App** → **Mail**
3. Select **Device** → **Other (Custom name)**
4. Enter a name like "Denotes App"
5. Click **Generate**
6. Copy the 16-character password (it will look like: `abcd efgh ijkl mnop`)

### Step 3: Configure Environment Variables

Add the following environment variables to your `.env.local` file:

```env
# Email Configuration
EMAIL_FROM=your-gmail-address@gmail.com   # required, no default
EMAIL_PASSWORD=your-16-character-app-password-here
# OR use EMAIL_APP_PASSWORD instead
EMAIL_APP_PASSWORD=your-16-character-app-password-here

# Base URL for reset links (required for password reset emails)
NEXTAUTH_URL=http://localhost:3000
```

**Important Notes:**
- Remove spaces from the app password when adding it to `.env.local`
- The app password should be 16 characters without spaces
- Never commit your `.env.local` file to version control

### Step 4: Test Email Sending

1. Start your development server:
   ```bash
   npm run dev
   ```

2. Navigate to the login page and click "Forgot password?"
3. Enter a registered email address
4. Check the email inbox (and spam folder) for the password reset link

## Troubleshooting

### Email Not Sending

1. **Check App Password**: Ensure you're using the App Password, not your regular Gmail password
2. **Check Environment Variables**: Verify `EMAIL_FROM` and `EMAIL_PASSWORD` are set correctly
3. **Check Console Logs**: Look for error messages in the server console
4. **Check Gmail Settings**: Ensure "Less secure app access" is not required (App Passwords should work)

### Common Errors

- **"Invalid login"**: Your app password is incorrect or expired
- **"Connection timeout"**: Check your internet connection and firewall settings
- **"Email not received"**: Check spam folder, verify email address is correct

## Production Setup

For production, consider using a dedicated email service:

- **SendGrid**: https://sendgrid.com/
- **Resend**: https://resend.com/
- **AWS SES**: https://aws.amazon.com/ses/
- **Mailgun**: https://www.mailgun.com/

To use a different email service, update the `lib/email.ts` file with the appropriate SMTP configuration.

## Security Best Practices

1. **Never commit credentials**: Always use environment variables
2. **Use App Passwords**: Never use your main Gmail password
3. **Rotate passwords**: Regularly update your app passwords
4. **Monitor usage**: Check your Google Account for unusual activity
5. **Rate limiting**: password reset requests are limited to 10 per hour per IP and 3 per hour per address

## Invite emails

Friend invites use `sendInviteEmail` in `lib/email.ts`. If no email password variable is set, email invites are not sent and the inviter is told to share their invite link instead (the link keeps working). See INVITES_SETUP.md.

## Feature announcements

Published announcements can be emailed (`sendAnnouncementEmail` in `lib/email.ts`). Publishing only queues the email; a Vercel cron (`vercel.json`: `GET /api/cron/announcement-emails` at `0 14 * * *` UTC) sends it in batches of 10, and the admin table has a "Send now" button for a small immediate batch.

- `CRON_SECRET` (required): same secret as the practice reminders. Without it the route returns 401.
- `ANNOUNCEMENT_EMAIL_CAP` (optional, default 200, clamped to 1..1000): maximum emails per cron run.
- Needs `RESEND_API_KEY` (or Gmail SMTP vars) and `AUTH_SECRET` or `NEXTAUTH_SECRET` (signs the unsubscribe link). Until email is configured, publishing still works and the admin table shows "Email skipped: not configured".
- Who is emailed: a verified email and not opted out (`featureEmails` is not `false`). Each announcement is emailed to each user at most once.
- Every email has a signed unsubscribe link (`/api/announcements/unsubscribe`) plus `List-Unsubscribe` and `List-Unsubscribe-Post` headers. Users can also untick "Email me about new features" in the What's new panel.

## Daily practice reminders

`sendPracticeReminderEmail` in `lib/email.ts` is sent by a Vercel cron job (`vercel.json`: `GET /api/cron/practice-reminders` at `30 13 * * *` UTC, which is 19:00 IST).

- `CRON_SECRET` (required): set it in Vercel to a long random string. Vercel sends it as `Authorization: Bearer <CRON_SECRET>`. Without it the route returns 401.
- `DAILY_PRACTICE_REMINDER_CAP` (optional, default 200, clamped to 1..1000): maximum emails per run, sent in batches of 10.
- Needs `RESEND_API_KEY` (or Gmail SMTP vars) and `AUTH_SECRET` or `NEXTAUTH_SECRET` (signs the unsubscribe link). Until email is configured the route sends nothing and reports `skipped: "email-not-configured"`; with the flags off it reports `skipped: "flag-off"`.
- Who is emailed: a verified email, not opted out, no answer yet today (IST), last practised 1 to 14 days ago, and fewer than 3 reminders in the last 7 days. At most one per user per IST day.
- Every email has a signed unsubscribe link plus `List-Unsubscribe` and `List-Unsubscribe-Post` headers. Opening the link (or a one-click POST) opts the user out without signing in; users can turn reminders back on in Profile.
- The response and logs contain counts only, never addresses or tokens.

