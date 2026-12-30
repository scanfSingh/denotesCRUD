"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

/** The `token` of an emailed link. It is read once, kept in memory and removed from the address bar. */
export function useLinkToken(): string | null {
  const searchParams = useSearchParams();
  const [token] = useState(() => searchParams.get("token") || null);

  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  return token;
}
