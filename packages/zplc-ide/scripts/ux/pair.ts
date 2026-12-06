/**
 * The same capture before and after a correction (spec 014 UXV-008):
 *
 *   bun scripts/ux/pair.ts <before run> <after run> --out <folder> [--only <capture name>]...   (bun run pair:uxv ...)
 *
 * A page taken in parts (a lesson reading or exercise taller than the window) is paired part by part, `<name>--part-N`, so the
 * part a reading fix changed is in the folder, changed first. `--only` keeps just the named captures and their parts.
 *
 * Writes `pair-NN.html` sheets in the folder (sheets.ts: at most 4 pairs, 8 pictures, each): for every capture name both runs
 * have, its before and after pictures side by side with the verdict of the rule of compare.ts (changed ones first), and one
 * `index.html` that links them in order and lists the names only one run has. The pictures are copied under `before/` and
 * `after/`, so the folder is the evidence a fix attaches. The folder is inside a `.cache` folder and new or empty.
 */
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { prepareOut } from './capture';
import { decodePng, diffPictures, withinRule, type PictureDiff } from './compare';
import type { CaptureRecord } from './manifest';
import { assertFilesUnder, assertFreshOut, escapeHtml, writeIndex, writeSheets, type SheetItem } from './sheets';

/**
 * The captures of a run, each page taken in parts followed by its `--part-N` pictures (capture.ts takeParts), so the part of a
 * long page that a fix changed is paired too; with `only`, just those capture names and their parts.
 */
const captures = (run: string, only?: string[]) => {
  const manifest = JSON.parse(readFileSync(join(run, 'manifest.json'), 'utf8')) as {
    captures: CaptureRecord[];
    parts?: Record<string, number>;
  };
  const records = manifest.captures.filter((c) => !only || only.includes(c.name));
  return new Map(
    records.flatMap((c): Array<[string, CaptureRecord]> => [
      [c.name, c],
      ...Array.from({ length: (manifest.parts?.[c.name] ?? 1) - 1 }, (_, at): [string, CaptureRecord] => {
        const name = `${c.name}--part-${at + 2}`;
        return [name, { ...c, name, file: `${name}.png`, canvases: [] }];
      }),
    ]),
  );
};

const verdict = (diff: PictureDiff) =>
  !diff.sameSize
    ? 'changed: the size differs'
    : withinRule(diff)
      ? 'same under the rule of compare.ts'
      : `changed: ${diff.outside} pixels outside the 3D canvases (up to ${diff.outsideMax} of 255), ${diff.inside} inside`;

/** The verdict of the rule of compare.ts on each capture name both runs have, sorted. */
export function pairVerdicts(before: string, after: string, only?: string[]) {
  const first = captures(before, only);
  const second = captures(after, only);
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
      return [name, { same: withinRule(diff), text: verdict(diff), before: a, after: b }];
    }),
  );
  return {
    verdicts,
    changed: names.filter((name) => !verdicts.get(name)!.same),
    same: names.filter((name) => verdicts.get(name)!.same),
    onlyBefore: [...first.keys()].filter((name) => !second.has(name)).sort(),
    onlyAfter: [...second.keys()].filter((name) => !first.has(name)).sort(),
  };
}

/** Copies the pictures of `names` under `before/` and `after/` of a fresh `out` and writes the paged pair sheets and the index. */
export function writePairSheets(
  before: string,
  after: string,
  out: string,
  names: string[],
  verdicts: ReturnType<typeof pairVerdicts>['verdicts'],
  intro: string,
): void {
  prepareOut(out);
  mkdirSync(join(out, 'before'));
  mkdirSync(join(out, 'after'));
  const items = names.map((name): SheetItem => {
    const { same, text, before: a, after: b } = verdicts.get(name)!;
    copyFileSync(join(before, a.file), join(out, 'before', a.file));
    copyFileSync(join(after, b.file), join(out, 'after', b.file));
    return {
      title: name,
      lines: [text],
      tone: same ? 'same' : 'changed',
      pictures: [
        { src: `before/${a.file}`, label: 'before' },
        { src: `after/${b.file}`, label: 'after' },
      ],
    };
  });
  writeIndex(out, 'Before and after', writeSheets(out, 'pair', 'Before and after', items), intro);
  assertFilesUnder(out);
}

export function pairRuns(
  before: string,
  after: string,
  out: string,
  only?: string[],
): { changed: string[]; same: string[]; onlyBefore: string[]; onlyAfter: string[] } {
  assertFreshOut(out);
  const { verdicts, changed, same, onlyBefore, onlyAfter } = pairVerdicts(before, after, only);
  const listed = (title: string, list: string[]) =>
    list.length === 0 ? '' : `<h2>${title}</h2><ul>${list.map((name) => `<li>${escapeHtml(name)}</li>`).join('')}</ul>`;
  writePairSheets(
    before,
    after,
    out,
    [...changed, ...same],
    verdicts,
    `<p>Before: ${escapeHtml(before)}<br>After: ${escapeHtml(after)}</p>` +
      `<p>${changed.length} changed, ${same.length} the same, ${onlyBefore.length} only before, ${onlyAfter.length} only after</p>` +
      `${listed('Only before', onlyBefore)}${listed('Only after', onlyAfter)}`,
  );
  return { changed, same, onlyBefore, onlyAfter };
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    options: { out: { type: 'string' }, only: { type: 'string', multiple: true } },
    allowPositionals: true,
  });
  const [before, after] = positionals;
  if (!before || !after || !values.out)
    throw new Error('usage: bun scripts/ux/pair.ts <before run> <after run> --out <folder> [--only <capture name>]...');
  const out = resolve(values.out);
  const result = pairRuns(resolve(before), resolve(after), out, values.only);
  console.log(
    `${result.changed.length} changed, ${result.same.length} the same, ${result.onlyBefore.length} only before, ` +
      `${result.onlyAfter.length} only after; ${join(out, 'index.html')}`,
  );
}
