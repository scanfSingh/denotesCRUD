"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { resendVerificationEmail } from "../actions";

// Shared with the other sign-in screens.
export const PRIMARY_BUTTON =
  "group relative w-full flex justify-center py-3 px-4 border border-transparent text-sm font-medium rounded-lg text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 shadow-lg hover:shadow-xl";
export const OUTLINE_BUTTON =
  "w-full flex items-center justify-center gap-3 py-3 px-4 border-2 border-gray-300 dark:border-gray-600 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200";
export const UNREACHABLE = "Couldn't reach the server. Check your connection and try again.";
export const TRY_AGAIN = "Something went wrong. Please try again.";

export const TEXT_BUTTON =
  "inline-flex items-center min-h-11 rounded text-sm font-medium text-blue-700 dark:text-blue-400 hover:underline focus:outline-none focus:ring-2 focus:ring-blue-500";
const BODY = "text-sm text-gray-700 dark:text-gray-300";

export function Spinner({ className }: { className: string }) {
  return (
    <svg aria-hidden="true" className={`animate-spin ${className}`} fill="none" viewBox="0 0 24 24">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
    </svg>
  );
}

/** Label of a button while its request runs. */
export function Busy({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <Spinner className="h-4 w-4" />
      {children}
    </span>
  );
}

/** Asks for a new confirmation link and returns focus to the button (`buttonRef`) afterwards. */
export function useResend() {
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  // Stays true: a later refusal does not undo an accepted request.
  const [accepted, setAccepted] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // The button loses focus while it is disabled; give it back unless the user has moved on.
  useEffect(() => {
    if (result && document.activeElement === document.body) buttonRef.current?.focus();
  }, [result]);

  const resend = async (email: string) => {
    setSending(true);
    setResult(null);
    try {
      const reply = await resendVerificationEmail(email);
      if (reply.success) setAccepted(true);
      setResult(
        reply.success ? { tone: "success", text: reply.message } : { tone: "error", text: reply.error || TRY_AGAIN }
      );
    } catch {
      setResult({ tone: "error", text: UNREACHABLE });
    } finally {
      setSending(false);
    }
  };

  return { sending, result, accepted, buttonRef, resend };
}

/** Green or red message box; `children` go under the text. */
export function MessageBox({
  tone,
  role,
  text,
  children,
}: {
  tone: "success" | "error";
  role?: "status" | "alert";
  text: ReactNode;
  children?: ReactNode;
}) {
  const ok = tone === "success";
  return (
    <div
      role={role}
      className={`rounded-lg border p-4 ${
        ok
          ? "bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-800"
          : "bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-800"
      }`}
    >
      <div className="flex items-center gap-3">
        <div className="flex-shrink-0">
          <svg aria-hidden="true" className={`h-5 w-5 ${ok ? "text-green-500" : "text-red-500"}`} viewBox="0 0 20 20" fill="currentColor">
            <path
              fillRule="evenodd"
              d={
                ok
                  ? "M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z"
                  : "M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
              }
              clipRule="evenodd"
            />
          </svg>
        </div>
        <div className={`min-w-0 text-sm font-medium ${ok ? "text-green-800 dark:text-green-200" : "text-red-800 dark:text-red-200"}`}>
          {text}
        </div>
      </div>
      {children}
    </div>
  );
}

interface InboxScreenProps {
  email: string;
  /** Whether the mail service accepted the message sent on sign-up. */
  emailSent: boolean;
  onUseDifferentEmail(): void;
  onSignIn(): void;
}

/** Shown after every accepted sign-up. It is the same for every address. */
export default function InboxScreen({ email, emailSent, onUseDifferentEmail, onSignIn }: InboxScreenProps) {
  const { sending, result, accepted, buttonRef, resend } = useResend();
  const inboxView = emailSent || accepted;
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => headingRef.current?.focus(), []);

  const address = <strong className="font-bold [overflow-wrap:anywhere]">{email}</strong>;

  return (
    <div className="max-w-md w-full space-y-6">
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="mt-6 text-center text-3xl font-extrabold text-gray-900 dark:text-white focus:outline-none"
      >
        {inboxView ? "Check your inbox" : "We couldn't send your email"}
      </h1>

      {emailSent ? (
        <p className={`text-center ${BODY}`}>We sent an email to {address}. Open the link in it, then choose your password.</p>
      ) : accepted ? (
        <p className={`text-center ${BODY}`}>
          Look for an email to {address}. If it arrives, open the link in it, then choose your password.
        </p>
      ) : (
        <MessageBox
          tone="error"
          text={
            <>
              We couldn&apos;t send an email to {address} just now. Choose Resend email to try again. You don&apos;t need
              to fill in the form again.
            </>
          }
        />
      )}
      <p className={`text-center ${BODY}`}>
        {inboxView
          ? "It can take a few minutes. If you can't see it, check your spam folder."
          : "When an email arrives, open the link in it, then choose your password. Check your spam folder too."}
      </p>

      <div>
        <button
          ref={buttonRef}
          type="button"
          onClick={() => resend(email)}
          disabled={sending}
          className={inboxView ? OUTLINE_BUTTON : PRIMARY_BUTTON}
        >
          {sending ? <Busy>Sending...</Busy> : "Resend email"}
        </button>
        <div role="status" className={result ? "mt-4" : undefined}>
          {result && <MessageBox tone={result.tone} text={result.text} />}
        </div>
      </div>

      <p className={`text-center ${BODY}`}>
        Already have an account? Use your existing password or{" "}
        <span className="whitespace-nowrap">
          <Link href="/forgot-password" className={`${TEXT_BUTTON} underline`}>
            reset it
          </Link>
          .
        </span>
      </p>

      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <button type="button" onClick={onUseDifferentEmail} className={TEXT_BUTTON}>
          Use a different email
        </button>
        <button type="button" onClick={onSignIn} className={TEXT_BUTTON}>
          Sign in
        </button>
      </div>
    </div>
  );
}
