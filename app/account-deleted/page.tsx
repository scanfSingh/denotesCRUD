import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import PrivacyLink from "@/app/components/PrivacyLink";
import FocusedHeading from "./FocusedHeading";

export const metadata: Metadata = {
  title: "Account closed",
  robots: { index: false, follow: false },
};

const RETRY = "We'll try again automatically, usually within a day.";

/** Public and ungated: it uses only the state in the address and shows no personal data. */
export default async function AccountDeletedPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string | string[] }>;
}) {
  const { state } = await searchParams;
  if (state !== "done" && state !== "pending" && state !== "unfinished") redirect("/");

  // Without scheduled jobs nothing retries by itself.
  const scheduled = Boolean(process.env.CRON_SECRET);
  const content = {
    done: {
      title: "Your account was deleted",
      body: [
        "Copies in our providers' backups and logs, and emails already sent, are not removed at once.",
        "You can sign up again with the same address. You'll start with an empty account.",
      ],
    },
    pending: {
      title: "Your account is closed",
      body: [
        "Your account can't be used any more. One part isn't deleted yet: copies held by an outside service.",
        scheduled ? RETRY : "Contact the person who runs this site to finish it.",
      ],
    },
    unfinished: {
      title: "Your account is closed",
      body: [
        "Deletion isn't finished yet. Your account can't be used, and your report card and shared links no longer work.",
        scheduled ? RETRY : "To finish it, try signing in with your old details.",
      ],
    },
  }[state];

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 dark:from-black dark:to-gray-900 mono:from-white mono:to-gray-100 flex items-center justify-center py-12 px-4">
      <div className="max-w-md w-full bg-white dark:bg-gray-800 mono:bg-white mono:border mono:border-black rounded-lg shadow-lg p-8 text-center">
        <FocusedHeading>{content.title}</FocusedHeading>
        <div className="mt-4 space-y-3 text-gray-700 dark:text-gray-300 mono:text-black">
          {content.body.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <Link
          href="/"
          className="mt-4 inline-flex min-h-11 items-center font-medium underline text-blue-700 dark:text-blue-300 mono:text-black"
        >
          Go to the home page
        </Link>
        <PrivacyLink
          variant="footer"
          className="mt-4 ml-4 inline-flex min-h-11 items-center font-medium underline text-blue-700 dark:text-blue-300 mono:text-black"
        />
      </div>
    </div>
  );
}
