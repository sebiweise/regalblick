import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { config } from "./config.js";
import { coversDir, store, type Cover } from "./store.js";

const { width: W, height: H, rotate } = config.display;
const CAPTION_HEIGHT = Math.round(H * 0.11);

function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[ch]!);
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function captionSvg(cover: Cover): Buffer {
  const titleSize = Math.round(CAPTION_HEIGHT * 0.34);
  const authorSize = Math.round(CAPTION_HEIGHT * 0.24);
  const title = escapeXml(truncate(cover.title, 40));
  const author = cover.author ? escapeXml(truncate(cover.author, 50)) : "";
  const titleY = author ? CAPTION_HEIGHT * 0.45 : CAPTION_HEIGHT * 0.62;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${CAPTION_HEIGHT}">
  <rect width="100%" height="100%" fill="#fff"/>
  <line x1="${W * 0.08}" y1="2" x2="${W * 0.92}" y2="2" stroke="#000" stroke-width="2"/>
  <text x="50%" y="${titleY}" text-anchor="middle" font-family="DejaVu Serif, serif" font-weight="bold" font-size="${titleSize}" fill="#000">${title}</text>
  ${author ? `<text x="50%" y="${CAPTION_HEIGHT * 0.8}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${authorSize}" fill="#333">${author}</text>` : ""}
</svg>`);
}

/** Drehen, Alpha entfernen, 8-Bit-Graustufen-PNG – das Format, das eips zuverlässig anzeigt. */
async function finalize(input: Buffer): Promise<Buffer> {
  let img = sharp(input).flatten({ background: "#ffffff" });
  if (rotate) img = sharp(await img.png().toBuffer()).rotate(rotate);
  const flat = await img.png().toBuffer();
  return sharp(flat).removeAlpha().toColourspace("b-w").png({ compressionLevel: 9, palette: false }).toBuffer();
}

/**
 * Erzeugt das fertige Kindle-Bild: Displaygröße, 8-Bit-Graustufen-PNG ohne Alpha.
 * eips auf dem Kindle ist bei PNGs wählerisch – genau dieses Format funktioniert zuverlässig.
 */
export async function renderCover(cover: Cover, showCaption: boolean): Promise<Buffer> {
  const areaH = showCaption ? H - CAPTION_HEIGHT : H;
  const coverImg = await sharp(path.join(coversDir, cover.file))
    .rotate() // EXIF-Orientierung berücksichtigen
    .resize(W, areaH, { fit: "contain", background: "#ffffff" })
    .flatten({ background: "#ffffff" })
    .grayscale()
    .normalise()
    .toBuffer();

  const layers: OverlayOptions[] = [{ input: coverImg, top: 0, left: 0 }];
  if (showCaption) layers.push({ input: captionSvg(cover), top: areaH, left: 0 });

  const composed = await sharp({ create: { width: W, height: H, channels: 3, background: "#ffffff" } })
    .composite(layers)
    .png()
    .toBuffer();
  return finalize(composed);
}

/** Platzhalter, solange noch keine Cover hochgeladen sind. */
export async function renderPlaceholder(): Promise<Buffer> {
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="100%" height="100%" fill="#fff"/>
  <text x="50%" y="48%" text-anchor="middle" font-family="DejaVu Serif, serif" font-size="${Math.round(W * 0.07)}" fill="#000">Regalblick</text>
  <text x="50%" y="54%" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${Math.round(W * 0.03)}" fill="#444">Noch keine Cover – lade welche in der Web-Oberfläche hoch.</text>
</svg>`);
  return finalize(await sharp(svg).png().toBuffer());
}

// Kleiner Cache, damit wiederholte Abrufe (Kindle + HA-Vorschau) nicht jedes Mal neu rendern
let cache: { key: string; png: Buffer } | undefined;

export async function renderCurrent(): Promise<{ png: Buffer; key: string }> {
  const cover = store.current;
  const key = cover ? `${cover.id}:${cover.title}:${cover.author ?? ""}:${store.settings.showCaption}` : "placeholder";
  if (cache?.key === key) return cache;
  const png = cover ? await renderCover(cover, store.settings.showCaption) : await renderPlaceholder();
  cache = { key, png };
  return cache;
}

/** Vorschaubild für die Web-UI */
export function thumbnail(cover: Cover, size = 240): Promise<Buffer> {
  return sharp(path.join(coversDir, cover.file))
    .rotate()
    .resize(size, Math.round(size * 1.5), { fit: "contain", background: "#ffffff" })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 80 })
    .toBuffer();
}
