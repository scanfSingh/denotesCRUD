"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { FieldError, fieldClass, isEmailAddress, LABEL } from "../components/auth/fields";
import { ScreenHeading } from "../components/auth/LinkCheck";
import { Busy, MessageBox, OUTLINE_BUTTON, PRIMARY_BUTTON, TEXT_BUTTON, useResend } from "../login/InboxScreen";

interface Props {
  heading: string;
  body: string;
  /** Whether asking for a new link is the main action of the screen. */
  primary: boolean;
  initialEmail?: string;
}

/** Shown when there is no usable link: asks for a new one. */
export default function NewLinkForm({ heading, body, primary, initialEmail = "" }: Props) {
  const [email, setEmail] = useState(initialEmail);
  const [invalid, setInvalid] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const { sending, result, buttonRef, resend } = useResend();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (isEmailAddress(email)) {
      resend(email);
      return;
    }
    setInvalid(true);
    emailRef.current?.focus();
  };

  return (
    <div className="max-w-md w-full space-y-6">
      <ScreenHeading>{heading}</ScreenHeading>
      <p className="text-center text-sm text-gray-700 dark:text-gray-300">{body}</p>

      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div>
          <label htmlFor="email" className={LABEL}>
            Email address
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            ref={emailRef}
            aria-invalid={invalid}
            aria-describedby={invalid ? "email-error" : undefined}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setInvalid(false);
            }}
            className={fieldClass(invalid)}
          />
          {invalid && <FieldError id="email-error">Please enter a valid email address</FieldError>}
        </div>
        <button
          ref={buttonRef}
          type="submit"
          disabled={sending}
          className={primary ? PRIMARY_BUTTON : OUTLINE_BUTTON}
        >
          {sending ? <Busy>Sending...</Busy> : "Send a new link"}
        </button>
        <div role="status">{result && <MessageBox tone={result.tone} text={result.text} />}</div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <Link href="/login" className={TEXT_BUTTON}>
          Sign in
        </Link>
        <Link href="/forgot-password" className={TEXT_BUTTON}>
          Reset your password
        </Link>
      </div>
    </div>
  );
}
