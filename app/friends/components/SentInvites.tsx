"use client";

import { useCallback, useEffect, useState } from "react";
import MaskedEmail from "../../components/MaskedEmail";
import { listMyInvites, regenerateInviteLink, revokeInvite } from "../../invite-actions";
import type { InviteView } from "@/lib/invites/types";

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  active: "Pending",
  accepted: "Accepted",
  expired: "Expired",
  revoked: "Revoked",
};

export default function SentInvites() {
  const [invites, setInvites] = useState<InviteView[]>([]);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    try {
      setInvites(await listMyInvites());
    } catch {
      setInvites([]);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleRevoke = async (id: string) => {
    setMessage("");
    const result = await revokeInvite(id);
    setMessage(result.success ? "Invite revoked." : result.error);
    await load();
  };

  const handleRegenerate = async () => {
    setMessage("");
    const result = await regenerateInviteLink();
    setMessage(result.success ? "New invite link created. The old one no longer works." : result.error);
    await load();
  };

  if (invites.length === 0) return null;

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6">
      <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-4">Sent invites</h2>
      <ul className="space-y-3">
        {invites.map((invite) => {
          const live = invite.status === "pending" || invite.status === "active";
          return (
            <li
              key={invite._id}
              className="flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-700 rounded-lg"
            >
              <div className="flex-1">
                <p className="font-medium text-gray-900 dark:text-white">
                  {invite.type === "email" ? (
                    <>
                      Email invite: <MaskedEmail masked={invite.maskedEmail ?? ""} />
                    </>
                  ) : (
                    "Invite link"
                  )}
                </p>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Status: {STATUS_LABEL[invite.status] ?? invite.status} - expires{" "}
                  {new Date(invite.expiresAt).toLocaleDateString()}
                  {invite.type === "link" && ` - ${invite.uses ?? 0} of ${invite.cap ?? 0} uses`}
                </p>
              </div>
              {live && (
                <div className="flex gap-2">
                  {invite.type === "link" && (
                    <button
                      type="button"
                      onClick={handleRegenerate}
                      className="px-4 py-2 bg-gray-200 hover:bg-gray-300 dark:bg-gray-600 dark:hover:bg-gray-500 text-gray-900 dark:text-white font-medium rounded-lg text-sm"
                    >
                      Regenerate
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRevoke(invite._id)}
                    className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white font-medium rounded-lg text-sm"
                  >
                    Revoke
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div role="status" aria-live="polite" className="mt-3 text-sm text-gray-700 dark:text-gray-300">
        {message}
      </div>
    </div>
  );
}
