"use client";

import { useState } from "react";
import { redeemInviteAction } from "../../invite-actions";

const MESSAGES: Record<string, string> = {
  sent: "Friend request sent.",
  already_friends: "You're already friends.",
  already_pending: "A friend request is already pending.",
  self: "This is your own invite.",
  already_redeemed: "You've already used this invite.",
};

export default function InviteAccept({ token }: { token: string }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [done, setDone] = useState(false);

  const handleClick = async () => {
    setPending(true);
    setMessage("");
    try {
      const result = await redeemInviteAction(token);
      if (result.success) {
        setMessage(MESSAGES[result.outcome] ?? "Done.");
        setDone(true);
      } else {
        setMessage(result.error);
      }
    } catch {
      setMessage("Something went wrong");
    } finally {
      setPending(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={handleClick}
        disabled={pending || done}
        className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-lg disabled:opacity-50"
      >
        Send friend request
      </button>
      <div role="status" aria-live="polite" className="mt-3 text-sm text-gray-700 dark:text-gray-300">
        {message}
      </div>
    </div>
  );
}
