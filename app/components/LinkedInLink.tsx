export const LINKEDIN_PAGE_URL = "https://www.linkedin.com/company/144311869/";

/** Footer link to the denotes LinkedIn Page. */
export default function LinkedInLink({ className }: { className?: string }) {
  return (
    <a href={LINKEDIN_PAGE_URL} target="_blank" rel="noopener noreferrer" className={className}>
      Follow on LinkedIn<span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
