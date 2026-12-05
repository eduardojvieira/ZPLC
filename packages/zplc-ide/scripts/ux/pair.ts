/**
 * The same capture before and after a correction (spec 014 UXV-008):
 *
 *   bun scripts/ux/pair.ts <before run> <after run> --out <folder>        (bun run pair:uxv <before> <after> --out <folder>)
 *
 * Writes `pair.html` in the folder: for every capture name both runs have, its before and after pictures side by side with the
 * verdict of the rule of compare.ts (changed ones first), then the names only one run has. The pictures are copied under `before/`
 * and `after/`, so the folder is the evidence a fix attaches. The folder follows the rule of capture.ts (inside a `.cache` folder,
 * an existing one must carry `.uxv-out`) and is emptied.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { assertSafeOut, prepareOut } from './capture';
import { decodePng, diffPictures, withinRule, type PictureDiff } from './compare';
import type { CaptureRecord } from './manifest';

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escape = (text: string) => text.replace(/[&<>"]/g, (character) => entities[character]!);
const captures = (run: string) =>
  new Map((JSON.parse(readFileSync(join(run, 'manifest.json'), 'utf8')) as { captures: CaptureRecord[] }).captures.map((c) => [c.name, c]));

const verdict = (diff: PictureDiff) =>
  !diff.sameSize
    ? 'changed: the size differs'
    : withinRule(diff)
      ? 'same under the rule of compare.ts'
      : `changed: ${diff.outside} pixels outside the 3D canvases (up to ${diff.outsideMax} of 255), ${diff.inside} inside`;

export function pairRuns(
  before: string,
  after: string,
  out: string,
): { changed: string[]; same: string[]; onlyBefore: string[]; onlyAfter: string[] } {
  assertSafeOut(out);
  const first = captures(before);
  const second = captures(after);
  const names = [...first.keys()].filter((name) => second.has(name)).sort();
  const verdicts = new Map(
    names.map((name) => {
      const a = first.get(name)!;
      const b = second.get(name)!;
      const diff = diffPictures(
        decodePng(readFileSync(join(before, a.file))),
        decodePng(readFileSync(join(after, b.file))),
        a.canvases ?? [],
      );
      return [name, { same: withinRule(diff), text: verdict(diff) }];
    }),
  );
  const changed = names.filter((name) => !verdicts.get(name)!.same);
  const same = names.filter((name) => verdicts.get(name)!.same);
  const onlyBefore = [...first.keys()].filter((name) => !second.has(name)).sort();
  const onlyAfter = [...second.keys()].filter((name) => !first.has(name)).sort();

  prepareOut(out);
  mkdirSync(join(out, 'before'));
  mkdirSync(join(out, 'after'));
  const rows = [...changed, ...same].map((name) => {
    const a = first.get(name)!.file;
    const b = second.get(name)!.file;
    copyFileSync(join(before, a), join(out, 'before', a));
    copyFileSync(join(after, b), join(out, 'after', b));
    const { same: kept, text } = verdicts.get(name)!;
    return (
      `<section class="${kept ? 'same' : 'changed'}"><h2>${escape(name)}</h2><p>${escape(text)}</p>` +
      `<figure><img src="before/${escape(a)}" alt="before"><figcaption>before</figcaption></figure>` +
      `<figure><img src="after/${escape(b)}" alt="after"><figcaption>after</figcaption></figure></section>`
    );
  });
  const only = (title: string, list: string[]) =>
    list.length === 0 ? '' : `<h2>${title}</h2><ul>${list.map((name) => `<li>${escape(name)}</li>`).join('')}</ul>`;
  writeFileSync(
    join(out, 'pair.html'),
    `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>UXV: before and after</title><style>` +
      'body{font:14px system-ui;margin:24px;background:#f4f4f4}section{background:#fff;padding:8px;margin:0 0 24px}' +
      'figure{display:inline-block;vertical-align:top;margin:0 16px 0 0;width:640px}img{width:100%;border:1px solid #ccc}' +
      '.changed p{color:#a00}</style></head><body>' +
      `<h1>Before: ${escape(before)}<br>After: ${escape(after)}</h1>` +
      `<p>${changed.length} changed, ${same.length} the same, ${onlyBefore.length} only before, ${onlyAfter.length} only after</p>\n` +
      `${rows.join('\n')}\n${only('Only before', onlyBefore)}${only('Only after', onlyAfter)}\n</body></html>\n`,
  );
  return { changed, same, onlyBefore, onlyAfter };
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({ args: Bun.argv.slice(2), options: { out: { type: 'string' } }, allowPositionals: true });
  const [before, after] = positionals;
  if (!before || !after || !values.out) throw new Error('usage: bun scripts/ux/pair.ts <before run> <after run> --out <folder>');
  const out = resolve(values.out);
  const result = pairRuns(resolve(before), resolve(after), out);
  console.log(
    `${result.changed.length} changed, ${result.same.length} the same, ${result.onlyBefore.length} only before, ` +
      `${result.onlyAfter.length} only after; ${join(out, 'pair.html')}`,
  );
}
