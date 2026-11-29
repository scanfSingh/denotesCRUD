import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getInviteLanding } from "@/lib/invites/landing";
import { INVALID_INVITE_MESSAGE } from "@/lib/invites/types";
import InviteAccept from "./InviteAccept";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Invitation - Denotes",
    robots: { index: false, follow: false },
    other: { referrer: "no-referrer" },
  };
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const landing = await getInviteLanding(token);

  let signedIn = false;
  if (landing.valid) {
    try {
      const session = await auth();
      signedIn = Boolean(session?.user?.id);
    } catch {
      signedIn = false;
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-black dark:to-gray-900 flex items-center justify-center py-12 px-4">
      <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 text-center">
        {landing.valid ? (
          <>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
              {landing.inviterName} invited you to denotes
            </h1>
            {signedIn ? (
              <InviteAccept token={token} />
            ) : (
              <div className="flex flex-col gap-3">
                <Link
                  href={`/login?invite=${encodeURIComponent(token)}&mode=signup`}
                  className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg"
                >
                  Create account
                </Link>
                <Link
                  href={`/login?invite=${encodeURIComponent(token)}`}
                  className="px-6 py-3 border border-gray-300 dark:border-gray-600 text-gray-900 dark:text-white font-medium rounded-lg"
                >
                  Sign in
                </Link>
              </div>
            )}
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">{INVALID_INVITE_MESSAGE}</h1>
            <Link href="/login" className="text-blue-600 dark:text-blue-400 font-medium">
              Go to sign in
            </Link>
          </>
        )}
      </div>
    </div>
  );
}
