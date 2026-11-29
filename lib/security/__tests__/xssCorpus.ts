/**
 * Shared XSS payload corpus (a fixture, not a test: excluded in jest.config.ts). Every sink test
 * (sanitiser, readers, SafeHtml, server actions) runs the same list.
 */
export interface XssPayload {
  name: string;
  html: string;
}

const B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

export const XSS_CORPUS: XssPayload[] = [
  { name: "script", html: "<script>alert(1)</script>" },
  { name: "script src mixed case", html: "<SCRIPT SRC=//evil></SCRIPT>" },
  { name: "split script tag", html: "<scr<script>ipt>alert(1)</scr</script>ipt>" },
  { name: "img onerror", html: "<img src=x onerror=alert(1)>" },
  { name: "img OnErRoR mixed case", html: "<IMG SRC=x OnErRoR=alert(1)>" },
  { name: "svg onload", html: "<svg onload=alert(1)>" },
  { name: "svg script", html: "<svg><script>alert(1)</script></svg>" },
  { name: "math mtext style img", html: "<math><mtext><style><img src onerror=alert(1)></style></mtext></math>" },
  { name: "mxss noscript style", html: '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>' },
  { name: "javascript href", html: '<a href="javascript:alert(1)">x</a>' },
  { name: "javascript href mixed case", html: '<a href="JaVaScRiPt:alert(1)">x</a>' },
  { name: "javascript href entity", html: '<a href="&#106;avascript:alert(1)">x</a>' },
  { name: "javascript href hex entity", html: '<a href="&#x6A;avascript:alert(1)">x</a>' },
  { name: "javascript href tab split", html: '<a href="java&#9;script:alert(1)">x</a>' },
  { name: "javascript href newline split", html: '<a href="java&#10;script:alert(1)">x</a>' },
  { name: "javascript href literal newline", html: '<a href="java\nscript:alert(1)">x</a>' },
  { name: "javascript href leading space", html: '<a href=" javascript:alert(1)">x</a>' },
  { name: "javascript href leading control chars", html: '<a href="\u0001\u0002javascript:alert(1)">x</a>' },
  { name: "javascript href null byte", html: '<a href="java\u0000script:alert(1)">x</a>' },
  { name: "vbscript href", html: '<a href="vbscript:x">x</a>' },
  { name: "data html href", html: '<a href="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">x</a>' },
  { name: "data raster href", html: `<a href="data:image/png;base64,${B64}">x</a>` },
  { name: "data svg img", html: '<img src="data:image/svg+xml,<svg onload=alert(1)>">' },
  { name: "data svg base64 img", html: '<img src="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+">' },
  { name: "data svg img mixed case", html: '<img src="DaTa:ImAgE/SvG+XmL;base64,PHN2Zz4=">' },
  { name: "data html img", html: '<img src="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">' },
  { name: "data png non-base64 img", html: '<img src="data:image/png,abc">' },
  { name: "data png bad payload img", html: '<img src="data:image/png;base64,AAAA\\"onerror=alert(1)">' },
  { name: "data javascript img", html: '<img src="javascript:alert(1)">' },
  { name: "iframe javascript", html: '<iframe src="javascript:alert(1)"></iframe>' },
  { name: "iframe srcdoc", html: '<iframe srcdoc="<script>alert(1)</script>"></iframe>' },
  { name: "object", html: '<object data="javascript:alert(1)"></object>' },
  { name: "embed", html: '<embed src="javascript:alert(1)">' },
  { name: "form input", html: '<form action="javascript:alert(1)"><input onfocus=alert(1) autofocus></form>' },
  { name: "style background url", html: '<p style="background:url(javascript:alert(1))">x</p>' },
  { name: "style expression", html: '<p style="width:expression(alert(1))">x</p>' },
  { name: "style position fixed", html: '<p style="position:fixed;top:0;left:0;width:100%;height:100%">x</p>' },
  { name: "div onclick", html: "<div onclick=alert(1)>x</div>" },
  { name: "body onload", html: "<body onload=alert(1)>x" },
  { name: "base", html: '<base href="//evil">' },
  { name: "meta refresh", html: '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">' },
  { name: "link stylesheet", html: '<link rel="stylesheet" href="//evil/x.css">' },
  { name: "style import", html: '<style>@import "//evil/x.css";</style>' },
  { name: "details ontoggle", html: "<details open ontoggle=alert(1)>x</details>" },
  { name: "target blank without rel", html: '<a target="_blank" href="//evil">x</a>' },
  { name: "unclosed tags", html: '<a href="javascript:alert(1)"><b><img src=x onerror=alert(1)' },
  { name: "null bytes in tag", html: "<scr\u0000ipt>alert(1)</scr\u0000ipt><img src=x on\u0000error=alert(1)>" },
];

/** Raster embedded images that are allowed on img src (the user decision). */
export const ALLOWED_DATA_IMAGES: XssPayload[] = [
  { name: "png", html: `<img src="data:image/png;base64,${B64}">` },
  { name: "jpeg", html: `<img src="data:image/jpeg;base64,${B64}">` },
  { name: "gif", html: `<img src="data:image/gif;base64,${B64}">` },
  { name: "webp", html: `<img src="data:image/webp;base64,${B64}">` },
  { name: "png mixed case", html: `<img src="DATA:IMAGE/PNG;BASE64,${B64}">` },
  { name: "png tab/newline split scheme", html: `<img src="da&#9;ta:image/p\nng;base64,${B64}">` },
  { name: "png leading/trailing whitespace", html: `<img src="  data:image/png;base64,${B64}  ">` },
];

/** Embedded images that must lose their src (and therefore the img element). */
export const BLOCKED_DATA_IMAGES: XssPayload[] = [
  { name: "svg", html: `<img src="data:image/svg+xml;base64,${B64}">` },
  { name: "svg utf8", html: '<img src="data:image/svg+xml;utf8,<svg onload=alert(1)>">' },
  { name: "svg mixed case", html: `<img src="DATA:image/SVG+XML;base64,${B64}">` },
  { name: "svg with charset param", html: `<img src="data:image/svg+xml;charset=utf-8;base64,${B64}">` },
  { name: "svg whitespace split", html: `<img src="data:image/s\tvg+xml;base64,${B64}">` },
  { name: "svg entity-encoded scheme", html: `<img src="&#100;ata:image/svg+xml;base64,${B64}">` },
  { name: "html", html: `<img src="data:text/html;base64,${B64}">` },
  { name: "javascript mime", html: `<img src="data:application/javascript;base64,${B64}">` },
  { name: "png without base64", html: '<img src="data:image/png,AAAA">' },
  { name: "png with extra parameter", html: `<img src="data:image/png;charset=utf-8;base64,${B64}">` },
  { name: "bmp", html: `<img src="data:image/bmp;base64,${B64}">` },
  { name: "png payload with quote break-out", html: '<img src="data:image/png;base64,AAAA&quot; onerror=&quot;alert(1)">' },
  { name: "png payload with inner whitespace", html: '<img src="data:image/png;base64,AA AA">' },
  { name: "png with leading junk", html: `<img src="x data:image/png;base64,${B64}">` },
  { name: "no mime", html: `<img src="data:;base64,${B64}">` },
];

export const PRAISE = "<p>Hello <strong>x</strong></p>";
