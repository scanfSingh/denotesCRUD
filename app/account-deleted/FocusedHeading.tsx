"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** The page heading, focused on load so a screen reader starts at the result. */
export default function FocusedHeading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <h1 ref={ref} tabIndex={-1} className="text-2xl font-bold text-gray-900 dark:text-white mono:text-black focus:outline-none">
      {children}
    </h1>
  );
}
