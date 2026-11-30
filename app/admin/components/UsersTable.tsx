"use client";

import type { MutableRefObject } from "react";
import type { AdminUser } from "@/app/actions";
import { formatJoined, initials, isVerified } from "@/lib/admin/users";
import { FOCUS } from "./ui";

interface UsersTableProps {
  users: AdminUser[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  buttonRefs: MutableRefObject<Map<string, HTMLButtonElement>>;
}

const TH = "px-4 py-3 text-xs font-semibold uppercase tracking-wide text-slate-300";

export default function UsersTable({ users, selectedId, onSelect, buttonRefs }: UsersTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Users</caption>
        <thead>
          <tr className="bg-slate-900 text-left">
            <th scope="col" className={TH}>User</th>
            <th scope="col" className={TH}>Status</th>
            <th scope="col" className={`${TH} text-right`}>Topics</th>
            <th scope="col" className={`${TH} text-right`}>Notes</th>
            <th scope="col" className={`${TH} text-right`}>Tasks</th>
            <th scope="col" className={TH}>Joined</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const selected = u._id === selectedId;
            return (
              <tr key={u._id} className={`border-t border-slate-800 ${selected ? "bg-indigo-950" : ""}`}>
                <td className="px-4 py-1.5">
                  <button
                    type="button"
                    ref={(el) => {
                      if (el) buttonRefs.current.set(u._id, el);
                      else buttonRefs.current.delete(u._id);
                    }}
                    aria-expanded={selected}
                    aria-controls="user-details"
                    onClick={() => onSelect(u._id)}
                    className={`flex min-h-11 w-full items-center gap-2.5 rounded-lg text-left ${FOCUS}`}
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-indigo-900 text-xs font-bold text-indigo-100"
                    >
                      {initials(u.name)}
                    </span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-semibold">
                        {u.name}
                        {selected ? <span className="ml-2 text-xs font-medium text-indigo-300">Selected</span> : null}
                      </span>
                      <span className="truncate text-xs text-slate-300">{u.email}</span>
                    </span>
                  </button>
                </td>
                <td className="px-4 py-1.5">
                  <span className="inline-flex flex-wrap gap-1.5">
                    {isVerified(u) ? (
                      <span className="rounded-md bg-emerald-950 px-2 py-0.5 text-xs text-emerald-300">Verified</span>
                    ) : (
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-300">Unverified</span>
                    )}
                    {u.isAdmin ? (
                      <span className="rounded-md bg-amber-950 px-2 py-0.5 text-xs text-amber-200">Admin</span>
                    ) : null}
                  </span>
                </td>
                <td className="px-4 py-1.5 text-right tabular-nums">{u.topicsCount ?? 0}</td>
                <td className="px-4 py-1.5 text-right tabular-nums">{u.notesCount ?? 0}</td>
                <td className="px-4 py-1.5 text-right tabular-nums">{u.tasksCount ?? 0}</td>
                <td className="whitespace-nowrap px-4 py-1.5 text-slate-300">
                  {formatJoined(u.createdAt)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
