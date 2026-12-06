"use client";

import { useRef, useState } from "react";
import {
  getAnnouncementsAdminData,
  publishAnnouncement,
  saveAnnouncement,
  sendAnnouncementEmailsNow,
  unpublishAnnouncement,
} from "@/app/admin-announcements-actions";
import { LABEL_TEXT, emailStatusLabel, readPercent } from "@/lib/announcements/format";
import { LINK_TEXT_MAX, SUMMARY_MAX, TITLE_MAX } from "@/lib/announcements/validate";
import {
  ANNOUNCEMENT_LABELS,
  type AdminAnnouncementRow,
  type AnnouncementFieldErrors,
  type AnnouncementLabel,
} from "@/types/announcements";
import ConfirmDialog from "./ConfirmDialog";
import { BTN_OUTLINE, BTN_PRIMARY, FOCUS, INPUT } from "./ui";

interface Props {
  rows: AdminAnnouncementRow[];
  recipientCount: number;
  totalUsers: number;
  emailAvailable: boolean;
}

const STATUS_TEXT: Record<AdminAnnouncementRow["status"], string> = {
  draft: "Draft",
  published: "Published",
  unpublished: "Unpublished",
};

function shortDate(iso?: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "-"
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-red-300">
      {message}
    </p>
  );
}

