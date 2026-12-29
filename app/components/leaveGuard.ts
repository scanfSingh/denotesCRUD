type Ask = () => Promise<boolean>;

let current: Ask | null = null;

/** Lets a page ask before the user leaves it. Returns the function that removes it. */
export function registerLeaveGuard(ask: Ask): () => void {
  current = ask;
  return () => {
    if (current === ask) current = null;
  };
}

/** True when leaving is fine: nothing is registered, or the user chose to leave. */
export function confirmLeave(): Promise<boolean> {
  return current ? current() : Promise.resolve(true);
}
