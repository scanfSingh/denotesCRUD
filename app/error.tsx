"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import ErrorContent from "./components/ErrorContent";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // reset() alone would show the failed data again without fetching it.
  const retry = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });

  return <ErrorContent error={error} onRetry={retry} pending={pending} />;
}
