/**
 * Regenerates raster brand assets from the committed SVG sources.
 * Run with `npm run generate:brand` only when the mark changes; outputs are committed.
 */
const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

const root = path.join(__dirname, "..");
const iconSvg = fs.readFileSync(path.join(root, "app", "icon.svg"), "utf8");
const appleSvg = fs.readFileSync(path.join(root, "app", "apple-icon.svg"), "utf8");

// Micro variant for the 16px favicon image (matches lib/brand/logo.ts).
const microSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none">
  <defs><linearGradient id="grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4F46E5"/><stop offset="1" stop-color="#7C3AED"/></linearGradient></defs>
  <rect width="64" height="64" rx="14.08" fill="url(#grad)"/>
  <g transform="translate(32 32) scale(0.8333) translate(-32 -32)">
    <path d="M35 45.5A10.5 10.5 0 1 1 35 32.5" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round"/>
    <path d="M35 9h10v29l-5 10-5-10z" fill="#FFFFFF"/>
  </g>
</svg>`;

// Maskable: keep the full-bleed tile, shrink the glyph to 80% about the centre.
const maskableSvg = appleSvg.replace(
  /<g transform="translate\(90 90\) scale\(([\d.]+)\) translate\(-32 -32\)">/,
  (_, s) => `<g transform="translate(90 90) scale(${(parseFloat(s) * 0.8).toFixed(5)}) translate(-32 -32)">`
);
if (maskableSvg === appleSvg) throw new Error("Could not derive maskable icon from apple-icon.svg");

const png = (svg, px) =>
  sharp(Buffer.from(svg), { density: 384 })
    .resize(px, px)
    .png({ compressionLevel: 9, adaptiveFiltering: false })
    .toBuffer();

// PNG-in-ICO: 6-byte header, 16-byte entries, then PNG blobs.
function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map((i) => i.data)]);
}

async function main() {
  fs.mkdirSync(path.join(root, "public", "icons"), { recursive: true });
  const write = (rel, data) => fs.writeFileSync(path.join(root, rel), data);

  write("public/icons/icon-192.png", await png(appleSvg, 192));
  write("public/icons/icon-512.png", await png(appleSvg, 512));
  write("public/icons/icon-maskable-512.png", await png(maskableSvg, 512));
  write("public/apple-touch-icon.png", await png(appleSvg, 180));

  const ico = buildIco([
    { size: 16, data: await png(microSvg, 16) },
    { size: 32, data: await png(iconSvg, 32) },
    { size: 48, data: await png(iconSvg, 48) },
  ]);
  write("app/favicon.ico", ico);
  write("public/favicon.ico", ico);
  write("public/icon.svg", iconSvg);
  console.log("Brand assets generated.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
