"use client";

import { useState, useEffect, useRef, Suspense, type ReactNode } from "react";
import { signIn, useSession } from "next-auth/react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { registerUser, resendVerificationEmail } from "../actions";
import { redeemInviteAction, stashInviteForOAuth } from "../invite-actions";
import { featureFlags } from "@/lib/featureFlags";
import { RETURN_PARAM, safeReturnPath } from "@/lib/security/returnPath";
import Navigation from "../components/Navigation";
import AuthLoader from "../components/AuthLoader";
import { FieldError, FieldHint, fieldClass, isEmailAddress, LABEL } from "../components/auth/fields";
import PrivacyLink from "@/app/components/PrivacyLink";
import InboxScreen, {
  Busy,
  MessageBox,
  OUTLINE_BUTTON,
  PRIMARY_BUTTON,
  Spinner,
  TRY_AGAIN,
  UNREACHABLE,
} from "./InboxScreen";

// Mirrors INVITE_TOKEN_RE in lib/invites/token.ts (that module is server-only: it uses node crypto).
const INVITE_PARAM_RE = /^[A-Za-z0-9_-]{43}$/;

const SIGNUP_FAILED = "Something went wrong and we couldn't sign you up. Please try again.";
const EMPTY_FORM = { email: "", password: "", name: "" };
const ACCOUNT_DELETING =
  "This account is still being deleted. You can't sign in with this address yet. Try again later.";
const CONFIRM_FIRST =
  "Please confirm your email first. Open the link we emailed you and choose your password there.";
const TOO_MANY_ATTEMPTS = (
  <>
    Too many sign-in attempts. Wait 15 minutes,{" "}
    <Link href="/forgot-password" className="underline underline-offset-2">
      reset your password
    </Link>
    , or continue with Google.
  </>
);

const FOCUSED_MESSAGE = "rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500";

type Mode = "signin" | "signup";

interface ValidationErrors {
  email?: string;
  password?: string;
  name?: string;
}

