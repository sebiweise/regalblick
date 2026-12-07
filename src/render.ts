import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { config } from "./config.js";
import { coversDir, parseRotation, store, type Cover, type Display, type Group, type Rotation } from "./store.js";

/**
 * Bildformate für Displays:
 * - png: 8-Bit-Graustufen ohne Alpha (Kindle/eips, Browser, ESPHome online_image)
 * - bmp: 1 Bit schwarz/weiß mit Fehlerdiffusion (ESP32-E-Paper wie GxEPD2, Inkplate)
 */
export type ImageFormat = "png" | "bmp";

export const CONTENT_TYPES: Record<ImageFormat, string> = { png: "image/png", bmp: "image/bmp" };

/** Wohin gerendert wird: native Displaygröße (Hochformat des Geräts) und Drehung des Bildes. */
export interface RenderTarget {
  width: number;
  height: number;
  rotation: Rotation;
  format: ImageFormat;
}

export const defaultTarget: RenderTarget = {
  width: config.display.width,
  height: config.display.height,
  rotation: parseRotation(config.display.rotate) ?? 0,
  format: "png",
};

/** Größe der Fläche, auf der das Cover aufrecht gestaltet wird (vor dem Drehen). */
function logicalSize(t: RenderTarget): { w: number; h: number } {
  return t.rotation === 90 || t.rotation === 270 ? { w: t.height, h: t.width } : { w: t.width, h: t.height };
}

