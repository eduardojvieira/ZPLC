/**
 * Sheets a reviewer can read (owner rule 4 of L1254): at most 8 pictures on a sheet, and a sheet with its pictures under 8 MB.
 * A list of items is cut into `<base>-NN.html` sheets, and one `index.html` links every sheet in order. merge.ts, pair.ts and
 * compareReport.ts write their sheets here. A new sheet starts before the limit; a single picture of 8 MB or more is an error:
 * the run fails, nothing is cut short.
 */
import { existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { assertSafeOut } from './capture';

export const PICTURES_PER_SHEET = 8;
export const MAX_SHEET_BYTES = 8 * 1024 * 1024;
const SHEET_PAGE_ROOM = 64 * 1024;

export interface SheetItem {
  title: string;
  /** Facts under the title in the neutral text colour, never as a defect (F-073): module and kind, what a 3D frame is. */
  facts?: string[];
  /** Lines under the facts: a verdict, the defects. */
  lines?: string[];
  /** The pictures, as paths relative to the folder of the sheet, each with its label; a pair has two. */
  pictures: Array<{ src: string; label: string }>;
  /** `changed` writes the lines in red, as the defects of a capture. */
  tone?: 'changed' | 'same';
}

export interface WrittenSheet {
  file: string;
  heading: string;
  pictures: number;
}

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escapeHtml = (text: string): string => text.replace(/[&<>"]/g, (character) => entities[character]!);
const STYLE =
  'body{font:14px system-ui;margin:24px;background:#f4f4f4}section{display:inline-block;vertical-align:top;margin:0 16px 24px 0;' +
  'background:#fff;padding:8px}figure{display:inline-block;vertical-align:top;margin:0 8px 0 0;width:480px}' +
  'img{width:100%;border:1px solid #ccc}.changed li{color:#a00}h2{font-size:14px;margin:0 0 4px}.fact{margin:0 0 4px}';

const page = (title: string, body: string) =>
  `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${STYLE}</style>` +
  `</head><body>\n${body}\n</body></html>\n`;

/**
 * The items cut into sheets of at most 8 pictures and under 8 MB with their pictures, in their order; an item is never split
 * across two sheets. A single picture of 8 MB or more is an error that names it.
 */
export function writeSheets(out: string, base: string, heading: string, items: SheetItem[]): WrittenSheet[] {
  const groups: SheetItem[][] = [];
  let count = PICTURES_PER_SHEET;
  let bytes = 0;
  for (const item of items) {
    const sizes = item.pictures.map((picture) => ({ src: picture.src, size: statSync(join(out, picture.src)).size }));
    const big = sizes.find(({ size }) => size >= MAX_SHEET_BYTES);
    if (big) throw new Error(`${big.src} is ${(big.size / 1024 / 1024).toFixed(1)} MB, at or over the limit of 8 MB of a sheet`);
    const size = sizes.reduce((sum, picture) => sum + picture.size, 0);
    // the page itself is a few kB: it keeps that room under the limit
    if (count + item.pictures.length > PICTURES_PER_SHEET || bytes + size > MAX_SHEET_BYTES - SHEET_PAGE_ROOM) {
      groups.push([]);
      count = 0;
      bytes = 0;
    }
    groups.at(-1)!.push(item);
    count += item.pictures.length;
    bytes += size;
  }
  return groups.map((group, at) => {
    const file = `${base}-${String(at + 1).padStart(2, '0')}.html`;
    const title = `${heading} (${at + 1} of ${groups.length})`;
    const sections = group.map((item) => {
      const lines = (item.lines ?? []).length === 0 ? '' : `<ul>${item.lines!.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`;
      const figures = item.pictures
        .map(
          (picture) =>
            `<figure><img src="${escapeHtml(picture.src)}" alt="${escapeHtml(picture.label)}" loading="lazy">` +
            `<figcaption>${escapeHtml(picture.label)}</figcaption></figure>`,
        )
        .join('');
      const facts = (item.facts ?? []).map((fact) => `<p class="fact">${escapeHtml(fact)}</p>`).join('');
      return `<section class="${item.tone ?? 'changed'}"><h2>${escapeHtml(item.title)}</h2>${facts}${lines}${figures}</section>`;
    });
    writeFileSync(
      join(out, file),
      page(`UXV: ${title}`, `<p><a href="index.html">index</a></p><h1>${escapeHtml(title)}</h1>\n${sections.join('\n')}`),
    );
    const bytes =
      statSync(join(out, file)).size + group.flatMap((item) => item.pictures).reduce((sum, p) => sum + statSync(join(out, p.src)).size, 0);
    if (bytes >= MAX_SHEET_BYTES)
      throw new Error(`${file} with its pictures is ${(bytes / 1024 / 1024).toFixed(1)} MB, at or over the limit of 8 MB`);
    return { file, heading, pictures: group.reduce((sum, item) => sum + item.pictures.length, 0) };
  });
}

/** One `index.html` that links every sheet in the order given, with the pictures each holds; `intro` is HTML. */
export function writeIndex(out: string, title: string, sheets: WrittenSheet[], intro = ''): void {
  const rows = sheets.map(
    (sheet) =>
      `<li><a href="${escapeHtml(sheet.file)}">${escapeHtml(sheet.heading)}: ${escapeHtml(sheet.file)}</a> ` +
      `(${sheet.pictures} pictures)</li>`,
  );
  writeFileSync(join(out, 'index.html'), page(`UXV: ${title}`, `<h1>${escapeHtml(title)}</h1>${intro}\n<ol>\n${rows.join('\n')}\n</ol>`));
}

/** Every file of `out` and of its folders under 8 MB, or an error that names each one that is not (owner rule 4 of L1254). */
export function assertFilesUnder(out: string): void {
  const over = readdirSync(out, { recursive: true, encoding: 'utf8' })
    .map((file) => ({ file, bytes: statSync(join(out, file)).size }))
    .filter(({ file, bytes }) => bytes >= MAX_SHEET_BYTES && statSync(join(out, file)).isFile());
  if (over.length > 0)
    throw new Error(over.map(({ file, bytes }) => `${file} is ${(bytes / 1024 / 1024).toFixed(1)} MB, at or over 8 MB`).join('; '));
}

/** Rule 1 of L1254: a tool writes only into a new or empty folder, under the rule of capture.ts; nothing is emptied or overwritten. */
export function assertFreshOut(out: string): void {
  assertSafeOut(out);
  if (existsSync(out) && readdirSync(out).length > 0)
    throw new Error(`${out} has files in it: a tool never writes into one; choose a new folder`);
}
