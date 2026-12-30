"use client";

import "@/styles/globals.css";
import ErrorContent from "./components/ErrorContent";

/** Replaces the root layout when that fails, so it can't rely on providers, flags or the router. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en" style={{ colorScheme: "dark" }}>
      <head>
        <title>Something went wrong</title>
      </head>
      {/* Inline colours, in case the stylesheet didn't load. */}
      <body style={{ margin: 0, backgroundColor: "#020617", color: "#f1f5f9" }}>
        <ErrorContent error={error} onRetry={() => window.location.reload()} />
      </body>
    </html>
  );
}
