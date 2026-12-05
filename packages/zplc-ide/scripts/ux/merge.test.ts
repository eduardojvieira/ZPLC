import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CaptureRecord } from './manifest';
import { manifestText } from './manifest';
import { mergeRuns } from './merge';

const record = (name: string, surface: string, state: string, condition: string, extra: Partial<CaptureRecord> = {}): CaptureRecord => ({
  name,
  surface,
  state,
  condition,
  file: `${name}.png`,
  measures: { elements: 1, controls: 1, texts: 1, focusChecked: 1, focusUnchecked: 0, scene: 'none' },
  defects: [],
  canvases: [],
  unchecked: [],
  ...extra,
});

/** A folder inside a `.cache` folder, as the safety rule of capture.ts asks of an output folder. */
const cacheFolder = () => {
  const root = join(mkdtempSync(join(tmpdir(), 'uxv-merge-')), '.cache');
  mkdirSync(root, { recursive: true });
  return root;
};

function run(root: string, name: string, captures: CaptureRecord[], extra: Record<string, unknown> = {}, unreached: string[] = []) {
  const folder = join(root, name);
  mkdirSync(folder, { recursive: true });
  for (const capture of captures) writeFileSync(join(folder, capture.file), `picture ${capture.name}`);
  const reasons = unreached.map((surface) => ({ surface, reason: 'no command opens it' }));
  writeFileSync(join(folder, 'manifest.json'), manifestText(captures, reasons, [], [], {}, extra));
  return folder;
}

describe('the merge of the runs of one pass (UXV-003, UXV-004)', () => {
  test('UXV-003 several runs give one folder, one manifest and the sheets a single full run gives', () => {
    const root = cacheFolder();
    const clip = { kind: 'clip' as const, where: 'button.run', detail: 'cut by its container by 12 px' };
    const a = run(
      root,
      'light-en',
      [record('dialog.palette--open--1440x900-light-en', 'dialog.palette', 'open', '1440x900-light-en', { defects: [clip] })],
      { build: 'abc123' },
      ['dialog.about'],
    );
    const b = run(
      root,
      'dark-es',
      [
        record('dialog.palette--open--1440x900-dark-es', 'dialog.palette', 'open', '1440x900-dark-es'),
        record('lesson.ld-no-nc-contacts.reading--1440x900-light-es', 'lesson.ld-no-nc-contacts.reading', 'shown', '1440x900-light-es'),
      ],
      { build: 'abc123' },
      ['dialog.about'],
    );
    const plant = run(
      root,
      '3d',
      [
        record('plant3d.merge-lines--working--480x640-light-medium', 'plant3d.merge-lines', 'working', '480x640-light-medium', {
          area: 'The 3D view: scenes and conditions',
        }),
      ],
      { build: 'abc123' },
    );
    const out = join(root, 'merged');

    mergeRuns([a, b, plant], out);

    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')) as Record<string, unknown> & {
      captures: CaptureRecord[];
    };
    expect(manifest.captures.map((capture) => capture.name)).toEqual([
      'dialog.palette--open--1440x900-dark-es',
      'dialog.palette--open--1440x900-light-en',
      'lesson.ld-no-nc-contacts.reading--1440x900-light-es',
      'plant3d.merge-lines--working--480x640-light-medium',
    ]);
    expect(manifest.defects).toBe(1);
    expect(manifest.summary).toEqual({ defects: 1, byKind: { clip: 1 } });
    expect(manifest.unreached).toEqual([{ surface: 'dialog.about', reason: 'no command opens it' }]);
    expect(manifest.sources).toEqual([a, b, plant]);
    expect(manifest.build).toBe('abc123');
    for (const capture of manifest.captures) expect(existsSync(join(out, capture.file))).toBe(true);
    expect(existsSync(join(out, '.uxv-out'))).toBe(true);
    const dialogs = readFileSync(join(out, 'sheet-dialogs.html'), 'utf8');
    expect(dialogs).toContain('dialog.palette--open--1440x900-dark-es.png');
    expect(dialogs).toContain('dialog.palette--open--1440x900-light-en.png');
    expect(dialogs).not.toContain('lesson.');
    expect(readFileSync(join(out, 'sheet-lessons.html'), 'utf8')).toContain('lesson.ld-no-nc-contacts.reading');
    expect(readFileSync(join(out, 'sheet-the-3d-view-scenes-and-conditions.html'), 'utf8')).toContain('plant3d.merge-lines');
    const defects = readFileSync(join(out, 'defects.md'), 'utf8');
    expect(defects).toContain('| dialog.palette | open | 1440x900-light-en | clip | button.run: cut by its container by 12 px |');
  });

  test('UXV-003 the same capture name in two runs is an error, and a merge of runs of two builds is too', () => {
    const root = cacheFolder();
    const one = record('dialog.palette--open--1440x900-light-en', 'dialog.palette', 'open', '1440x900-light-en');
    const a = run(root, 'a', [one], { build: 'abc123' });
    const b = run(root, 'b', [one], { build: 'abc123' });
    expect(() => mergeRuns([a, b], join(root, 'merged'))).toThrow(/dialog.palette--open--1440x900-light-en.*in two runs/);
    const c = run(root, 'c', [record('dialog.palette--open--1440x900-dark-en', 'dialog.palette', 'open', '1440x900-dark-en')], {
      build: 'def456',
    });
    expect(() => mergeRuns([a, c], join(root, 'merged'))).toThrow(/two builds/);
  });

  test('UXV-003 the output folder follows the safety rule of capture.ts', () => {
    // a folder of the repository that is not there: the rule refuses it before anything is made
    expect(() => mergeRuns([], join(import.meta.dir, 'not-a-cache', 'merged'))).toThrow(/inside a .cache folder/);
    expect(existsSync(join(import.meta.dir, 'not-a-cache'))).toBe(false);
    const root = cacheFolder();
    const shared = join(root, 'shared');
    mkdirSync(shared);
    writeFileSync(join(shared, 'keep.txt'), 'a file of someone else');
    expect(() => mergeRuns([], shared)).toThrow(/was not made by this tool/);
    expect(existsSync(join(shared, 'keep.txt'))).toBe(true);
  });
});
