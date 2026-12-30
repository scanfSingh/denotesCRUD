"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { requestPasswordReset } from "../actions";
import Navigation from "../components/Navigation";
import { ADDRESS_HINT, FieldError, FieldHint, isEmailAddress, plainFieldClass } from "../components/auth/fields";
import { Busy, MessageBox, PRIMARY_BUTTON, TEXT_BUTTON, TRY_AGAIN, UNREACHABLE } from "../login/InboxScreen";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [reply, setReply] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  // The button loses focus while it is disabled; give it back unless the user has moved on.
  useEffect(() => {
    if (reply && document.activeElement === document.body) submitRef.current?.focus();
  }, [reply]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReply(null);
    const error = !email.trim()
      ? "Email is required"
      : !isEmailAddress(email)
        ? "Please enter a valid email address"
        : null;
    setFieldError(error);
    if (error) {
      emailRef.current?.focus();
      return;
    }

    setLoading(true);
    // No result means the server was not reached.
    const result = await requestPasswordReset(email).catch(() => null);
    setLoading(false);
    if (result?.success) setReply({ tone: "success", text: result.message });
    else setReply({ tone: "error", text: result ? result.error || TRY_AGAIN : UNREACHABLE });
  };

  return (
    <>
      <Navigation />
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-900 dark:to-gray-800 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
        <div className="max-w-md w-full space-y-8">
          <div>
            <h1 className="mt-6 text-center text-3xl font-extrabold text-gray-900 dark:text-white">
              Forgot Password
            </h1>
            <p className="mt-2 text-center text-sm text-gray-600 dark:text-gray-400">
              Enter your email address to ask for a reset link
            </p>
          </div>

          <form className="mt-8 space-y-6" onSubmit={handleSubmit} noValidate>
            <div>
              <label htmlFor="email" className="sr-only">
                Email address
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                ref={emailRef}
                aria-invalid={Boolean(fieldError)}
                aria-describedby={fieldError ? "email-error email-hint" : "email-hint"}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFieldError(null);
                }}
                className={plainFieldClass(Boolean(fieldError))}
                placeholder="Email address"
              />
              {fieldError && <FieldError id="email-error">{fieldError}</FieldError>}
              <FieldHint id="email-hint">{ADDRESS_HINT}</FieldHint>
            </div>

            {reply && (
              <MessageBox tone={reply.tone} role={reply.tone === "success" ? "status" : "alert"} text={reply.text} />
            )}

            <button ref={submitRef} type="submit" disabled={loading} className={PRIMARY_BUTTON}>
              {loading ? <Busy>Please wait...</Busy> : "Request Reset Link"}
            </button>

            <div className="text-center">
              <Link href="/login" className={TEXT_BUTTON}>
                Back to Login
              </Link>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