export default function AnnouncementsClient(props: Props) {
  const [rows, setRows] = useState(props.rows);
  const [recipientCount, setRecipientCount] = useState(props.recipientCount);
  const [totalUsers, setTotalUsers] = useState(props.totalUsers);
  const [emailAvailable, setEmailAvailable] = useState(props.emailAvailable);

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [link, setLink] = useState("");
  const [linkText, setLinkText] = useState("");
  const [label, setLabel] = useState<AnnouncementLabel>("new");
  const [email, setEmail] = useState(false);
  const [errors, setErrors] = useState<AnnouncementFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [tableError, setTableError] = useState<string | null>(null);

  const [unpublishId, setUnpublishId] = useState<string | null>(null);
  const [unpublishing, setUnpublishing] = useState(false);
  const unpublishOpenerRef = useRef<HTMLButtonElement | null>(null);

  const reload = async () => {
    const res = await getAnnouncementsAdminData();
    if (res.success) {
      setRows(res.rows);
      setRecipientCount(res.recipientCount);
      setTotalUsers(res.totalUsers);
      setEmailAvailable(res.emailAvailable);
    }
  };

  const submit = async (mode: "draft" | "publish") => {
    setBusy(true);
    setErrors({});
    setFormError(null);
    setNotice("");
    try {
      const res = await saveAnnouncement(
        { title, summary, link: link || undefined, linkText: linkText || undefined, label, email: email && emailAvailable },
        mode
      );
      if (res.success) {
        setNotice(mode === "publish" ? "Announcement published." : "Draft saved.");
        setTitle("");
        setSummary("");
        setLink("");
        setLinkText("");
        setLabel("new");
        setEmail(false);
        await reload();
      } else {
        setErrors(res.fieldErrors ?? {});
        if (!res.fieldErrors) setFormError(res.error ?? "Could not save the announcement.");
      }
    } catch {
      setFormError("Could not save the announcement.");
    } finally {
      setBusy(false);
    }
  };

  const publishRow = async (row: AdminAnnouncementRow) => {
    setTableError(null);
    setNotice("");
    setBusy(true);
    try {
      const res = await publishAnnouncement(row.id, row.email.requested && emailAvailable);
      if (res.success) {
        setNotice("Announcement published.");
        await reload();
      } else setTableError(res.error ?? "Could not publish.");
    } catch {
      setTableError("Could not publish.");
    } finally {
      setBusy(false);
    }
  };

  const sendNow = async (row: AdminAnnouncementRow) => {
    setTableError(null);
    setNotice("");
    setBusy(true);
    try {
      const res = await sendAnnouncementEmailsNow(row.id);
      if (res.skipped && !res.ok) setTableError("Email could not be sent right now.");
      else setNotice(`Sent ${res.sent}${res.failed ? `, ${res.failed} failed` : ""}.`);
      await reload();
    } catch {
      setTableError("Could not send emails.");
    } finally {
      setBusy(false);
    }
  };

  const confirmUnpublish = async () => {
    if (!unpublishId) return;
    setUnpublishing(true);
    setTableError(null);
    try {
      const res = await unpublishAnnouncement(unpublishId);
      if (res.success) {
        setNotice("Announcement unpublished.");
        await reload();
      } else setTableError(res.error ?? "Could not unpublish.");
    } catch {
      setTableError("Could not unpublish.");
    } finally {
      setUnpublishing(false);
      setUnpublishId(null);
    }
  };

  return (
    <div className="flex max-w-5xl flex-col gap-5">
      <div>
        <h1 tabIndex={-1} className="text-2xl font-extrabold outline-none">
          Announcements
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
          Write what is new. Published announcements show in every user&apos;s What&apos;s new panel. A published
          announcement cannot be edited: unpublish it, then publish a new one.
        </p>
      </div>

      <section aria-labelledby="ann-new" className="flex flex-col gap-3 rounded-xl border border-slate-800 p-4">
        <h2 id="ann-new" className="text-lg font-bold">
          New announcement
        </h2>

        <div className="flex flex-col gap-1">
          <label htmlFor="ann-title" className="text-sm text-slate-300">
            Title
          </label>
          <input
            id="ann-title"
            value={title}
            maxLength={TITLE_MAX + 20}
            onChange={(e) => setTitle(e.target.value)}
            aria-invalid={errors.title ? true : undefined}
            aria-describedby={errors.title ? "ann-title-err" : undefined}
            className={INPUT}
          />
          <FieldError id="ann-title-err" message={errors.title} />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="ann-summary" className="text-sm text-slate-300">
            Summary
          </label>
          <textarea
            id="ann-summary"
            rows={3}
            value={summary}
            maxLength={SUMMARY_MAX + 40}
            onChange={(e) => setSummary(e.target.value)}
            aria-invalid={errors.summary ? true : undefined}
            aria-describedby={errors.summary ? "ann-summary-err" : undefined}
            className={`min-h-11 w-full resize-y rounded-lg border border-slate-600 bg-slate-900 p-3 text-sm text-slate-50 ${FOCUS}`}
          />
          <FieldError id="ann-summary-err" message={errors.summary} />
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="ann-label" className="text-sm text-slate-300">
              Label
            </label>
            <select
              id="ann-label"
              value={label}
              onChange={(e) => setLabel(e.target.value as AnnouncementLabel)}
              className={INPUT}
            >
              {ANNOUNCEMENT_LABELS.map((l) => (
                <option key={l} value={l}>
                  {LABEL_TEXT[l]}
                </option>
              ))}
            </select>
            <FieldError id="ann-label-err" message={errors.label} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="ann-link" className="text-sm text-slate-300">
              Link (optional)
            </label>
            <input
              id="ann-link"
              value={link}
              placeholder="/job-match"
              onChange={(e) => setLink(e.target.value)}
              aria-invalid={errors.link ? true : undefined}
              aria-describedby={errors.link ? "ann-link-err" : undefined}
              className={INPUT}
            />
            <FieldError id="ann-link-err" message={errors.link} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="ann-link-text" className="text-sm text-slate-300">
              Link text (optional)
            </label>
            <input
              id="ann-link-text"
              value={linkText}
              maxLength={LINK_TEXT_MAX + 10}
              placeholder="Try it"
              onChange={(e) => setLinkText(e.target.value)}
              aria-invalid={errors.linkText ? true : undefined}
              aria-describedby={errors.linkText ? "ann-link-text-err" : undefined}
              className={INPUT}
            />
            <FieldError id="ann-link-text-err" message={errors.linkText} />
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="ann-email" className="flex min-h-11 items-center gap-2 text-sm">
            <input
              id="ann-email"
              type="checkbox"
              checked={email && emailAvailable}
              disabled={!emailAvailable}
              onChange={(e) => setEmail(e.target.checked)}
              aria-describedby="ann-email-help"
              className="h-4 w-4"
            />
            Also email users who allow feature emails ({recipientCount})
          </label>
          <p id="ann-email-help" className="text-sm text-slate-300">
            {emailAvailable
              ? "Verified users who have not turned feature emails off. Emails go out in batches, at most once per user."
              : "Email is off or not configured (needs the announcement email flag, RESEND_API_KEY and CRON_SECRET), so this will be in-app only."}
          </p>
        </div>

        {formError ? (
          <p role="alert" className="rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
            {formError}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={busy} onClick={() => void submit("publish")} className={BTN_PRIMARY}>
            Publish
          </button>
          <button type="button" disabled={busy} onClick={() => void submit("draft")} className={BTN_OUTLINE}>
            Save draft
          </button>
        </div>
        <div role="status" aria-live="polite" className="text-sm text-emerald-300">
          {notice}
        </div>
      </section>

      <section aria-labelledby="ann-list" className="flex flex-col gap-3">
        <h2 id="ann-list" className="text-lg font-bold">
          All announcements
        </h2>
        {tableError ? (
          <p role="alert" className="rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
            {tableError}
          </p>
        ) : null}
        {rows.length === 0 ? (
          <p className="text-sm text-slate-300">No announcements yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-300">
                  <th scope="col" className="px-3 py-2 font-semibold">Title</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Date</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Status</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Email</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Read</th>
                  <th scope="col" className="px-3 py-2 font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-slate-800 align-top last:border-b-0">
                    <td className="px-3 py-2">
                      <span className="font-medium">{row.title}</span>
                      <span className="ml-2 border border-slate-600 px-1.5 py-0.5 text-xs text-slate-300">
                        {LABEL_TEXT[row.label]}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-300">{shortDate(row.publishedAt ?? row.createdAt)}</td>
                    <td className="px-3 py-2">
                      <span className="border border-slate-600 px-2 py-0.5 text-xs font-semibold">
                        {STATUS_TEXT[row.status]}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {row.status === "draft"
                        ? "-"
                        : emailStatusLabel(row.email.status, row.email.sentCount, row.email.targetCount)}
                    </td>
                    <td className="px-3 py-2 text-slate-300">
                      {row.status === "draft" ? "-" : `${readPercent(row.readCount, totalUsers)}%`}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-2">
                        {row.status !== "published" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void publishRow(row)}
                            aria-label={`Publish ${row.title}`}
                            className={BTN_PRIMARY}
                          >
                            Publish
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Unpublish ${row.title}`}
                            onClick={(e) => {
                              unpublishOpenerRef.current = e.currentTarget;
                              setUnpublishId(row.id);
                            }}
                            className={BTN_OUTLINE}
                          >
                            Unpublish
                          </button>
                        )}
                        {row.status === "published" &&
                        (row.email.status === "queued" || row.email.status === "partial") ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void sendNow(row)}
                            aria-label={`Send email now for ${row.title}`}
                            className={BTN_OUTLINE}
                          >
                            Send now
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={unpublishId !== null}
        title="Unpublish this announcement?"
        description="It disappears from every user's panel and unread count. Any email that has not finished sending is cancelled."
        confirmLabel="Unpublish"
        tone="danger"
        pending={unpublishing}
        onConfirm={() => void confirmUnpublish()}
        onCancel={() => setUnpublishId(null)}
        returnFocusRef={unpublishOpenerRef}
      />
    </div>
  );
}