function LoginForm({ onSubmittingChange }: { onSubmittingChange?: (submitting: boolean) => void }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlMode: Mode = searchParams.get("mode") === "signup" ? "signup" : "signin";
  // Starts from the URL and switches at once on a click; the URL catches up afterwards.
  const [mode, setMode] = useState<Mode>(urlMode);
  const [seenUrlMode, setSeenUrlMode] = useState<Mode>(urlMode);
  const isLogin = mode === "signin";
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [error, setError] = useState<ReactNode>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<ValidationErrors>({});
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showResendVerification, setShowResendVerification] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  // Set after an accepted sign-up: the inbox screen then replaces the form.
  const [inbox, setInbox] = useState<{ email: string; emailSent: boolean } | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const focusNextRef = useRef<{ field: "email" | "password" | "submit" | "message"; select?: boolean } | null>(null);
  // Goes up when a request starts and when the form changes, so late replies can be ignored.
  const attemptRef = useRef(0);
  const submitting = loading || googleLoading;

  useEffect(() => {
    attemptRef.current++;
  }, [mode]);

  // Moves focus once the field or message is on the page.
  useEffect(() => {
    const next = focusNextRef.current;
    if (!next) return;
    focusNextRef.current = null;
    if (next.field === "message") return messageRef.current?.focus();
    if (next.field === "submit") {
      // The button loses focus while it is disabled; give it back unless the user has moved on.
      if (document.activeElement === document.body) submitRef.current?.focus();
      return;
    }
    const input = next.field === "email" ? emailRef.current : passwordRef.current;
    input?.focus();
    if (next.select) input?.select();
  });

  // Back from Google can restore this page as it was left, with every button disabled.
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) setGoogleLoading(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  // Lets the page hold off its signed-in redirect while a submit is in flight.
  useEffect(() => {
    onSubmittingChange?.(submitting);
  }, [submitting, onSubmittingChange]);

  const inviteParam = searchParams.get("invite");
  const invite =
    featureFlags.social.invites && inviteParam && INVITE_PARAM_RE.test(inviteParam) ? inviteParam : null;
  const returnTo = safeReturnPath(searchParams.get(RETURN_PARAM));

  const showForm = (next: Mode) => {
    setMode(next);
    setFormData(EMPTY_FORM);
    setValidationErrors({});
    setError(null);
    setSuccess(null);
    setShowResendVerification(false);
    setResendLoading(false);
    setLoading(false);
    setInbox(null);
  };

  // A followed link changed the mode in the URL: show that form.
  if (urlMode !== seenUrlMode) {
    setSeenUrlMode(urlMode);
    if (urlMode !== mode) showForm(urlMode);
  }

  /** Keeps the invite and return address; drops link messages so they do not come back. */
  const replaceUrlMode = (next: Mode) => {
    const query = new URLSearchParams(searchParams.toString());
    query.delete("verified");
    query.delete("error");
    if (next === "signup") query.set("mode", "signup");
    else query.delete("mode");
    const search = query.toString();
    window.history.replaceState(null, "", search ? `/login?${search}` : "/login");
  };

  // Handle URL parameters for verification status
  useEffect(() => {
    const verified = searchParams.get("verified");
    const errorParam = searchParams.get("error");

    if (verified === "true") {
      setSuccess("Your account is ready. Sign in with your password.");
    } else if (errorParam === "missing-token") {
      setError("Verification link is invalid. Please try again.");
    } else if (errorParam === "invalid-token") {
      setError("Verification link is invalid or has already been used.");
    } else if (errorParam === "token-expired") {
      setError("Verification link has expired. Please request a new one.");
      setShowResendVerification(true);
      focusNextRef.current = { field: "message" };
    } else if (errorParam === "account-deleting") {
      setError(ACCOUNT_DELETING);
    } else if (errorParam === "verification-failed") {
      setError("Verification failed. Please try again.");
    }
  }, [searchParams]);

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setError(null);
    setShowResendVerification(false);
    try {
      if (invite) {
        // Best-effort: sign-in must proceed even if the invite cookie cannot be set.
        try {
          await stashInviteForOAuth(invite);
        } catch {
          // ignore
        }
      }
      await signIn("google", { callbackUrl: returnTo });
    } catch (err) {
      setError("Failed to sign in with Google");
      setGoogleLoading(false);
    }
  };

  const validateForm = (): boolean => {
    const errors: ValidationErrors = {};

    // Email validation
    if (!formData.email.trim()) {
      errors.email = "Email is required";
    } else if (!isEmailAddress(formData.email)) {
      errors.email = "Please enter a valid email address";
    }

    // Password validation
    if (isLogin) {
      if (!formData.password) {
        errors.password = "Password is required";
      } else if (formData.password.length < 6) {
        errors.password = "Password must be at least 6 characters";
      }
    }

    setValidationErrors(errors);
    if (errors.email) focusNextRef.current = { field: "email" };
    else if (errors.password) focusNextRef.current = { field: "password" };
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    setShowResendVerification(false);
    setResendLoading(false);
    const attempt = ++attemptRef.current;

    if (!validateForm()) {
      return;
    }

    setLoading(true);

    if (isLogin) {
      // Login
      const result = await signIn("credentials", {
        email: formData.email,
        password: formData.password,
        redirect: false,
      }).catch(() => undefined);

      // No result means the server was not reached.
      if (!result || result.error) {
        if (attempt !== attemptRef.current) return;
        focusNextRef.current = { field: "submit" };
        if (!result) {
          setError(UNREACHABLE);
        } else if (result.code === "email_not_verified") {
          setError(CONFIRM_FIRST);
          setShowResendVerification(true);
          focusNextRef.current = { field: "message" };
        } else if (result.code === "account_deleting") {
          setError(ACCOUNT_DELETING);
        } else if (result.code === "too_many_attempts") {
          setError(TOO_MANY_ATTEMPTS);
          focusNextRef.current = { field: "message" };
        } else {
          setError("Invalid email or password");
          focusNextRef.current = { field: "password", select: true };
        }
        setLoading(false);
      } else {
        if (invite) {
          try {
            await redeemInviteAction(invite);
          } catch {
            // A failed redeem must never block login.
          }
        }
        router.push(returnTo);
        router.refresh();
      }
    } else {
      // Register
      const formDataObj = new FormData();
      formDataObj.append("email", formData.email);
      formDataObj.append("name", formData.name);
      if (invite) formDataObj.append("invite", invite);

      const result = await registerUser(formDataObj).catch(() => null);
      // The user left the form in the meantime.
      if (attempt !== attemptRef.current) return;
      if (result?.success) {
        setInbox({ email: formData.email.trim(), emailSent: result.emailSent });
      } else {
        setError(result ? result.error || SIGNUP_FAILED : UNREACHABLE);
        focusNextRef.current = { field: "submit" };
      }
      setLoading(false);
    }
  };

  const handleResend = async () => {
    const attempt = attemptRef.current;
    setResendLoading(true);
    const result = await resendVerificationEmail(formData.email).catch(() => null);
    if (attempt !== attemptRef.current) return;
    setResendLoading(false);
    focusNextRef.current = { field: "message" };
    if (result?.success) {
      setError(null);
      setShowResendVerification(false);
      setSuccess(result.message);
    } else {
      setError(result ? result.error || TRY_AGAIN : UNREACHABLE);
    }
  };

  const handleInputChange = (field: keyof typeof formData, value: string) => {
    setFormData({ ...formData, [field]: value });
    // Clear validation error for this field when user starts typing
    if (validationErrors[field]) {
      setValidationErrors({ ...validationErrors, [field]: undefined });
    }
  };

  if (inbox) {
    return (
      <InboxScreen
        email={inbox.email}
        emailSent={inbox.emailSent}
        onUseDifferentEmail={() => {
          setInbox(null);
          focusNextRef.current = { field: "email", select: true };
        }}
        onSignIn={() => {
          showForm("signin");
          setFormData({ ...EMPTY_FORM, email: inbox.email });
          replaceUrlMode("signin");
          focusNextRef.current = { field: "password" };
        }}
      />
    );
  }

  return (
    <div className="max-w-md w-full space-y-8">
      <div>
        <h1 className="mt-6 text-center text-3xl font-extrabold text-gray-900 dark:text-white">
          {isLogin ? "Sign in to your account" : "Create a new account"}
        </h1>
        <p className="mt-2 text-center text-sm text-gray-600 dark:text-gray-400">
          {isLogin ? "Or " : "Already have an account? "}
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              const next = isLogin ? "signup" : "signin";
              showForm(next);
              replaceUrlMode(next);
            }}
            className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLogin ? "create a new account" : "sign in"}
          </button>
        </p>
      </div>

      {invite && (
        <div role="note" className="rounded-lg bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 p-4 text-sm font-medium text-blue-800 dark:text-blue-200">
          You&apos;ve been invited to denotes. Sign up or log in to connect.
        </div>
      )}

      {success && (
        <div ref={messageRef} tabIndex={-1} className={FOCUSED_MESSAGE}>
          <MessageBox tone="success" role="status" text={success} />
        </div>
      )}

      {/* A message with a link or button takes focus, so it is not an alert as well. */}
      {error && (
        <div ref={messageRef} tabIndex={-1} className={FOCUSED_MESSAGE}>
          <MessageBox
            tone="error"
            role={error === TOO_MANY_ATTEMPTS || showResendVerification ? undefined : "alert"}
            text={error}
          >
            {showResendVerification && formData.email && (
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resendLoading}
                  className="text-sm font-medium text-red-700 dark:text-red-300 hover:text-red-800 dark:hover:text-red-200 underline underline-offset-2 disabled:opacity-50"
                >
                  {resendLoading ? "Sending..." : "Send a new link"}
                </button>
              </div>
            )}
          </MessageBox>
        </div>
      )}

      <form className="mt-8 space-y-6" onSubmit={handleSubmit} noValidate>
        <div className="space-y-4">
          {/* Name Field (Registration only) */}
          {!isLogin && (
            <div>
              <label htmlFor="name" className={LABEL}>
                Full Name <span className="text-gray-400">(Optional)</span>
              </label>
              <input
                id="name"
                name="name"
                type="text"
                autoComplete="name"
                value={formData.name}
                onChange={(e) => handleInputChange("name", e.target.value)}
                className={fieldClass()}
                placeholder="Enter your full name"
              />
            </div>
          )}

          {/* Email Field */}
          <div>
            <label htmlFor="email" className={LABEL}>
              Email address <span className="text-red-500">*</span>
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              ref={emailRef}
              aria-invalid={Boolean(validationErrors.email)}
              aria-describedby={
                [validationErrors.email && "email-error", !isLogin && "email-hint"].filter(Boolean).join(" ") || undefined
              }
              value={formData.email}
              onChange={(e) => handleInputChange("email", e.target.value)}
              className={fieldClass(Boolean(validationErrors.email))}
              placeholder="Enter your email"
            />
            {validationErrors.email && (
              <FieldError id="email-error">{validationErrors.email}</FieldError>
            )}
            {!isLogin && (
              <FieldHint id="email-hint">
                We&apos;ll email you a link. Open it to confirm your address and choose a password.
              </FieldHint>
            )}
          </div>

          {/* Password Field (Sign-in only) */}
          {isLogin && (
            <div>
              <label htmlFor="password" className={LABEL}>
                Password <span className="text-red-500">*</span>
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                ref={passwordRef}
                aria-invalid={Boolean(validationErrors.password)}
                aria-describedby={validationErrors.password ? "password-error" : undefined}
                value={formData.password}
                onChange={(e) => handleInputChange("password", e.target.value)}
                className={fieldClass(Boolean(validationErrors.password))}
                placeholder="Enter your password"
              />
              {validationErrors.password && (
                <FieldError id="password-error">{validationErrors.password}</FieldError>
              )}
            </div>
          )}
        </div>

        {isLogin && (
          <div className="flex items-center justify-end">
            <div className="text-sm">
              <Link
                href="/forgot-password"
                className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400"
              >
                Forgot password?
              </Link>
            </div>
          </div>
        )}

        <div>
          <button
            ref={submitRef}
            type="submit"
            disabled={submitting}
            className={PRIMARY_BUTTON}
          >
            {loading ? <Busy>Please wait...</Busy> : isLogin ? "Sign in" : "Create account"}
          </button>
        </div>

        {/* Divider */}
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-gray-300 dark:border-gray-600"></div>
          </div>
          <div className="relative flex justify-center text-sm">
            <span className="px-4 bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-black dark:to-gray-900 text-gray-500 dark:text-gray-400">
              Or continue with
            </span>
          </div>
        </div>

        {/* Google Sign In */}
        <div>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={submitting}
            className={OUTLINE_BUTTON}
          >
            {googleLoading ? (
              <Spinner className="h-5 w-5" />
            ) : (
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            )}
            <span>{googleLoading ? "Connecting..." : `${isLogin ? "Sign in" : "Sign up"} with Google`}</span>
          </button>
          {!isLogin && (
            <PrivacyLink
              variant="form"
              className="mx-auto mt-2 flex min-h-11 w-fit items-center text-center text-sm text-blue-700 dark:text-blue-300 mono:text-black underline"
            />
          )}
        </div>
      </form>
    </div>
  );
}

