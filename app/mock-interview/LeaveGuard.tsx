"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import ConfirmDialog from "../admin/components/ConfirmDialog";
import { registerLeaveGuard } from "../components/leaveGuard";
import { MESSAGES } from "@/lib/interview/messages";

/** The in-app address a plain click would leave the page for, or null. */
function leavingHref(e: MouseEvent): string | null {
  if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return null;
  const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
  if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const url = new URL(link.href, window.location.href);
  // Other sites get the browser's own dialog; the same page stays mounted.
  if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return null;
  return url.pathname + url.search + url.hash;
}

/** While `active`, asks before links, sign-out, reload and tab close. */
export default function LeaveGuard({
  active,
  fallbackFocusRef,
}: {
  active: boolean;
  /** Gets focus after "Stay" when the control that asked is gone. */
  fallbackFocusRef: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const [open, setOpen] = useState(false);
  const answerRef = useRef<((leave: boolean) => void) | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  // Set by "Leave", so the browser does not ask a second time.
  const leavingRef = useRef(false);
  const returnFocusRef = useMemo(
    () => ({
      get current() {
        return openerRef.current?.isConnected ? openerRef.current : fallbackFocusRef.current;
      },
    }),
    [fallbackFocusRef]
  );

  const answer = useCallback((leave: boolean) => {
    leavingRef.current = leave;
    setOpen(false);
    answerRef.current?.(leave);
    answerRef.current = null;
  }, []);

  const ask = useCallback((opener?: HTMLElement | null) => {
    answerRef.current?.(false);
    leavingRef.current = false;
    const focused = document.activeElement;
    openerRef.current = opener ?? (focused instanceof HTMLElement && focused !== document.body ? focused : null);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      answerRef.current = resolve;
    });
  }, []);

  useEffect(() => {
    if (!active) return;
    const onClick = (e: MouseEvent) => {
      const href = leavingHref(e);
      if (!href) return;
      e.preventDefault();
      e.stopPropagation();
      void ask((e.target as Element).closest<HTMLElement>("a[href]")).then((leave) => {
        if (leave) routerRef.current.push(href);
      });
    };
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (leavingRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const unregister = registerLeaveGuard(() => ask());
    // Capture on the document runs before Link and menu handlers.
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      unregister();
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [active, ask]);

  // Nothing left to ask about once inactive or unmounted.
  useEffect(() => {
    if (!active) return;
    return () => answer(false);
  }, [active, answer]);

  return (
    <ConfirmDialog
      open={active && open}
      title={MESSAGES.leaveTitle}
      description={MESSAGES.leaveBody}
      confirmLabel="Leave"
      cancelLabel="Stay"
      onConfirm={() => answer(true)}
      onCancel={() => answer(false)}
      returnFocusRef={returnFocusRef}
    />
  );
}