function escapeXml(s: string): string {
  return s.replace(/[<>&'"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[ch]!);
}

function truncate(s: string, max: number): string {
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

function captionSvg(cover: Cover, w: number, h: number): Buffer {
  const titleSize = Math.round(h * 0.34);
  const authorSize = Math.round(h * 0.24);
  // Mehr Zeichen, wenn die Fläche breiter ist (Querformat)
  const titleMax = Math.max(20, Math.round((w / titleSize) * 1.7));
  const title = escapeXml(truncate(cover.title, titleMax));
  const author = cover.author ? escapeXml(truncate(cover.author, Math.round(titleMax * 1.3))) : "";
  const titleY = author ? h * 0.45 : h * 0.62;
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <rect width="100%" height="100%" fill="#fff"/>
  <line x1="${w * 0.08}" y1="2" x2="${w * 0.92}" y2="2" stroke="#000" stroke-width="2"/>
  <text x="50%" y="${titleY}" text-anchor="middle" font-family="DejaVu Serif, serif" font-weight="bold" font-size="${titleSize}" fill="#000">${title}</text>
  ${author ? `<text x="50%" y="${h * 0.8}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${authorSize}" fill="#333">${author}</text>` : ""}
</svg>`);
}

/**
 * Letzter Schritt für jedes Bild: Alpha entfernen, auf die native Displaygröße drehen, ins Zielformat.
 * PNG: 8-Bit-Graustufen mit genau einem Kanal – das Format, das eips zuverlässig anzeigt.
 */
async function finalize(input: Buffer, t: RenderTarget): Promise<Buffer> {
  let img = sharp(input).flatten({ background: "#ffffff" });
  if (t.rotation) img = sharp(await img.png().toBuffer()).rotate(t.rotation);
  const flat = await img.png().toBuffer();
  const gray = sharp(flat).removeAlpha().toColourspace("b-w");
  if (t.format === "bmp") {
    const { data, info } = await gray.raw().toBuffer({ resolveWithObject: true });
    return encodeBmp1(data, info.width, info.height);
  }
  return gray.png({ compressionLevel: 9, palette: false }).toBuffer();
}

/** 1-Bit-BMP (unten nach oben, Palette schwarz/weiß) aus 8-Bit-Graustufen, mit Floyd-Steinberg-Dithering. */
export function encodeBmp1(gray: Buffer, width: number, height: number): Buffer {
  const px = Float32Array.from(gray);
  const bits = new Uint8Array(width * height); // 1 = weiß
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const white = px[i]! >= 128;
      bits[i] = white ? 1 : 0;
      const err = px[i]! - (white ? 255 : 0);
      if (x + 1 < width) px[i + 1]! += (err * 7) / 16;
      if (y + 1 < height) {
        if (x > 0) px[i + width - 1]! += (err * 3) / 16;
        px[i + width]! += (err * 5) / 16;
        if (x + 1 < width) px[i + width + 1]! += err / 16;
      }
    }
  }

  const stride = Math.ceil(width / 32) * 4;
  const pixelOffset = 14 + 40 + 8;
  const buf = Buffer.alloc(pixelOffset + stride * height);
  buf.write("BM", 0, "ascii");
  buf.writeUInt32LE(buf.length, 2);
  buf.writeUInt32LE(pixelOffset, 10);
  buf.writeUInt32LE(40, 14); // BITMAPINFOHEADER
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22); // positiv = unten nach oben
  buf.writeUInt16LE(1, 26); // Ebenen
  buf.writeUInt16LE(1, 28); // Bit pro Pixel
  buf.writeUInt32LE(stride * height, 34);
  buf.writeUInt32LE(2835, 38); // 72 dpi
  buf.writeUInt32LE(2835, 42);
  buf.writeUInt32LE(2, 46); // Farben in der Palette
  buf.writeUInt32LE(0x00000000, 54); // Index 0: schwarz
  buf.writeUInt32LE(0x00ffffff, 58); // Index 1: weiß
  for (let y = 0; y < height; y++) {
    const row = pixelOffset + (height - 1 - y) * stride;
    for (let x = 0; x < width; x++) {
      if (bits[y * width + x]) buf[row + (x >> 3)]! |= 0x80 >> (x & 7);
    }
  }
  return buf;
}

/** Bild eines Covers oder eigenen Bildes, optional mit Titel und Autor:in darunter. */
async function renderPicture(item: Cover, file: string, showCaption: boolean, target: RenderTarget): Promise<Buffer> {
  const { w, h } = logicalSize(target);
  // Bilder ohne Beschriftung bekommen keine leere Leiste
  const caption = showCaption && !!item.title;
  const captionH = caption ? Math.round(h * 0.11) : 0;
  const areaH = h - captionH;
  const coverImg = await sharp(path.join(coversDir, file))
    .rotate() // EXIF-Orientierung berücksichtigen
    .resize(w, areaH, { fit: "contain", background: "#ffffff" })
    .flatten({ background: "#ffffff" })
    .grayscale()
    .normalise()
    .toBuffer();

  const layers: OverlayOptions[] = [{ input: coverImg, top: 0, left: 0 }];
  if (caption) layers.push({ input: captionSvg(item, w, captionH), top: areaH, left: 0 });

  const composed = await sharp({ create: { width: w, height: h, channels: 3, background: "#ffffff" } })
    .composite(layers)
    .png()
    .toBuffer();
  return finalize(composed, target);
}

/** Bricht Text in Zeilen mit höchstens maxChars Zeichen; Absätze bleiben, überlange Wörter werden geteilt. */
export function wrapText(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (let word of paragraph.split(/\s+/).filter(Boolean)) {
      while (word.length > maxChars) {
        if (line) lines.push(line);
        lines.push(word.slice(0, maxChars - 1) + "-");
        word = word.slice(maxChars - 1);
        line = "";
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= maxChars) line += ` ${word}`;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  // Leere Zeilen am Anfang und Ende weg, Leerzeilen zwischen Absätzen bleiben
  while (lines[0] === "") lines.shift();
  while (lines.at(-1) === "") lines.pop();
  return lines;
}

/** Größte Schrift, bei der der Text in die Fläche passt, und die Zeilen dazu. */
function fitText(text: string, width: number, height: number): { size: number; lines: string[] } {
  const base = Math.min(width, height);
  let size = base * 0.09;
  for (;;) {
    // DejaVu Serif: im Mittel gut eine halbe Schrifthöhe pro Zeichen
    const lines = wrapText(text, Math.max(8, Math.floor(width / (size * 0.56))));
    if (lines.length * size * 1.35 <= height || size <= base * 0.025) return { size, lines };
    size *= 0.92;
  }
}

/** Zitat als Schrift: großes Anführungszeichen, Text mittig, darunter Autor:in und Quelle. */
async function renderQuote(item: Cover, target: RenderTarget): Promise<Buffer> {
  const { w, h } = logicalSize(target);
  const marginX = w * 0.09;
  const hasByline = !!(item.author || item.title);
  const { size, lines } = fitText(item.text ?? "", w - 2 * marginX, h * (hasByline ? 0.62 : 0.72));
  const lineH = size * 1.35;
  const markSize = size * 2.4;
  const bylineSize = Math.max(size * 0.62, Math.min(w, h) * 0.028);
  const blockH = markSize * 0.55 + lines.length * lineH + (hasByline ? bylineSize * 3.2 : 0);
  let y = (h - blockH) / 2;

  const parts: string[] = [];
  parts.push(
    `<text x="50%" y="${y + markSize * 0.75}" text-anchor="middle" font-family="DejaVu Serif, serif" font-size="${markSize}" fill="#888">“</text>`,
  );
  y += markSize * 0.55;
  for (const line of lines) {
    y += lineH;
    parts.push(
      `<text x="50%" y="${y - lineH * 0.25}" text-anchor="middle" font-family="DejaVu Serif, serif" font-size="${size}" fill="#000">${escapeXml(line)}</text>`,
    );
  }
  if (item.author) {
    y += bylineSize * 1.9;
    parts.push(
      `<text x="50%" y="${y}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${bylineSize}" fill="#222">— ${escapeXml(truncate(item.author, 60))}</text>`,
    );
  }
  if (item.title) {
    y += bylineSize * 1.4;
    parts.push(
      `<text x="50%" y="${y}" text-anchor="middle" font-family="DejaVu Serif, serif" font-style="italic" font-size="${bylineSize * 0.85}" fill="#444">${escapeXml(truncate(item.title, 70))}</text>`,
    );
  }
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <rect width="100%" height="100%" fill="#fff"/>
  ${parts.join("\n  ")}
</svg>`);
  return finalize(await sharp(svg).png().toBuffer(), target);
}

/** „Gerade gelesen“: Cover oben, darunter Hinweis, Titel, Autor:in und Fortschritt. */
async function renderReading(item: Cover, book: Cover & { file: string }, target: RenderTarget): Promise<Buffer> {
  const { w, h } = logicalSize(target);
  const bandH = Math.round(h * (item.progress === undefined ? 0.2 : 0.26));
  const areaH = h - bandH;
  const pad = Math.round(Math.min(w, h) * 0.04);
  const coverImg = await sharp(path.join(coversDir, book.file))
    .rotate()
    .resize(w - 2 * pad, areaH - 2 * pad, { fit: "contain", background: "#ffffff" })
    .flatten({ background: "#ffffff" })
    .grayscale()
    .normalise()
    .toBuffer();

  const unit = Math.min(w, h * 0.75);
  const label = unit * 0.034;
  const titleSize = unit * 0.056;
  const authorSize = unit * 0.038;
  const titleMax = Math.max(16, Math.round(w / (titleSize * 0.6)));
  let y = label * 1.6;
  const parts = [
    `<line x1="${w * 0.08}" y1="1" x2="${w * 0.92}" y2="1" stroke="#000" stroke-width="2"/>`,
    `<text x="50%" y="${y}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${label}" letter-spacing="${label * 0.18}" fill="#555">GERADE GELESEN</text>`,
  ];
  y += titleSize * 1.35;
  parts.push(
    `<text x="50%" y="${y}" text-anchor="middle" font-family="DejaVu Serif, serif" font-weight="bold" font-size="${titleSize}" fill="#000">${escapeXml(truncate(book.title, titleMax))}</text>`,
  );
  if (book.author) {
    y += authorSize * 1.5;
    parts.push(
      `<text x="50%" y="${y}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${authorSize}" fill="#333">${escapeXml(truncate(book.author, Math.round(titleMax * 1.4)))}</text>`,
    );
  }
  if (item.progress !== undefined) {
    const barW = w * 0.62;
    const barH = Math.max(6, unit * 0.022);
    const barX = (w - barW) / 2 - authorSize * 1.5;
    y += authorSize * 1.6;
    const filled = (barW * Math.min(Math.max(item.progress, 0), 100)) / 100;
    parts.push(
      `<rect x="${barX}" y="${y}" width="${barW}" height="${barH}" rx="${barH / 2}" fill="#fff" stroke="#000" stroke-width="2"/>`,
      `<rect x="${barX}" y="${y}" width="${filled}" height="${barH}" rx="${barH / 2}" fill="#000"/>`,
      `<text x="${barX + barW + authorSize * 0.6}" y="${y + barH / 2 + authorSize * 0.35}" font-family="DejaVu Sans, sans-serif" font-size="${authorSize}" fill="#000">${item.progress} %</text>`,
    );
  }
  const band = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${bandH}">
  <rect width="100%" height="100%" fill="#fff"/>
  ${parts.join("\n  ")}
</svg>`);

  const composed = await sharp({ create: { width: w, height: h, channels: 3, background: "#ffffff" } })
    .composite([
      { input: coverImg, top: pad, left: pad },
      { input: band, top: areaH, left: 0 },
    ])
    .png()
    .toBuffer();
  return finalize(composed, target);
}

/** Buch eines „Gerade gelesen“-Eintrags, sofern es noch ein Bild hat. */
function bookOf(item: Cover): (Cover & { file: string }) | undefined {
  const book = item.bookId ? store.getCover(item.bookId) : undefined;
  return store.isBook(book) ? book : undefined;
}

/** Erzeugt das fertige Bild eines Inhalts für ein Display, je nach Art. */
export async function renderCover(item: Cover, showCaption: boolean, target: RenderTarget = defaultTarget): Promise<Buffer> {
  switch (item.kind) {
    case "quote":
      return renderQuote(item, target);
    case "reading": {
      const book = bookOf(item);
      return book ? renderReading(item, book, target) : renderPlaceholder(target, "Das Buch zu „Gerade gelesen“ fehlt.");
    }
    default:
      return item.file ? renderPicture(item, item.file, showCaption, target) : renderPlaceholder(target, "Bild fehlt.");
  }
}

/** Platzhalter, solange eine Gruppe keine Cover hat. */
export async function renderPlaceholder(target: RenderTarget = defaultTarget, hint?: string): Promise<Buffer> {
  const { w, h } = logicalSize(target);
  const text = escapeXml(hint ?? "Noch keine Cover – lade welche in der Web-Oberfläche hoch.");
  const small = Math.round(Math.min(w, h) * 0.03);
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <rect width="100%" height="100%" fill="#fff"/>
  <text x="50%" y="48%" text-anchor="middle" font-family="DejaVu Serif, serif" font-size="${Math.round(Math.min(w, h) * 0.07)}" fill="#000">Regalblick</text>
  <text x="50%" y="54%" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${small}" fill="#444">${text}</text>
</svg>`);
  return finalize(await sharp(svg).png().toBuffer(), target);
}

/** Ziel für ein Display: gemeldete bzw. eingestellte Größe und Drehung. */
export function targetFor(display: Display | undefined, format: ImageFormat, requested: { rotation?: Rotation } = {}): RenderTarget {
  const rotation =
    display && display.rotation !== "device"
      ? display.rotation
      : (requested.rotation ?? display?.reportedRotation ?? defaultTarget.rotation);
  return {
    width: display?.width ?? defaultTarget.width,
    height: display?.height ?? defaultTarget.height,
    rotation,
    format,
  };
}

// Kleiner Cache, damit wiederholte Abrufe (Displays einer Gruppe, HA-Vorschau) nicht jedes Mal neu rendern
const cache = new Map<string, Buffer>();
const CACHE_SIZE = 16;

/** Alles, was das Bild eines Inhalts bestimmt; ändert sich etwas davon, ändert sich der Schlüssel. */
function contentKey(item: Cover, showCaption: boolean): string {
  const book = item.kind === "reading" ? bookOf(item) : undefined;
  return JSON.stringify([item.id, item.kind, item.title, item.author, item.text, item.progress, book?.id, book?.title, book?.author, showCaption]);
}

/** Schlüssel für das Bild einer Gruppe in einem Ziel; ändert sich, sobald sich das Bild ändert. */
export function imageKey(group: Group, target: RenderTarget): string {
  const cover = store.current(group);
  const content = cover ? contentKey(cover, group.settings.showCaption) : `placeholder:${store.covers.length > 0}`;
  return `${content}|${target.width}x${target.height}@${target.rotation}.${target.format}`;
}

export async function renderGroup(group: Group, target: RenderTarget = defaultTarget): Promise<{ data: Buffer; key: string }> {
  const key = imageKey(group, target);
  const hit = cache.get(key);
  if (hit) return { data: hit, key };
  const cover = store.current(group);
  const data = cover
    ? await renderCover(cover, group.settings.showCaption, target)
    : await renderPlaceholder(target, store.covers.length > 0 ? `Die Gruppe „${group.name}“ hat noch keine Cover.` : undefined);
  cache.set(key, data);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
  return { data, key };
}

/** Vorschaubild für die Web-UI; Zitate und „Gerade gelesen“ so, wie sie das Display zeigt. */
export async function thumbnail(item: Cover, size = 240): Promise<Buffer> {
  const h = Math.round(size * 1.5);
  if (item.file && item.kind !== "reading") {
    return sharp(path.join(coversDir, item.file))
      .rotate()
      .resize(size, h, { fit: "contain", background: "#ffffff" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 80 })
      .toBuffer();
  }
  // Doppelt so groß rendern, damit die Schrift beim Verkleinern lesbar bleibt
  const png = await renderCover(item, false, { width: size * 2, height: h * 2, rotation: 0, format: "png" });
  return sharp(png).resize(size, h).jpeg({ quality: 85 }).toBuffer();
}
