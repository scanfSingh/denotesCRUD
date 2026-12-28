/**
 * The only raw-HTML sink for JSON-LD. Pass data built from static text and feature flags (lib/seo/jsonld.ts),
 * never user data. "<" is escaped so the payload can never close the script element. See SECURITY_NOTES.md.
 */
export default function JsonLd({ data }: { data: object }) {
  return (
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
  );
}
