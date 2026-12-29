"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReportCardState } from "@/app/report-card-actions";
import { linkedInAddToProfileUrl, linkedInShareUrl } from "@/lib/reportCard/urls";
import { MAX_LOCATION } from "@/lib/reportCard/validate";
import type { NameFormat } from "@/lib/reportCard/types";

interface Props {
  onClose: () => void;
}

// Lazy, like JobReadyCard: keeps the server-action module graph out of the card's initial bundle and tests.
const actions = () => import("@/app/report-card-actions");

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';
const FIELD_IDS = { nameFormat: "rc-name-format", location: "rc-location", linkedinUrl: "rc-linkedin" } as const;
const inputCls =
  "min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";
const primaryBtn =
  "inline-flex items-center justify-center min-h-11 rounded-lg bg-indigo-500 px-4 text-sm font-medium text-white hover:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:opacity-60 disabled:cursor-not-allowed";
const secondaryBtn =
  "inline-flex items-center justify-center min-h-11 rounded-lg border border-indigo-400 px-4 text-sm font-medium text-indigo-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";

export default function ShareReportCardDialog({ onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<ReportCardState>({ shared: false });
  const [nameFormat, setNameFormat] = useState<NameFormat>("first-last-initial");
  const [openToWork, setOpenToWork] = useState(false);
  const [location, setLocation] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  /** The last submit asked for confirmation, so nothing was saved. */
  const [notSaved, setNotSaved] = useState(false);
  /** Id of the element to focus once the buttons are enabled again. */
  const focusAfter = useRef<string | null>(null);

  const linkOff = state.shared && state.linkOff === true;
  const isLive = state.shared && !linkOff;
  const changes = state.linkChangesFor?.includes(nameFormat) ?? false;

  useEffect(() => {
    let cancelled = false;
    actions()
      .then((m) => m.getMyReportCardState())
      .then((s) => {
        if (cancelled) return;
        setState(s);
        if (s.settings) {
          setNameFormat(s.settings.nameFormat);
          setOpenToWork(s.settings.openToWork);
          setLocation(s.settings.location);
          setLinkedinUrl(s.settings.linkedinUrl);
        }
      })
      .catch(() => {})
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [loading]);

  useEffect(() => setCopied(false), [state.url]);

  // Disabling the pressed button drops focus, so place it when the request is done.
  useEffect(() => {
    const id = focusAfter.current;
    if (busy || !id) return;
    focusAfter.current = null;
    const target = document.getElementById(id) ?? document.getElementById("rc-submit");
    if (message && dialogRef.current) {
      // The message is under the title, so show the top of the dialog.
      target?.focus({ preventScroll: true });
      dialogRef.current.scrollTop = 0;
      return;
    }
    target?.focus();
    if (id === "rc-name-format") target?.scrollIntoView?.({ block: "center" });
  }, [busy, message]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== "Tab" || !dialogRef.current) return;
    const items = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const submit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setError(null);
      setFieldError(null);
      setMessage(null);
      setNotSaved(false);
      if (location.trim().length > MAX_LOCATION) {
        setFieldError({ field: "location", message: `Keep this under ${MAX_LOCATION} characters.` });
        document.getElementById("rc-location")?.focus();
        return;
      }
      setBusy(true);
      try {
        const result = await (await actions()).shareReportCard({
          nameFormat,
          openToWork,
          location,
          linkedinUrl,
          // True only when the warning was on screen for this format.
          acceptLinkChange: changes,
        });
        if (!result.success) {
          if (result.linkChange) {
            setState((s) => ({ ...s, linkChangesFor: [...(s.linkChangesFor ?? []), nameFormat] }));
            setNotSaved(true);
            focusAfter.current = "rc-name-format";
          } else if (result.field) {
            setFieldError({ field: result.field, message: result.error });
            focusAfter.current = FIELD_IDS[result.field];
          } else {
            setError(result.error);
            focusAfter.current = "rc-submit";
          }
          return;
        }
        setState({
          shared: true,
          slug: result.slug,
          url: result.url,
          imageUrl: result.imageUrl,
          role: result.role,
          verifiedAt: result.verifiedAt,
          linkChangesFor: result.linkChangesFor,
        });
        if (result.linkChanged) {
          setMessage(
            "Your report card has a new link. Share this one from now on. If you added the certificate to LinkedIn, add it again and remove the old entry."
          );
        } else setMessage(isLive ? "Changes saved." : "Your report card is public.");
        focusAfter.current = "rc-copy";
      } catch {
        setError("Something went wrong. Please try again.");
        focusAfter.current = "rc-submit";
      } finally {
        setBusy(false);
      }
    },
    [nameFormat, openToWork, location, linkedinUrl, changes, isLive]
  );

  const stop = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    focusAfter.current = "rc-stop";
    try {
      const result = await (await actions()).stopSharingReportCard();
      if (result.success) {
        setState((s) => ({ shared: false, linkChangesFor: s.linkChangesFor }));
        setMessage(linkOff ? "Sharing stopped." : "Sharing stopped. Your link no longer works.");
        focusAfter.current = "rc-name-format";
      } else setError(result.error ?? "Something went wrong. Please try again.");
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!state.url) return;
    try {
      await navigator.clipboard.writeText(state.url);
      setCopied(true);
    } catch {
      setError("Couldn't copy the link. Select it and copy manually.");
    }
  };

  const privacyNote = (
    <>
      <p className="text-xs text-slate-300">
        Anyone with the link can see this card. Your email and interview answers are never shown. You can stop sharing any time.
      </p>
      <p className="text-xs text-slate-300">
        Copies already taken by other sites or people, such as previews, screenshots and downloads, cannot be recalled.
        Previews on other sites may take time to update, or may not update at all.
      </p>
    </>
  );

  const stopButton = (
    <button id="rc-stop" type="button" onClick={() => void stop()} disabled={busy} className={secondaryBtn}>
      Stop sharing
    </button>
  );

  const nameSample = { full: "Full name", "first-last-initial": "First name and last initial", first: "First name only" }[nameFormat];

  const linkWarning = (
    <div className="mt-1 rounded-lg border border-amber-400 bg-slate-950 p-3 text-sm text-amber-200">
      {notSaved && (
        <p className="mb-2">
          <strong className="font-semibold">Not saved yet.</strong> Check the note below, then save again.
        </p>
      )}
      <p>
        {isLive ? (
          <>
            <strong className="font-semibold">Saving will change your link.</strong> Your current link will stop working and
            will not forward to the new one. You will need to share the new link again.
          </>
        ) : (
          <>
            <strong className="font-semibold">Saving will create a new link.</strong> Your earlier link will not work again
            and will not forward to the new one.
          </>
        )}{" "}
        If you added this card to your LinkedIn profile as a certificate, add it again with the new link and remove the old
        entry.
      </p>
    </div>
  );

  const errFor = (field: string) => (fieldError?.field === field ? fieldError.message : null);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-report-card-title"
        onKeyDown={onKeyDown}
        className="share-report-card-dialog max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 text-slate-100"
      >
        <h2 id="share-report-card-title" className="text-base font-semibold text-slate-50">
          Share my report card
        </h2>
        <div role="status">{message && <p className="mt-2 text-sm text-emerald-200">{message}</p>}</div>

        {loading ? (
          <p className="mt-3 text-sm text-slate-300">Loading</p>
        ) : state.shared && state.url && state.slug ? (
          <div className="mt-3 flex flex-col gap-3">
            <p className="text-sm text-slate-200">Your report card is public at:</p>
            <p className="break-all rounded-lg bg-slate-800 px-3 py-2 text-sm text-sky-200">{state.url}</p>
            <div className="flex flex-wrap gap-2">
              <a href={linkedInShareUrl(state.url)} target="_blank" rel="noopener noreferrer" className={primaryBtn}>
                Share on LinkedIn
              </a>
              <button id="rc-copy" type="button" onClick={() => void copy()} className={secondaryBtn}>
                {copied ? "Link copied" : "Copy link"}
              </button>
              {state.imageUrl && (
                <a href={state.imageUrl} download={`denotes-report-card-${state.slug}.png`} className={secondaryBtn}>
                  Download image
                </a>
              )}
              <a
                href={linkedInAddToProfileUrl({ role: state.role ?? "Interview", slug: state.slug, verifiedAt: state.verifiedAt ?? new Date() })}
                target="_blank"
                rel="noopener noreferrer"
                className={secondaryBtn}
              >
                Add to LinkedIn profile
              </a>
            </div>
            <p className="text-xs text-slate-300">Want to change what is shown? Update the form below and save.</p>
            {formFields()}
            {privacyNote}
            <div className="flex flex-wrap gap-2">
              <button id="rc-submit" type="submit" form="share-report-card-form" disabled={busy} className={primaryBtn}>
                {changes ? "Save and change link" : "Save changes"}
              </button>
              {stopButton}
            </div>
          </div>
        ) : linkOff ? (
          <div className="mt-3 flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-slate-50">Your link is off</h3>
            <p id="rc-link-off" className="text-sm text-slate-200">
              Your report card is not public right now. A link can show only as much of your name as the format you choose.{" "}
              {changes ? "Save to create a new link." : "Save to turn your link back on."}
            </p>
            {formFields()}
            {privacyNote}
            <div className="flex flex-wrap gap-2">
              <button id="rc-submit" type="submit" form="share-report-card-form" disabled={busy} className={primaryBtn}>
                {changes ? "Create a new link" : "Turn my link back on"}
              </button>
              {stopButton}
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            <p className="text-sm text-slate-200">
              Publish a public link to your verified scores.
            </p>
            {formFields()}
            {privacyNote}
            <div className="flex flex-wrap gap-2">
              <button id="rc-submit" type="submit" form="share-report-card-form" disabled={busy} className={primaryBtn}>
                {changes ? "Create a new link" : "Create my report card"}
              </button>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-sm text-red-300">
            {error}
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <button type="button" onClick={onClose} className={secondaryBtn}>
            Close
          </button>
        </div>
      </div>
    </div>
  );

  function formFields() {
    return (
      <form id="share-report-card-form" onSubmit={submit} className="flex flex-col gap-3" noValidate>
        <div className="flex flex-col gap-1">
          <label htmlFor="rc-name-format" className="text-sm font-medium text-slate-100">
            How your name is shown
          </label>
          <select
            id="rc-name-format"
            value={nameFormat}
            disabled={busy}
            onChange={(e) => {
              setNameFormat(e.target.value as NameFormat);
              setNotSaved(false);
            }}
            aria-describedby={[linkOff && "rc-link-off", changes && "rc-link-change"].filter(Boolean).join(" ") || undefined}
            className={inputCls}
          >
            <option value="full">Full name</option>
            <option value="first-last-initial">First name and last initial</option>
            <option value="first">First name only</option>
          </select>
          {/* Always mounted, so that the warning is announced when it appears. */}
          <div id="rc-link-change" role="status">
            {changes && linkWarning}
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm text-slate-100">
          <input type="checkbox" checked={openToWork} onChange={(e) => setOpenToWork(e.target.checked)} className="h-5 w-5" />
          Show Open to work to recruiters
        </label>
        {openToWork && (
          <div className="flex flex-col gap-1">
            <label htmlFor="rc-location" className="text-sm font-medium text-slate-100">
              Location &amp; availability
            </label>
            <input
              id="rc-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              aria-invalid={errFor("location") ? true : undefined}
              aria-describedby="rc-location-count"
              className={inputCls}
            />
            <span id="rc-location-count" className="text-xs text-slate-300">
              {location.length}/{MAX_LOCATION}
            </span>
            {errFor("location") && (
              <p role="alert" className="text-sm text-red-300">
                {errFor("location")}
              </p>
            )}
          </div>
        )}
        <div className="flex flex-col gap-1">
          <label htmlFor="rc-linkedin" className="text-sm font-medium text-slate-100">
            LinkedIn profile (for Contact)
          </label>
          <input
            id="rc-linkedin"
            type="url"
            value={linkedinUrl}
            onChange={(e) => setLinkedinUrl(e.target.value)}
            placeholder="https://www.linkedin.com/in/your-name"
            aria-invalid={errFor("linkedinUrl") ? true : undefined}
            className={inputCls}
          />
          {errFor("linkedinUrl") && (
            <p role="alert" className="text-sm text-red-300">
              {errFor("linkedinUrl")}
            </p>
          )}
        </div>
        <div aria-label="Preview" role="group" className="flex flex-col gap-1 rounded-lg border border-slate-700 bg-slate-950 p-3 text-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-300">Preview</p>
          <p className="font-semibold text-slate-50">{nameSample}</p>
          <p className="text-emerald-200">Job ready{state.role ? `: ${state.role}` : ""}</p>
          {openToWork && <p className="text-slate-200">Open to work{location.trim() ? ` - ${location.trim()}` : ""}</p>}
          {linkedinUrl.trim() && <p className="text-sky-200">Contact on LinkedIn</p>}
        </div>
        {errFor("nameFormat") && (
          <p role="alert" className="text-sm text-red-300">
            {errFor("nameFormat")}
          </p>
        )}
      </form>
    );
  }
}
