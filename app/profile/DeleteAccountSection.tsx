"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "next-auth/react";
import { deleteMyAccount, getMyDeletionInfo, sendMyDeletionCode } from "@/app/account-actions";
import DownloadButton from "@/app/components/DownloadButton";
import { useFeatureFlags } from "@/app/components/FeatureFlagsProvider";
import type { DeletionError, DeletionInfo, SendCodeResult } from "@/lib/account/types";

const UNAVAILABLE = "Account deletion isn't available right now. Nothing was changed.";
const LAST_ADMIN = "You're the only admin. Make someone else an admin first, then come back here.";
const NOT_STARTED = "Deletion didn't start and nothing was changed. Try again.";
const NO_EMAIL =
  "denotes can't send email right now, so we can't check it's you. Nothing was changed. Contact the person who runs this site.";
const SEND_ERRORS: Partial<Record<SendCodeResult["status"], string>> = {
  failed: "We couldn't send the code, so nothing was changed. Try again in a few minutes.",
  "not-configured": NO_EMAIL,
  limited: "You've asked for too many codes. Use the last one we sent, or try again in an hour.",
};

type Field = "password" | "code" | "word";
type Errors = Partial<Record<Field | "form", string>>;
type Focus = Field | "form" | "send" | "heading" | "trigger" | "progress" | "password-select";

/** Where each refusal shows. */
const REFUSALS: Record<DeletionError, [keyof Errors, string]> = {
  word: ["word", "Type DELETE in capital letters."],
  "password-empty": ["password", "Enter your password."],
  "password-wrong": ["password", "That password isn't right. Try again."],
  "password-limited": ["form", "Too many tries. Wait a while, then try again."],
  "code-empty": ["code", "Enter the code from the email."],
  "code-none": ["form", "Ask for a code first, then enter it here."],
  "code-wrong": ["code", "That code isn't right. Check the email, or send a new code."],
  "code-expired": ["code", "That code no longer works. Send a new code."],
  "code-tries": ["code", "Too many wrong tries. Send a new code."],
  "last-admin": ["form", LAST_ADMIN],
  off: ["form", UNAVAILABLE],
  failed: ["form", NOT_STARTED],
};

const FOCUS =
  "focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 mono:focus-visible:ring-black focus-visible:ring-offset-2";
const BUTTON = `inline-flex min-h-11 w-full items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed sm:w-auto ${FOCUS}`;
const PLAIN_BUTTON = `${BUTTON} border-2 border-gray-300 dark:border-gray-600 mono:border-black text-gray-700 dark:text-gray-300 mono:text-black hover:bg-gray-100 dark:hover:bg-gray-700 mono:hover:bg-gray-200`;
const OUTLINE_DANGER = `${BUTTON} border-2 border-red-700 dark:border-red-400 mono:border-black text-red-700 dark:text-red-300 mono:text-black hover:bg-red-50 dark:hover:bg-red-900/30 mono:hover:bg-gray-200`;
const DANGER = `${BUTTON} bg-red-700 mono:bg-black text-white hover:bg-red-800 mono:hover:bg-gray-800`;
const TEXT_LINK = `inline-flex min-h-11 items-center text-sm underline text-indigo-700 dark:text-indigo-300 mono:text-black disabled:opacity-50 ${FOCUS}`;
const BODY = "text-sm text-gray-700 dark:text-gray-300 mono:text-black";
const HEADING = "text-gray-900 dark:text-white mono:text-black";
const ERROR = "text-sm text-red-700 dark:text-red-300 mono:text-black";

