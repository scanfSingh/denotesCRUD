"use client";

import { useEffect, useRef, useState } from "react";
import { createEmailInvite, getMyInviteLink } from "../../invite-actions";

const STATUS_MESSAGES: Record<string, string> = {
  sent: "Invite sent. We'll connect you when they join.",
  already_on_denotes_request_sent: "They're already on Denotes. We sent them a friend request.",
  already_friends: "You're already friends.",
  already_pending: "A friend request is already pending.",
};

export default function InvitePanel({ initialEmail = "" }: { initialEmail?: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const manualRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEmail(initialEmail);
  }, [initialEmail]);

  useEffect(() => {
    if (manualUrl && manualRef.current) {
      manualRef.current.focus();
      manualRef.current.select();
    }
  }, [manualUrl]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage("");
    setError("");
    setPending(true);
    try {
      const result = await createEmailInvite(email);
      if (result.success) {
        setMessage(STATUS_MESSAGES[result.status] ?? "Done.");
        setEmail("");
      } else {
        setError(result.error);
      }
    } catch {
      setError("Something went wrong");
    } finally {
      setPending(false);
    }
  };

  const handleCopy = async () => {
    setMessage("");
    setError("");
    setManualUrl(null);
    try {
      const result = await getMyInviteLink();
      if (!result.success) {
        setError(result.error);
        return;
      }
      try {
        if (typeof navigator === "undefined" || !navigator.clipboard) throw new Error("no clipboard");
        await navigator.clipboard.writeText(result.url);
        setMessage("Invite link copied.");
      } catch {
        setManualUrl(result.url);
        setMessage("Copy the invite link from the field below.");
      }
    } catch {
      setError("Something went wrong");
    }
  };

  return (
    <div className="mt-6 p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
      <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-3">Invite them to denotes</h3>
      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label htmlFor="invite-email" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Their email address
          </label>
          <input
            id="invite-email"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg dark:bg-gray-800 dark:border-gray-600 dark:text-white"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={pending}
            className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white font-medium rounded-lg text-sm disabled:opacity-50"
          >
            Send email invite
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="px-4 py-2 bg-gray-200 hover:bg-gray-300 dark:bg-gray-600 dark:hover:bg-gray-500 text-gray-900 dark:text-white font-medium rounded-lg text-sm"
          >
            Copy invite link
          </button>
        </div>
      </form>
      {manualUrl && (
        <div className="mt-3">
          <label htmlFor="invite-link-manual" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Your invite link
          </label>
          <input
            id="invite-link-manual"
            ref={manualRef}
            readOnly
            value={manualUrl}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg dark:bg-gray-800 dark:border-gray-600 dark:text-white text-sm"
          />
        </div>
      )}
      <div role="status" aria-live="polite" className="mt-3 text-sm text-green-700 dark:text-green-300">
        {message}
      </div>
      <div role="alert" className="text-sm text-red-700 dark:text-red-300">
        {error}
      </div>
    </div>
  );
}
