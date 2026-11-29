/**
 * Shared HTML sanitiser for user-authored rich text (Tiptap output). Pure JS (no DOM/window), so it
 * behaves identically in SSR, the browser and Jest. Allowlist based; idempotent; null-safe.
 */
import sanitize from "sanitize-html";

const LINK_CLASSES = [
  "text-blue-600",
  "dark:text-blue-400",
  "underline",
  "hover:text-blue-800",
  "dark:hover:text-blue-300",
];
const IMAGE_CLASSES = ["max-w-full", "h-auto", "rounded-lg", "my-4"];

// Embedded raster images only (never svg), base64 only, and only ever on <img src>.
const DATA_IMAGE_RE = /^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/i;

/** Mirrors how browsers pre-process URLs: drop tab/CR/LF anywhere, trim leading/trailing C0 controls and space. */
function cleanUrl(raw: string): string {
  return raw.replace(/[\t\n\r]/g, "").replace(/^[\u0000- ]+|[\u0000- ]+$/g, "");
}

function normalizeDataImage(raw: string): string | null {
  const m = DATA_IMAGE_RE.exec(cleanUrl(raw));
  if (!m) return null;
  return `data:image/${m[1].toLowerCase()};base64,${m[2]}`;
}

const OPTIONS: sanitize.IOptions = {
  allowedTags: [
    "p", "br", "hr", "h1", "h2", "h3", "ul", "ol", "li", "strong", "b", "em", "i", "u", "s",
    "strike", "del", "code", "pre", "blockquote", "a", "img", "span", "div",
  ],
  allowedAttributes: {
    a: ["href", "rel", "target", "class"],
    img: ["src", "alt", "title", "width", "height", "class"],
    code: ["class"],
    p: ["style"],
    h1: ["style"],
    h2: ["style"],
    h3: ["style"],
  },
  allowedClasses: {
    a: LINK_CLASSES,
    img: IMAGE_CLASSES,
    code: [/^language-[\w-]+$/ as unknown as string],
  },
  allowedStyles: {
    "*": { "text-align": [/^(left|center|right|justify)$/] },
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowedSchemesByTag: { img: ["http", "https", "data"] },
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  nonTextTags: ["script", "style", "textarea", "option", "noscript"],
  // An <img> whose src was rejected is useless markup; drop it entirely.
  exclusiveFilter: (frame) => frame.tag === "img" && !frame.attribs.src,
  transformTags: {
    a: (tagName, attribs) => {
      const out: Record<string, string> = { ...attribs };
      const keepNofollow = /(^|\s)nofollow(\s|$)/i.test(attribs.rel ?? "");
      out.rel = keepNofollow ? "noopener noreferrer nofollow" : "noopener noreferrer";
      if (out.target !== "_blank") delete out.target;
      return { tagName, attribs: out };
    },
    img: (tagName, attribs) => {
      const out: Record<string, string> = { ...attribs };
      if (out.src !== undefined && /^data:/i.test(out.src.replace(/[\u0000- ]/g, ""))) {
        const safe = normalizeDataImage(out.src);
        if (safe) out.src = safe;
        else delete out.src;
      }
      return { tagName, attribs: out };
    },
  },
};

/** Returns allowlist-sanitised HTML. Non-string input yields "". */
export function sanitizeHtml(html: unknown): string {
  if (typeof html !== "string" || html === "") return "";
  return sanitize(html, OPTIONS);
}

/**
 * Returns a URL safe to put in an href: http(s) or relative only, else null.
 * Scheme detection ignores whitespace/control characters, as browsers do.
 */
export function sanitizeUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const trimmed = url.replace(/^[\u0000- ]+|[\u0000- ]+$/g, "");
  if (!trimmed) return null;
  const probe = trimmed.replace(/[\u0000- \u007f-\u009f]/g, "");
  if (/^[/\\]{2}/.test(probe) || /^[/\\][/\\]/.test(probe)) return null;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(probe);
  if (scheme) {
    const s = scheme[1].toLowerCase();
    return s === "http" || s === "https" ? trimmed : null;
  }
  // A colon before any path/query/fragment delimiter is a (possibly obfuscated) scheme.
  const head = probe.split(/[/?#]/, 1)[0];
  if (head.includes(":")) return null;
  return trimmed;
}
