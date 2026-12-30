"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { savePrivacySettingsAction, type PrivacyAdminView } from "@/app/admin-privacy-actions";
import type { PrivacyField, PrivacyFieldError } from "@/lib/privacy/settings";
import { BTN_PRIMARY, FOCUS, INPUT } from "./ui";

const FIELDS: { key: PrivacyField; label: string; hint: string; type?: string; limit?: number }[] = [
  { key: "operatorName", label: "Who runs denotes", hint: "A person or organisation name.", limit: 100 },
  { key: "contactEmail", label: "Contact email", hint: "Shown publicly.", type: "email" },
  { key: "cvRetention", label: "How long CVs are kept", hint: "In your own words. denotes does not delete CVs automatically.", limit: 200 },
];

const SAVE_FAILED = "Couldn't save. Nothing was changed. Try again.";

function errorText(error: PrivacyFieldError, limit?: number): string {
  if (error === "email") return "Enter a valid email address, for example name@example.com.";
  if (error === "too-long") return `Use ${limit} characters or fewer.`;
  return "Remove the special characters.";
}

const LINK = `inline-flex min-h-11 items-center font-medium text-indigo-300 underline ${FOCUS}`;

export default function PrivacyClient({ initial }: { initial: PrivacyAdminView }) {
  const [view, setView] = useState(initial);
  const [values, setValues] = useState(initial.settings);
  const [errors, setErrors] = useState<Partial<Record<PrivacyField, PrivacyFieldError>>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const refs = useRef<Partial<Record<PrivacyField, HTMLInputElement | HTMLTextAreaElement | null>>>({});

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setSaved(false);
    setAlert(null);
    const result = await savePrivacySettingsAction(values).catch(() => null);
    setSaving(false);
    if (result?.success) {
      setErrors({});
      setView(result.view);
      setValues(result.view.settings);
      setSaved(true);
      return;
    }
    const bad = result?.errors ?? {};
    setErrors(bad);
    const first = FIELDS.find((f) => bad[f.key]);
    if (first) refs.current[first.key]?.focus();
    else setAlert(result?.error ?? SAVE_FAILED);
  };

  const missing = FIELDS.filter((f) => view.missing.includes(f.key)).map((f) => f.label);

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <h1 tabIndex={-1} className="text-2xl font-extrabold outline-none">
        Privacy page
      </h1>
      <p className="text-sm leading-relaxed text-slate-300">
        These three details appear on the public privacy page. All are needed before it can be published.
      </p>

      <div className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm">
        <p className={view.published ? "text-emerald-300" : "text-amber-200"}>
          {view.published
            ? "Published."
            : missing.length
              ? `Not published. Still missing: ${missing.join(", ")}.`
              : "Not published. Turn on Privacy page in Feature flags to publish it."}
        </p>
        {view.published ? (
          <Link href="/privacy" className={LINK}>
            View the privacy page
          </Link>
        ) : !view.flagOn ? (
          <Link href="/admin/flags" className={LINK}>
            Feature flags
          </Link>
        ) : null}
      </div>

      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        {FIELDS.map(({ key, label, hint, type, limit }) => {
          const error = errors[key];
          const props = {
            id: `privacy-${key}`,
            value: values[key],
            "aria-invalid": error ? true : undefined,
            "aria-describedby": `privacy-${key}-hint${error ? ` privacy-${key}-error` : ""}`,
            ref: (el: HTMLInputElement | HTMLTextAreaElement | null) => {
              refs.current[key] = el;
            },
            onChange: (e: { target: { value: string } }) => {
              setValues((v) => ({ ...v, [key]: e.target.value }));
              setSaved(false);
            },
          };
          return (
            <div key={key} className="flex flex-col gap-1">
              <label htmlFor={props.id} className="text-sm font-semibold">
                {label}
              </label>
              {key === "cvRetention" ? (
                <textarea {...props} rows={3} className={`${INPUT} py-2`} />
              ) : (
                <input {...props} type={type ?? "text"} className={INPUT} />
              )}
              <p id={`privacy-${key}-hint`} className="text-xs text-slate-300">
                {hint}
              </p>
              {error ? (
                <p id={`privacy-${key}-error`} role="alert" className="text-sm text-red-300">
                  {errorText(error, limit)}
                </p>
              ) : null}
            </div>
          );
        })}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className={BTN_PRIMARY}>
            {saving ? "Saving…" : "Save"}
          </button>
          <p role="status" className="text-sm text-emerald-300">
            {saved ? "Saved." : ""}
          </p>
        </div>
        <p className="text-sm text-slate-300">Clearing a field and saving takes the page down.</p>
        {alert ? (
          <p role="alert" className="rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
            {alert}
          </p>
        ) : null}
      </form>
    </div>
  );
}
