"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { checkConfirmationLink } from "../account-link-actions";
import Navigation from "../components/Navigation";
import { LinkCheckFailed, LinkLoading, ScreenHeading } from "../components/auth/LinkCheck";
import { useLinkToken } from "../components/auth/useLinkToken";
import { TEXT_BUTTON } from "../login/InboxScreen";
import ChoosePasswordForm from "./ChoosePasswordForm";
import NewLinkForm from "./NewLinkForm";

type View =
  | { name: "loading" | "deleting" }
  | { name: "ready"; email: string }
  | { name: "invalid"; email: string }
  | { name: "check-failed"; unreachable: boolean };

function VerifyEmail() {
  const token = useLinkToken();
  const [view, setView] = useState<View>({ name: "loading" });
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!token) return;
    let current = true;
    checkConfirmationLink(token)
      .catch(() => null)
      .then((check) => {
        if (!current) return;
        if (!check || check.status === "failed") setView({ name: "check-failed", unreachable: !check });
        else if (check.status === "ready") setView({ name: "ready", email: check.email });
        else if (check.status === "deleting") setView({ name: "deleting" });
        else setView({ name: "invalid", email: "" });
      });
    return () => {
      current = false;
    };
  }, [token, round]);

  if (!token) {
    return (
      <NewLinkForm
        heading="Open the link from your email again"
        body="This page only works when it's opened from the link in your email. If you can't find it, ask for a new one."
        primary={false}
      />
    );
  }

  switch (view.name) {
    case "loading":
      return <LinkLoading />;
    case "check-failed":
      return (
        <LinkCheckFailed
          unreachable={view.unreachable}
          onRetry={() => {
            setView({ name: "loading" });
            setRound(round + 1);
          }}
        />
      );
    case "deleting":
      return (
        <div className="max-w-md w-full space-y-6 text-center">
          <ScreenHeading>This account is being deleted</ScreenHeading>
          <p className="text-sm text-gray-700 dark:text-gray-300">You can&apos;t use this address yet. Try again later.</p>
          <Link href="/" className={TEXT_BUTTON}>
            Go to the home page
          </Link>
        </div>
      );
    case "invalid":
      return (
        <NewLinkForm
          heading="This link is no longer valid"
          body="It may have expired, been used, or been replaced by a newer one. If you've already chosen a password, sign in."
          initialEmail={view.email}
          primary
        />
      );
    case "ready":
      return (
        <ChoosePasswordForm
          token={token}
          email={view.email}
          onInvalid={() => setView({ name: "invalid", email: view.email })}
          onDeleting={() => setView({ name: "deleting" })}
        />
      );
  }
}

export default function VerifyEmailPage() {
  return (
    <>
      <Navigation />
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-black dark:to-gray-900 flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
        {/* The token is only known in the browser, so the build needs a boundary here. */}
        <Suspense fallback={<LinkLoading />}>
          <VerifyEmail />
        </Suspense>
      </div>
    </>
  );
}
