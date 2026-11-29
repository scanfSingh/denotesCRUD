"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getSharedTopics } from "../actions";
import { flattenShared, type SharedTopicItem } from "@/lib/topics/shared";

export type SharedStatus = "idle" | "loading" | "ready" | "error";

/**
 * Loads topics shared with the current user, independently of the user's own topics so a failure
 * here can never break them. `getSharedTopics` only returns shares from accepted friends.
 */
export default function useSharedTopics(enabled: boolean) {
  const [items, setItems] = useState<SharedTopicItem[]>([]);
  const [status, setStatus] = useState<SharedStatus>(enabled ? "loading" : "idle");
  const request = useRef(0);

  const reload = useCallback(async () => {
    if (!enabled) return;
    const id = ++request.current;
    setStatus("loading");
    try {
      const shares = await getSharedTopics();
      if (id !== request.current) return;
      setItems(flattenShared(shares));
      setStatus("ready");
    } catch {
      if (id !== request.current) return;
      setItems([]);
      setStatus("error");
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      request.current++;
      setItems([]);
      setStatus("idle");
      return;
    }
    reload();
    return () => {
      request.current++;
    };
  }, [enabled, reload]);

  return { items, status, reload };
}