function Input({
  id,
  label,
  error,
  inputRef,
  onValue,
  ...props
}: {
  id: string;
  label: string;
  error?: string;
  inputRef: (el: HTMLInputElement | null) => void;
  onValue: (value: string) => void;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <label htmlFor={id} className={`mb-1 block font-medium ${BODY}`}>
        {label}
      </label>
      <input
        {...props}
        id={id}
        ref={inputRef}
        onChange={(e) => onValue(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className="min-h-11 w-full rounded-lg border border-gray-400 dark:border-gray-600 mono:border-black bg-white dark:bg-gray-700 mono:bg-white px-3 py-2 text-gray-900 dark:text-white mono:text-black focus:outline-none focus:ring-2 focus:ring-indigo-500 mono:focus:ring-black disabled:opacity-50"
      />
      {error && (
        <p id={`${id}-error`} role="alert" className={`mt-1 ${ERROR}`}>
          {error}
        </p>
      )}
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div>
      <h4 className={`text-sm font-semibold ${HEADING}`}>{title}</h4>
      <ul className={`mt-1 list-disc space-y-1 pl-5 ${BODY}`}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

interface Props {
  /** True from the request until it is refused, so the page does not redirect when the session ends. */
  onBusyChange?: (busy: boolean) => void;
  onLeave?: (url: string) => void;
  onReload?: () => void;
}

export default function DeleteAccountSection({
  onBusyChange,
  onLeave = (url) => window.location.replace(url),
  onReload = () => window.location.reload(),
}: Props) {
  const on = Boolean(useFeatureFlags().account?.selfDeletion);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState<DeletionInfo | null>(null);
  const [values, setValues] = useState<Record<Field, string>>({ password: "", code: "", word: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const [sendStatus, setSendStatus] = useState<SendCodeResult["status"] | null>(null);
  const [sends, setSends] = useState(0);
  const [phase, setPhase] = useState<"idle" | "deleting" | "lost">("idle");
  const [off, setOff] = useState(false);

  const nodes = useRef<Partial<Record<Focus, HTMLElement | null>>>({});
  const pendingFocus = useRef<Focus | null>(null);
  // Goes up on open and close, so replies to an abandoned form are ignored.
  const attempt = useRef(0);

  const node = (key: Focus) => (el: HTMLElement | null) => {
    nodes.current[key] = el;
  };

  useEffect(() => {
    const next = pendingFocus.current;
    if (!next) return;
    pendingFocus.current = null;
    if (next === "password-select") {
      const input = nodes.current.password as HTMLInputElement | null | undefined;
      input?.focus();
      input?.select();
    } else {
      nodes.current[next]?.focus();
    }
  });

  const warn = useRef((e: BeforeUnloadEvent) => {
    e.preventDefault();
    e.returnValue = "";
  });
  const stopWarning = () => window.removeEventListener("beforeunload", warn.current);
  useEffect(() => {
    const handler = warn.current;
    return () => window.removeEventListener("beforeunload", handler);
  }, []);

  if (!on) return null;

  const load = async () => {
    const mine = ++attempt.current;
    setInfo(null);
    const result = await getMyDeletionInfo().catch((): DeletionInfo => ({ status: "error" }));
    if (mine !== attempt.current) return;
    if (result.status === "signed-out") router.push("/login");
    setInfo(result);
  };

  const reset = () => {
    setValues({ password: "", code: "", word: "" });
    setErrors({});
    setSending(false);
    setSendStatus(null);
    setSends(0);
    setOff(false);
  };

  const openSection = () => {
    reset();
    setOpen(true);
    pendingFocus.current = "heading";
    void load();
  };

  const close = () => {
    attempt.current++;
    reset();
    setOpen(false);
    pendingFocus.current = "trigger";
  };

  const set = (field: Field) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const ready = info?.status === "ready" ? info : null;
  const codeShown = sends > 0 || sendStatus === "limited";
  const deleting = phase === "deleting";
  const busy = phase !== "idle";

  const send = async () => {
    const mine = attempt.current;
    setSending(true);
    setSendStatus(null);
    setErrors((e) => ({ ...e, form: undefined }));
    const { status } = await sendMyDeletionCode().catch((): SendCodeResult => ({ status: "failed" }));
    if (mine !== attempt.current) return;
    setSending(false);
    if (status === "signed-out") {
      router.push("/login");
    } else if (status === "off") {
      setOff(true);
      setErrors({ form: UNAVAILABLE });
      pendingFocus.current = "form";
    } else {
      setSendStatus(status);
      if (status === "sent") {
        setSends((n) => n + 1);
        setValues((v) => ({ ...v, code: "" }));
        setErrors((e) => ({ ...e, code: undefined }));
        pendingFocus.current = "code";
      }
    }
  };

  /** Shows every error and focuses the first in reading order. */
  const refuse = (codes: DeletionError[]) => {
    const next: Errors = {};
    for (const code of codes.length ? codes : (["failed"] as const)) {
      const [where, text] = REFUSALS[code];
      next[where] = text;
    }
    if (codes.includes("off")) setOff(true);
    const noCode = codes.includes("code-none");
    // Without email there is no code to ask for; the message already on screen says why.
    if (noCode && ready && !ready.emailAvailable) delete next.form;
    setErrors(next);
    pendingFocus.current = codes.includes("password-wrong")
      ? "password-select"
      : noCode
        ? "send"
        : next.password
          ? "password"
          : next.code
            ? "code"
            : next.word
              ? "word"
              : "form";
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ready || busy || off) return;
    const problems: DeletionError[] = [];
    if (ready.proof === "password") {
      if (!values.password) problems.push("password-empty");
    } else if (!codeShown) {
      problems.push("code-none");
    } else if (!values.code.trim()) {
      problems.push("code-empty");
    }
    if (values.word.trim() !== "DELETE") problems.push("word");
    if (problems.length) return refuse(problems);

    setErrors({});
    setPhase("deleting");
    onBusyChange?.(true);
    pendingFocus.current = "progress";
    window.addEventListener("beforeunload", warn.current);

    let result;
    try {
      result = await deleteMyAccount({
        word: values.word,
        ...(ready.proof === "password" ? { password: values.password } : { code: values.code.trim() }),
      });
    } catch {
      stopWarning();
      setPhase("lost");
      return;
    }

    if (result.status === "refused") {
      stopWarning();
      setPhase("idle");
      onBusyChange?.(false);
      refuse(result.errors);
    } else if (result.status === "signed-out") {
      stopWarning();
      router.push("/login");
    } else {
      // The account is closed either way, so a failed sign-out must not keep the user here.
      await signOut({ redirect: false }).catch(() => {});
      stopWarning();
      onLeave(`/account-deleted?state=${result.status}`);
    }
  };

  const keep = (
    <button type="button" onClick={close} disabled={busy} className={PLAIN_BUTTON}>
      Keep my account
    </button>
  );
  const formError = errors.form && (
    <p ref={node("form")} role="alert" tabIndex={-1} className={ERROR}>
      {errors.form}
    </p>
  );
  const email = <span className="break-all">{ready?.email}</span>;
  const sendError = sendStatus && SEND_ERRORS[sendStatus];
  const noEmail = ready?.emailAvailable === false;

  return (
    <section
      aria-labelledby="delete-account"
      className="mt-6 rounded-2xl border border-red-700 dark:border-red-400 mono:border-black bg-white dark:bg-gray-800 mono:bg-white p-6 shadow-xl"
    >
      <h2 id="delete-account" className={`text-lg font-semibold ${HEADING}`}>
        Delete account
      </h2>

      {!open ? (
        <>
          <p className={`mt-1 ${BODY}`}>Permanently delete your account and data.</p>
          <button
            ref={node("trigger")}
            type="button"
            aria-expanded={false}
            onClick={openSection}
            className={`mt-4 ${OUTLINE_DANGER}`}
          >
            Delete my account
          </button>
        </>
      ) : (
        <div className="mt-4 space-y-4">
          <h3 ref={node("heading")} tabIndex={-1} className={`font-semibold ${HEADING} ${FOCUS}`}>
            Before you delete
          </h3>
          <p role="status" className={BODY}>
            {info === null ? "Checking your account…" : ""}
          </p>

          {info?.status === "error" && (
            <>
              <p role="alert" className={ERROR}>
                We couldn&apos;t check your account, so deletion can&apos;t start yet. Nothing was changed.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row">
                {keep}
                <button type="button" onClick={() => void load()} className={PLAIN_BUTTON}>
                  Try again
                </button>
              </div>
            </>
          )}

          {info?.status === "off" && (
            <>
              <p role="alert" className={ERROR}>
                {UNAVAILABLE}
              </p>
              {keep}
            </>
          )}

          {ready && (
            <>
              <p className={`font-medium ${BODY}`}>This cannot be undone.</p>
              <List
                title="Deleted"
                items={[
                  "Your profile, topics, notes, subjects, CV, interviews, results and other things you created.",
                  "Topics you shared. They disappear for the people you shared them with.",
                  `Tasks you created, including tasks assigned to other people: ${ready.tasksAssignedToOthers}.`,
                  "Your public report card and invite links stop working at once.",
                ]}
              />
              <List
                title="Stays"
                items={[
                  "Tasks other people assigned to you stay with them, unassigned.",
                  "Text other people typed themselves may still mention you.",
                  "A few records without your name, address or content.",
                ]}
              />
              <List
                title="Not removed at once"
                items={["Copies in our providers' backups and logs, and emails already sent."]}
              />

              {ready.lastAdmin ? (
                <>
                  <p className={BODY}>{LAST_ADMIN}</p>
                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Link href="/admin/users" className={PLAIN_BUTTON}>
                      Manage users
                    </Link>
                    {keep}
                  </div>
                </>
              ) : (
                <form onSubmit={submit} noValidate className="space-y-4">
                  <fieldset disabled={busy} className="min-w-0 space-y-4">
                    <div>
                      <p className={`mb-2 ${BODY}`}>Want a copy first?</p>
                      <div className="[&>span]:w-full [&_button]:w-full sm:[&>span]:w-auto">
                        <DownloadButton url="/api/export/all" label="Download all my data (.zip)" />
                      </div>
                    </div>

                    {ready.proof === "password" ? (
                      <div>
                        <Input
                          id="delete-password"
                          label="Your password"
                          type="password"
                          autoComplete="current-password"
                          value={values.password}
                          onValue={set("password")}
                          error={errors.password}
                          inputRef={node("password")}
                        />
                        <Link href="/forgot-password" className={TEXT_LINK}>
                          Forgot your password?
                        </Link>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {!codeShown && !noEmail && (
                          <>
                            <p className={BODY}>To check it&apos;s you, we&apos;ll email a code to {email}.</p>
                            <button
                              ref={node("send")}
                              type="button"
                              onClick={send}
                              disabled={sending || off}
                              className={PLAIN_BUTTON}
                            >
                              {sending ? "Sending…" : "Email me a code"}
                            </button>
                          </>
                        )}
                        {noEmail && (
                          <p ref={node("send")} tabIndex={-1} className={ERROR}>
                            {NO_EMAIL}
                          </p>
                        )}
                        <p role="status" className={BODY}>
                          {sendStatus === "sent" &&
                            (sends > 1 ? (
                              <>We sent a new code to {email}. Only the newest code works.</>
                            ) : (
                              <>We sent a code to {email}. It works for 15 minutes.</>
                            ))}
                        </p>
                        {sendError && (
                          <p role="alert" className={ERROR}>
                            {sendError}
                          </p>
                        )}
                        {codeShown && (
                          <>
                            <Input
                              id="delete-code"
                              label="Code from the email"
                              type="text"
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              value={values.code}
                              onValue={set("code")}
                              error={errors.code}
                              inputRef={node("code")}
                            />
                            <button
                              ref={node("send")}
                              type="button"
                              onClick={send}
                              disabled={sending || off}
                              className={TEXT_LINK}
                            >
                              {sending ? "Sending…" : "Send a new code"}
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    <Input
                      id="delete-word"
                      label="Type DELETE to confirm"
                      type="text"
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      value={values.word}
                      onValue={set("word")}
                      error={errors.word}
                      inputRef={node("word")}
                    />
                  </fieldset>

                  {formError}

                  {phase === "lost" ? (
                    <>
                      <p role="alert" className={ERROR}>
                        We lost the connection, so we don&apos;t know if deletion started. Reload this page. If
                        you&apos;re asked to sign in, deletion has started.
                      </p>
                      <button type="button" onClick={onReload} className={PLAIN_BUTTON}>
                        Reload
                      </button>
                    </>
                  ) : (
                    <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
                      {keep}
                      <button type="submit" disabled={busy || off} className={DANGER}>
                        {deleting ? "Deleting…" : "Delete my account permanently"}
                      </button>
                    </div>
                  )}

                  <div ref={node("progress")} role="status" tabIndex={-1} className={`space-y-1 ${BODY} ${FOCUS}`}>
                    {deleting && (
                      <>
                        <p className="font-medium">Deleting your account. Keep this page open.</p>
                        <p>
                          This can take a minute. If you close it, you can&apos;t use the account again, and any
                          unfinished part is done later.
                        </p>
                      </>
                    )}
                  </div>
                </form>
              )}
            </>
          )}

          {!ready && formError}
        </div>
      )}
    </section>
  );
}
