"use client";

import { useEffect, useRef, useState } from "react";
import { signIn, signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import { signupPasswordError } from "@/lib/account/passwordRules";
import { confirmAccountAction } from "../account-link-actions";
import { FieldError, FieldHint, fieldClass, LABEL } from "../components/auth/fields";
import { ScreenHeading } from "../components/auth/LinkCheck";
import { Busy, MessageBox, PRIMARY_BUTTON, TRY_AGAIN, UNREACHABLE } from "../login/InboxScreen";

interface Props {
  token: string;
  email: string;
  onInvalid(): void;
  onDeleting(): void;
}

export default function ChoosePasswordForm({ token, email, onInvalid, onDeleting }: Props) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [problem, setProblem] = useState<{ at: "field" | "form"; text: string } | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const fieldError = problem?.at === "field" ? problem.text : null;

  useEffect(() => {
    if (problem?.at === "field") passwordRef.current?.focus();
    // The button loses focus while it is disabled; give it back unless the user has moved on.
    else if (problem && document.activeElement === document.body) submitRef.current?.focus();
  }, [problem]);

  const openAccount = async (address: string) => {
    const result = await signIn("credentials", {
      email: address,
      password,
      redirect: false,
      callbackUrl: "/",
    }).catch(() => undefined);
    if (result && !result.error) {
      router.replace("/");
      router.refresh();
      return;
    }
    // Another account may still be signed in here, and /login would open that one.
    await signOut({ redirect: false, callbackUrl: "/login" }).catch(() => undefined);
    router.replace("/login?verified=true");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVisible(false);
    const ruleError = signupPasswordError(password);
    setProblem(ruleError ? { at: "field", text: ruleError } : null);
    if (ruleError) return;

    setSubmitting(true);
    // No outcome means the server was not reached.
    const outcome = await confirmAccountAction(token, password).catch(() => null);
    // The button stays busy until the next page opens.
    if (outcome?.status === "confirmed") return openAccount(outcome.email);
    if (outcome?.status === "invalid") return onInvalid();
    if (outcome?.status === "deleting") return onDeleting();
    setSubmitting(false);
    if (outcome?.status === "password") setProblem({ at: "field", text: outcome.error });
    else setProblem({ at: "form", text: outcome ? TRY_AGAIN : UNREACHABLE });
  };

  return (
    <div className="max-w-md w-full space-y-6">
      <ScreenHeading>Choose your password</ScreenHeading>
      <p className="text-center text-sm text-gray-700 dark:text-gray-300">
        For <strong className="font-bold [overflow-wrap:anywhere]">{email}</strong>. This confirms your email address.
      </p>

      {problem?.at === "form" && <MessageBox tone="error" role="alert" text={problem.text} />}

      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {/* Lets password managers save the address with the password. */}
        <input
          type="email"
          name="username"
          autoComplete="username"
          readOnly
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          value={email}
        />
        <div>
          <label htmlFor="password" className={LABEL}>
            Password
          </label>
          <input
            id="password"
            name="password"
            type={visible ? "text" : "password"}
            autoComplete="new-password"
            ref={passwordRef}
            disabled={submitting}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? "password-error" : "password-hint"}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldError) setProblem(null);
            }}
            className={fieldClass(Boolean(fieldError))}
          />
          {fieldError ? (
            <FieldError id="password-error">{fieldError}</FieldError>
          ) : (
            <FieldHint id="password-hint">
              Must be at least 8 characters with one uppercase letter and one number
            </FieldHint>
          )}
          <label className="inline-flex min-h-11 items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
            <input
              type="checkbox"
              checked={visible}
              disabled={submitting}
              onChange={(e) => setVisible(e.target.checked)}
              className="h-4 w-4"
            />
            Show password
          </label>
        </div>
        <button ref={submitRef} type="submit" disabled={submitting} className={PRIMARY_BUTTON}>
          {submitting ? <Busy>Confirming...</Busy> : "Confirm and sign in"}
        </button>
      </form>

      <p className="text-center text-xs text-gray-600 dark:text-gray-400">
        Didn&apos;t sign up? Close this page and nothing changes.
      </p>
    </div>
  );
}
