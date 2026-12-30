"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { FOCUS } from "./ui";

interface AdminSidebarProps {
  userCount: number;
  changedFlags: number;
}

const ICON = {
  width: 17,
  height: 17,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  "aria-hidden": true,
};

const ICONS: Record<string, ReactNode> = {
  overview: (
    <svg {...ICON}>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </svg>
  ),
  users: (
    <svg {...ICON}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6" />
      <path d="M16 4.5a3.5 3.5 0 010 7M18 14.5c2 .8 3.5 2.8 3.5 5.5" />
    </svg>
  ),
  flags: (
    <svg {...ICON}>
      <rect x="2" y="7" width="20" height="10" rx="3" />
      <rect x="13" y="9.5" width="6" height="5" rx="1" />
    </svg>
  ),
  aiSpend: (
    <svg {...ICON}>
      <circle cx="12" cy="12" r="9" />
      <path d="M14.5 9.2C14.1 8.4 13.1 8 12 8c-1.4 0-2.5.8-2.5 1.9 0 2.6 5 1.3 5 3.9 0 1.1-1.1 1.9-2.5 1.9-1.1 0-2.1-.4-2.5-1.2M12 6v2M12 16v2" />
    </svg>
  ),
  announcements: (
    <svg {...ICON}>
      <path d="M3 10v4a1 1 0 001 1h3l8 4V5L7 9H4a1 1 0 00-1 1z" />
      <path d="M18.5 9a4 4 0 010 6" />
    </svg>
  ),
  privacy: (
    <svg {...ICON}>
      <path d="M12 3l8 3v6c0 4.5-3.4 7.8-8 9-4.6-1.2-8-4.5-8-9V6z" />
    </svg>
  ),
  knowledge: (
    <svg {...ICON}>
      <ellipse cx="12" cy="5.5" rx="8" ry="3" />
      <path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </svg>
  ),
};

/** Sidebar links. A div with role=navigation, because the mono theme forces a white background on the nav tag. */
export default function AdminSidebar({ userCount, changedFlags }: AdminSidebarProps) {
  const pathname = usePathname() ?? "";

  const items = [
    { href: "/admin", label: "Overview", icon: ICONS.overview, exact: true, badge: null as string | null, badgeTone: "" },
    { href: "/admin/users", label: "Users", icon: ICONS.users, exact: false, badge: String(userCount), badgeTone: "text-slate-300" },
    {
      href: "/admin/flags",
      label: "Feature flags",
      icon: ICONS.flags,
      exact: false,
      badge: changedFlags > 0 ? `${changedFlags} changed` : null,
      badgeTone: "text-amber-200",
    },
    { href: "/admin/knowledge", label: "Knowledge base", icon: ICONS.knowledge, exact: false, badge: null, badgeTone: "" },
    { href: "/admin/ai-spend", label: "AI spend", icon: ICONS.aiSpend, exact: false, badge: null, badgeTone: "" },
    { href: "/admin/announcements", label: "Announcements", icon: ICONS.announcements, exact: false, badge: null, badgeTone: "" },
    { href: "/admin/privacy", label: "Privacy page", icon: ICONS.privacy, exact: false, badge: null, badgeTone: "" },
  ];

  return (
    <div
      role="navigation"
      aria-label="Admin sections"
      className="flex flex-row flex-wrap gap-1 border-b border-slate-800 p-3 md:w-60 md:flex-none md:flex-col md:border-b-0 md:border-r md:p-4"
    >
      {items.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-11 items-center gap-2.5 rounded-lg px-3 text-sm ${FOCUS} ${
              active ? "bg-indigo-950 font-semibold text-white" : "text-slate-300 hover:bg-slate-900"
            }`}
          >
            {item.icon}
            <span className="flex-1">{item.label}</span>
            {item.badge ? <span className={`text-xs ${item.badgeTone}`}>{item.badge}</span> : null}
          </Link>
        );
      })}
    </div>
  );
}
