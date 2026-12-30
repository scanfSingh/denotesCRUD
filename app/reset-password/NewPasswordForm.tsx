"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { resetPasswordError } from "@/lib/account/passwordRules";
import { resetPassword } from "../actions";
import { FieldError, FieldHint, LABEL, plainFieldClass } from "../components/auth/fields";
import { ScreenHeading } from "../components/auth/LinkCheck";
import { Busy, MessageBox, PRIMARY_BUTTON, TEXT_BUTTON, TRY_AGAIN, UNREACHABLE } from "../login/InboxScreen";

interface Props {
  token: string;
  onSaved(): void;
  onInvalid(): void;
}

export default function NewPasswordForm({ token, onSaved, onInvalid }: Props) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<{ at: "password" | "confirm" | "form"; text: string } | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const passwordError = problem?.at === "password" ? problem.text : null;
  const confirmError = problem?.at === "confirm" ? problem.text : null;

  useEffect(() => {
    if (problem?.at === "password") passwordRef.current?.focus();
    else if (problem?.at === "confirm") confirmRef.current?.focus();
    // The button loses focus while it is disabled; give it back unless the user has moved on.
    else if (problem && document.activeElement === document.body) submitRef.current?.focus();
  }, [problem]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProblem(null);
    const ruleError = resetPasswordError(password);
    if (ruleError) return setProblem({ at: "password", text: ruleError });
    if (password !== confirmPassword) return setProblem({ at: "confirm", text: "Passwords do not match" });

    setSaving(true);
    // No result means the server was not reached.
    const result = await resetPassword(token, password).catch(() => null);
    if (result?.success) return onSaved();
    if (result?.reason === "invalid") return onInvalid();
    setSaving(false);
    if (result?.reason === "password") setProblem({ at: "password", text: result.error });
    else setProblem({ at: "form", text: result ? TRY_AGAIN : UNREACHABLE });
  };

  return (
    <div className="max-w-md w-full space-y-6">
      <ScreenHeading>Choose a new password</ScreenHeading>

      {problem?.at === "form" && <MessageBox tone="error" role="alert" text={problem.text} />}

      <form className="space-y-6" onSubmit={handleSubmit} noValidate>
        <div className="space-y-4">
          <div>
            <label htmlFor="password" className={LABEL}>
              New Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              ref={passwordRef}
              disabled={saving}
              aria-invalid={Boolean(passwordError)}
              aria-describedby={passwordError ? "password-error" : "password-hint"}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setProblem(null);
              }}
              className={plainFieldClass(Boolean(passwordError))}
            />
            {passwordError ? (
              <FieldError id="password-error">{passwordError}</FieldError>
            ) : (
              <FieldHint id="password-hint">Must be at least 6 characters</FieldHint>
            )}
          </div>
          <div>
            <label htmlFor="confirmPassword" className={LABEL}>
              Confirm New Password
            </label>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              ref={confirmRef}
              disabled={saving}
              aria-invalid={Boolean(confirmError)}
              aria-describedby={confirmError ? "confirm-error" : undefined}
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setProblem(null);
              }}
              className={plainFieldClass(Boolean(confirmError))}
            />
            {confirmError && <FieldError id="confirm-error">{confirmError}</FieldError>}
          </div>
        </div>

        <button ref={submitRef} type="submit" disabled={saving} className={PRIMARY_BUTTON}>
          {saving ? <Busy>Saving...</Busy> : "Save password"}
        </button>

        <div className="text-center">
          <Link href="/login" className={TEXT_BUTTON}>
            Back to Login
          </Link>
        </div>
      </form>
    </div>
  );
}
