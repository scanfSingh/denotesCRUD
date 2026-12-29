"use client";

import { forwardRef, useRef, useState } from "react";
import { setUserAdmin, type AdminUser } from "@/app/actions";
import { formatJoined, initials, isVerified } from "@/lib/admin/users";
import ConfirmDialog from "./ConfirmDialog";
import { BTN_DANGER_OUTLINE, BTN_OUTLINE, BTN_PRIMARY, FOCUS } from "./ui";

interface UserDetailsPanelProps {
  user: AdminUser;
  currentUserId: string | null;
  adminCount: number;
  onClose: () => void;
  /** Called with a short message after a successful role change. */
  onRoleChanged: (message: string) => void;
}

function lastLogin(d: Date | string | undefined): string {
  return d && !Number.isNaN(new Date(d).getTime()) ? formatJoined(d) : "Not recorded";
}

function signInMethod(provider: string | undefined): string {
  return provider === "google" ? "Google" : "Email and password";
}

/** Why removing admin is blocked for this user, or null when allowed. Mirrors setUserAdmin. */
export function removeBlockedReason(user: AdminUser, currentUserId: string | null, adminCount: number): string | null {
  if (!user.isAdmin) return null;
  if (user.isEnvAdmin) {
    return "This user is an admin through the ADMIN_EMAIL setting and can't be changed here.";
  }
  if (currentUserId && user._id === currentUserId) {
    return "You can't remove your own admin access. Ask another admin.";
  }
  if (adminCount <= 1) return "You can't remove the last admin.";
  return null;
}

const UserDetailsPanel = forwardRef<HTMLHeadingElement, UserDetailsPanelProps>(function UserDetailsPanel(
  { user, currentUserId, adminCount, onClose, onRoleChanged },
  headingRef
) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  const makeAdmin = !user.isAdmin;
  const blocked = removeBlockedReason(user, currentUserId, adminCount);

  const confirm = async () => {
    setPending(true);
    setError(null);
    try {
      const res = await setUserAdmin(user._id, makeAdmin);
      if (res.success) {
        onRoleChanged(makeAdmin ? `${user.name} is now an admin.` : `${user.name} is no longer an admin.`);
      } else {
        setError(res.error ?? "Failed to update admin status");
      }
    } catch {
      setError("Failed to update admin status");
    } finally {
      setPending(false);
      setDialogOpen(false);
    }
  };

  const rows: [string, string][] = [
    ["Name", user.name],
    ["Email", user.email],
    ["Status", isVerified(user) ? "Verified" : "Unverified"],
    ["Role", user.isAdmin ? (user.isEnvAdmin ? "Admin (ADMIN_EMAIL setting)" : "Admin") : "Member"],
    ["Sign-in method", signInMethod(user.provider)],
    ["Joined", formatJoined(user.createdAt)],
    ["Last login", lastLogin(user.lastLoginAt)],
    ["Topics", String(user.topicsCount ?? 0)],
    ["Notes", String(user.notesCount ?? 0)],
    ["Tasks", String(user.tasksCount ?? 0)],
  ];

  return (
    <section
      id="user-details"
      aria-labelledby="user-details-heading"
      className="flex flex-col gap-4 rounded-xl border border-indigo-900 bg-slate-900 p-4"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 flex-none items-center justify-center rounded-lg bg-indigo-900 text-sm font-bold text-indigo-100"
        >
          {initials(user.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h2
            id="user-details-heading"
            ref={headingRef}
            tabIndex={-1}
            className="truncate text-base font-bold outline-none"
          >
            {user.name}
          </h2>
          <p className="truncate text-sm text-slate-300">{user.email}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className={`${BTN_OUTLINE} min-w-11 px-0`}>
          <span aria-hidden="true">x</span>
        </button>
      </div>

      <dl className="flex flex-col gap-2 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="text-slate-300">{k}</dt>
            <dd className="m-0 min-w-0 break-words text-right">{v}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-2 border-t border-slate-800 pt-4">
        <p className="text-sm font-semibold">Admin access</p>
        <p className="text-sm leading-relaxed text-slate-300">
          Admins can see full emails, change feature flags and reset the knowledge base.
        </p>
        <button
          type="button"
          ref={openerRef}
          disabled={blocked !== null}
          aria-describedby={blocked ? "admin-blocked-reason" : undefined}
          onClick={() => setDialogOpen(true)}
          className={`self-start ${makeAdmin ? BTN_PRIMARY : BTN_DANGER_OUTLINE} ${FOCUS}`}
        >
          {makeAdmin ? "Make admin..." : "Remove admin..."}
        </button>
        {blocked ? (
          <p id="admin-blocked-reason" className="text-sm text-slate-300">
            {blocked}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        ) : null}
      </div>

      <ConfirmDialog
        open={dialogOpen}
        title={makeAdmin ? "Make admin?" : "Remove admin?"}
        description={
          makeAdmin
            ? `Give ${user.name} admin access? Admins can see every user's full email, change feature flags and reset the knowledge base.`
            : `Remove admin access from ${user.name}? They will lose access to this console immediately.`
        }
        confirmLabel={makeAdmin ? "Make admin" : "Remove admin"}
        tone={makeAdmin ? "default" : "danger"}
        pending={pending}
        onConfirm={confirm}
        onCancel={() => setDialogOpen(false)}
        returnFocusRef={openerRef}
      />
    </section>
  );
});

export default UserDetailsPanel;
