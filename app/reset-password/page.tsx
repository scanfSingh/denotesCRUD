"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { checkResetLink } from "../account-link-actions";
import Navigation from "../components/Navigation";
import { LinkCheckFailed, LinkLoading, ScreenHeading } from "../components/auth/LinkCheck";
import { useLinkToken } from "../components/auth/useLinkToken";
import { PRIMARY_BUTTON, TEXT_BUTTON } from "../login/InboxScreen";
import NewPasswordForm from "./NewPasswordForm";

type View = "loading" | "ready" | "invalid" | "failed" | "unreachable" | "saved";

const BODY = "text-center text-sm text-gray-700 dark:text-gray-300";

function LinkUnusable({ heading, body }: { heading: string; body: string }) {
  return (
    <div className="max-w-md w-full space-y-6">
      <ScreenHeading>{heading}</ScreenHeading>
      <p className={BODY}>{body}</p>
      <Link href="/forgot-password" className={PRIMARY_BUTTON}>
        Request a new link
      </Link>
      <div className="text-center">
        <Link href="/login" className={TEXT_BUTTON}>
          Sign in
        </Link>
      </div>
    </div>
  );
}

function ResetPassword() {
  const token = useLinkToken();
  const [view, setView] = useState<View>("loading");
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!token) return;
    let current = true;
    checkResetLink(token)
      .catch(() => null)
      .then((check) => {
        if (current) setView(check ? check.status : "unreachable");
      });
    return () => {
      current = false;
    };
  }, [token, round]);

  if (!token) {
    return (
      <LinkUnusable
        heading="Open the link from your email again"
        body="This page only works when it's opened from the link in your email. If you can't find it, ask for a new one."
      />
    );
  }

  switch (view) {
    case "loading":
      return <LinkLoading />;
    case "failed":
    case "unreachable":
      return (
        <LinkCheckFailed
          unreachable={view === "unreachable"}
          onRetry={() => {
            setView("loading");
            setRound(round + 1);
          }}
        />
      );
    case "invalid":
      return (
        <LinkUnusable
          heading="This link is no longer valid"
          body="It may have expired or been used. If you've already saved a new password, sign in."
        />
      );
    case "ready":
      return (
        <NewPasswordForm token={token} onSaved={() => setView("saved")} onInvalid={() => setView("invalid")} />
      );
    case "saved":
      return (
        <div className="max-w-md w-full space-y-6">
          <ScreenHeading>Your password is saved</ScreenHeading>
          <p className={BODY}>You can sign in with it now.</p>
          <Link href="/login" className={PRIMARY_BUTTON}>
            Sign in
          </Link>
        </div>
      );
  }
}

export default function ResetPasswordPage() {
  return (
    <>
      <Navigation />
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-gray-900 dark:to-gray-800 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
        {/* The token is only known in the browser, so the build needs a boundary here. */}
        <Suspense fallback={<LinkLoading />}>
          <ResetPassword />
        </Suspense>
      </div>
    </>
  );
}
