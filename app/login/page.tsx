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
import PrivacyLink from "@/app/components/PrivacyLink";
import InboxScreen, {
  MessageBox,
  OUTLINE_BUTTON,
  PRIMARY_BUTTON,
  RESEND_FAILED,
  Spinner,
  UNREACHABLE,
} from "./InboxScreen";

// Mirrors INVITE_TOKEN_RE in lib/invites/token.ts (that module is server-only: it uses node crypto).
const INVITE_PARAM_RE = /^[A-Za-z0-9_-]{43}$/;

const SIGNUP_FAILED = "Something went wrong and we couldn't sign you up. Please try again.";
const EMPTY_FORM = { email: "", password: "", name: "" };
const ACCOUNT_DELETING =
  "This account is still being deleted. You can't sign in with this address yet. Try again later.";
const TOO_MANY_ATTEMPTS = (
  <>
    Too many sign-in attempts. Wait 15 minutes,{" "}
    <Link href="/forgot-password" className="underline underline-offset-2">
      reset your password
    </Link>
    , or continue with Google.
  </>
);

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
      setSuccess("Email verified successfully! You can now log in.");
    } else if (errorParam === "missing-token") {
      setError("Verification link is invalid. Please try again.");
    } else if (errorParam === "invalid-token") {
      setError("Verification link is invalid or has already been used.");
    } else if (errorParam === "token-expired") {
      setError("Verification link has expired. Please request a new one.");
      setShowResendVerification(true);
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

  const validateEmail = (email: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  };

  const validateForm = (): boolean => {
    const errors: ValidationErrors = {};

    // Email validation
    if (!formData.email.trim()) {
      errors.email = "Email is required";
    } else if (!validateEmail(formData.email)) {
      errors.email = "Please enter a valid email address";
    }

    // Password validation
    if (!formData.password) {
      errors.password = "Password is required";
    } else if (formData.password.length < 6) {
      errors.password = "Password must be at least 6 characters";
    }

    // Registration-specific validation
    if (!isLogin) {
      if (formData.password.length < 8) {
        errors.password = "Password must be at least 8 characters";
      } else if (!/[A-Z]/.test(formData.password)) {
        errors.password = "Password must contain at least one uppercase letter";
      } else if (!/[0-9]/.test(formData.password)) {
        errors.password = "Password must contain at least one number";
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
          setError("Please verify your email first");
          setShowResendVerification(true);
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
      formDataObj.append("password", formData.password);
      formDataObj.append("name", formData.name);
      if (invite) formDataObj.append("invite", invite);

      const result = await registerUser(formDataObj).catch(() => null);
      // The user left the form in the meantime.
      if (attempt !== attemptRef.current) return;
      if (result?.success) {
        setInbox({ email: formData.email.trim(), emailSent: result.emailSent });
        setFormData((prev) => ({ ...prev, password: "" }));
      } else {
        setError(result ? result.error || SIGNUP_FAILED : UNREACHABLE);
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
    if (result?.success) {
      setError(null);
      setShowResendVerification(false);
      setSuccess(result.message);
    } else {
      setError(result ? result.error || RESEND_FAILED : UNREACHABLE);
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

      {success && <MessageBox tone="success" role="status" text={success} />}

      {error === TOO_MANY_ATTEMPTS && (
        <div
          ref={messageRef}
          tabIndex={-1}
          className="rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <MessageBox tone="error" text={error} />
        </div>
      )}

      {error && error !== TOO_MANY_ATTEMPTS && (
        <MessageBox tone="error" role="alert" text={error}>
          {showResendVerification && formData.email && (
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={handleResend}
                disabled={resendLoading}
                className="text-sm font-medium text-red-700 dark:text-red-300 hover:text-red-800 dark:hover:text-red-200 underline underline-offset-2 disabled:opacity-50"
              >
                {resendLoading ? "Sending..." : "Resend verification email"}
              </button>
            </div>
          )}
        </MessageBox>
      )}

      <form className="mt-8 space-y-6" onSubmit={handleSubmit} noValidate>
        <div className="space-y-4">
          {/* Name Field (Registration only) */}
          {!isLogin && (
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Full Name <span className="text-gray-400">(Optional)</span>
              </label>
              <input
                id="name"
                name="name"
                type="text"
                value={formData.name}
                onChange={(e) => handleInputChange("name", e.target.value)}
                className="appearance-none relative block w-full px-4 py-3 border border-gray-300 dark:border-gray-600 placeholder-gray-500 text-gray-900 dark:text-white bg-white dark:bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all sm:text-sm"
                placeholder="Enter your full name"
              />
            </div>
          )}

          {/* Email Field */}
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Email address <span className="text-red-500">*</span>
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              ref={emailRef}
              aria-invalid={Boolean(validationErrors.email)}
              aria-describedby={validationErrors.email ? "email-error" : undefined}
              value={formData.email}
              onChange={(e) => handleInputChange("email", e.target.value)}
              className={`appearance-none relative block w-full px-4 py-3 border placeholder-gray-500 text-gray-900 dark:text-white bg-white dark:bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all sm:text-sm ${
                validationErrors.email
                  ? "border-red-500 dark:border-red-500"
                  : "border-gray-300 dark:border-gray-600"
              }`}
              placeholder="Enter your email"
            />
            {validationErrors.email && (
              <p id="email-error" className="mt-1 text-sm text-red-600 dark:text-red-400 flex items-center gap-1">
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
                {validationErrors.email}
              </p>
            )}
          </div>

          {/* Password Field */}
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Password <span className="text-red-500">*</span>
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete={isLogin ? "current-password" : "new-password"}
              ref={passwordRef}
              aria-invalid={Boolean(validationErrors.password)}
              aria-describedby={validationErrors.password ? "password-error" : isLogin ? undefined : "password-hint"}
              value={formData.password}
              onChange={(e) => handleInputChange("password", e.target.value)}
              className={`appearance-none relative block w-full px-4 py-3 border placeholder-gray-500 text-gray-900 dark:text-white bg-white dark:bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all sm:text-sm ${
                validationErrors.password
                  ? "border-red-500 dark:border-red-500"
                  : "border-gray-300 dark:border-gray-600"
              }`}
              placeholder={isLogin ? "Enter your password" : "Create a strong password"}
            />
            {validationErrors.password && (
              <p id="password-error" className="mt-1 text-sm text-red-600 dark:text-red-400 flex items-center gap-1">
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                </svg>
                {validationErrors.password}
              </p>
            )}
            {!isLogin && !validationErrors.password && (
              <p id="password-hint" className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Must be at least 8 characters with one uppercase letter and one number
              </p>
            )}
          </div>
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
            {loading ? (
              <span className="flex items-center gap-2">
                <Spinner className="h-4 w-4" />
                Please wait...
              </span>
            ) : isLogin ? (
              "Sign in"
            ) : (
              "Create account"
            )}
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
