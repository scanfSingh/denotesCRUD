import { sanitizeHtml } from "@/lib/security/sanitizeHtml";

interface SafeHtmlProps {
  html: string;
  className?: string;
  "data-testid"?: string;
}

/**
 * The only component allowed to render user-authored HTML. The input is always passed through
 * sanitizeHtml (a source-scan test forbids any other raw-HTML sink). Usable from server and client.
 */
export default function SafeHtml({ html, className, "data-testid": testId }: SafeHtmlProps) {
  return (
    <div
      className={className}
      data-testid={testId}
      dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}
    />
  );
}