function LoginFormFallback() {
  return (
    <div className="max-w-md w-full space-y-8">
      <div className="animate-pulse">
        <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded w-3/4 mx-auto mb-4"></div>
        <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/2 mx-auto"></div>
      </div>
      <div className="space-y-4 mt-8">
        <div className="animate-pulse">
          <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/4 mb-2"></div>
          <div className="h-12 bg-gray-200 dark:bg-gray-700 rounded"></div>
        </div>
        <div className="animate-pulse">
          <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-1/4 mb-2"></div>
          <div className="h-12 bg-gray-200 dark:bg-gray-700 rounded"></div>
        </div>
        <div className="animate-pulse">
          <div className="h-12 bg-gray-200 dark:bg-gray-700 rounded"></div>
        </div>
      </div>
    </div>
  );
}

function LoginContent() {
  const { status } = useSession();
  const router = useRouter();
  const returnTo = safeReturnPath(useSearchParams().get(RETURN_PARAM));
  const [submitting, setSubmitting] = useState(false);

  // signIn(..., { redirect: false }) flips status to authenticated before the invite
  // is redeemed and the form moves on, so never redirect mid-submit.
  useEffect(() => {
    if (status === "authenticated" && !submitting) {
      router.replace(returnTo);
    }
  }, [status, submitting, router, returnTo]);

  if (status === "loading" || (status === "authenticated" && !submitting)) {
    return <AuthLoader />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-black dark:to-gray-900 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <Suspense fallback={<LoginFormFallback />}>
        <LoginForm onSubmittingChange={setSubmitting} />
      </Suspense>
    </div>
  );
}

export default function LoginPage() {
  return (
    <>
      <Navigation />
      {/* The search parameters are only known in the browser, so the build needs a boundary here. */}
      <Suspense fallback={<AuthLoader />}>
        <LoginContent />
      </Suspense>
    </>
  );
}
