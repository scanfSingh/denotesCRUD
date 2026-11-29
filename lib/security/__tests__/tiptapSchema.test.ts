import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import Image from "@tiptap/extension-image";
import { sanitizeHtml } from "../sanitizeHtml";
import { XSS_CORPUS } from "./xssCorpus";

/** Same extension list as app/components/RichTextEditor.tsx (minus Placeholder, which is UI only). */
function roundTrip(html: string): string {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Link.configure({ openOnClick: false }),
      Underline,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Image.configure({ inline: false, allowBase64: true }),
    ],
    content: html,
  });
  const out = editor.getHTML();
  editor.destroy();
  return out;
}

const root = (html: string) => {
  const t = document.createElement("template");
  t.innerHTML = html;
  return t.content;
};

beforeAll(() => {
  // The app's own extension list triggers Tiptap's duplicate-extension warning (StarterKit v3 already
  // bundles Link/Underline); mirror it faithfully and keep the output quiet.
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterAll(() => jest.restoreAllMocks());

describe("Tiptap schema is only a partial defence", () => {
  it("drops scripts and event handlers", () => {
    const out = roundTrip("<p>ok</p><script>alert(1)</script><img src=x onerror=alert(1)>");
    expect(root(out).querySelector("script")).toBeNull();
    expect(out).not.toMatch(/onerror/i);
  });

  it("documents what the schema lets through, and that sanitizeHtml still cleans it", () => {
    const out = roundTrip(
      '<p><a href="data:text/html;base64,AAAA">d</a></p><img src="data:image/svg+xml;base64,PHN2Zz4=">'
    );
    // The schema keeps the svg data image because allowBase64 is on...
    expect(root(out).querySelector('img[src^="data:image/svg+xml"]')).not.toBeNull();
    // ...but the sanitiser removes it.
    const clean = root(sanitizeHtml(out));
    expect(clean.querySelector("img")).toBeNull();
    // (Link protocol validation is version dependent; whatever it keeps must not carry the data: href.)
    expect(clean.querySelector("a")?.hasAttribute("href") ?? false).toBe(false);
  });

  it.each(XSS_CORPUS.map((p) => [p.name, p.html]))("whatever survives the schema is cleaned by sanitizeHtml: %s", (_n, html) => {
    const clean = root(sanitizeHtml(roundTrip(html)));
    expect(clean.querySelectorAll("script, iframe, object, embed, form, input, style, svg, math")).toHaveLength(0);
    clean.querySelectorAll("*").forEach((el) => {
      for (const a of Array.from(el.attributes)) expect(a.name.startsWith("on")).toBe(false);
    });
    clean.querySelectorAll("[href], [src]").forEach((el) => {
      const url = (el.getAttribute("href") ?? el.getAttribute("src") ?? "").replace(/[\u0000- ]/g, "").toLowerCase();
      expect(url.startsWith("javascript:")).toBe(false);
      expect(url.startsWith("vbscript:")).toBe(false);
      if (url.startsWith("data:")) expect(url).toMatch(/^data:image\/(png|jpeg|gif|webp);base64,/);
    });
  });

  it("editor output sanitises to the same content (raster embedded images and links survive)", () => {
    const html = '<h2>T</h2><p style="text-align: center">x <a href="https://e.com">l</a></p><img src="data:image/png;base64,iVBORw0KGgo=">';
    const out = roundTrip(html);
    const clean = root(sanitizeHtml(out));
    expect(clean.querySelector("h2")?.textContent).toBe("T");
    expect(clean.querySelector("a")?.getAttribute("href")).toBe("https://e.com");
    expect(clean.querySelector("img")?.getAttribute("src")).toBe("data:image/png;base64,iVBORw0KGgo=");
  });
});
