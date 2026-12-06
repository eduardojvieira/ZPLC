import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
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
    const dialogs = readFileSync(join(out, 'sheet-dialogs-01.html'), 'utf8');
    expect(dialogs).toContain('dialog.palette--open--1440x900-dark-es.png');
    expect(dialogs).toContain('dialog.palette--open--1440x900-light-en.png');
    expect(dialogs).not.toContain('lesson.');
    expect(readFileSync(join(out, 'sheet-lessons-01.html'), 'utf8')).toContain('lesson.ld-no-nc-contacts.reading');
    expect(readFileSync(join(out, 'sheet-the-3d-view-scenes-and-conditions-01.html'), 'utf8')).toContain('plant3d.merge-lines');
    const defects = readFileSync(join(out, 'defects.md'), 'utf8');
    expect(defects).toContain('| dialog.palette | open | 1440x900-light-en | clip | button.run: cut by its container by 12 px |');
  });

  test('UXV-003 a sheet holds at most 8 pictures, one index links every sheet in order, and no file reaches 8 MB', () => {
    const root = cacheFolder();
    const dialogs = Array.from({ length: 9 }, (_, at) =>
      record(`dialog.palette--open--${1000 + at}x900-light-en`, 'dialog.palette', 'open', `${1000 + at}x900-light-en`),
    );
    const lessons = Array.from({ length: 10 }, (_, at) =>
      record(
        `lesson.ld-no-nc-contacts.reading--${1000 + at}x900-light-es`,
        'lesson.ld-no-nc-contacts',
        'shown',
        `${1000 + at}x900-light-es`,
      ),
    );
    const out = join(root, 'merged');

    mergeRuns([run(root, 'a', [...dialogs, ...lessons], { build: 'abc123' })], out);

    const sheets = readdirSync(out).filter((file) => file.endsWith('.html') && file !== 'index.html');
    expect(sheets.sort()).toEqual(['sheet-dialogs-01.html', 'sheet-dialogs-02.html', 'sheet-lessons-01.html', 'sheet-lessons-02.html']);
    for (const sheet of sheets) expect(readFileSync(join(out, sheet), 'utf8').match(/<img /g)!.length).toBeLessThanOrEqual(8);
    expect(readFileSync(join(out, 'sheet-dialogs-01.html'), 'utf8').match(/<img /g)).toHaveLength(8);
    const index = readFileSync(join(out, 'index.html'), 'utf8');
    const links = [...index.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
    expect(links).toEqual(['sheet-dialogs-01.html', 'sheet-dialogs-02.html', 'sheet-lessons-01.html', 'sheet-lessons-02.html']);
    for (const file of readdirSync(out)) expect(statSync(join(out, file)).size).toBeLessThan(8 * 1024 * 1024);
  });

  test('UXV-003 a picture of 8 MB fails the merge, and the error names it', () => {
    const root = cacheFolder();
    const big = record('dialog.palette--open--1440x900-light-en', 'dialog.palette', 'open', '1440x900-light-en');
    const folder = run(root, 'a', [big], { build: 'abc123' });
    writeFileSync(join(folder, big.file), Buffer.alloc(8 * 1024 * 1024));
    expect(() => mergeRuns([folder], join(root, 'merged'))).toThrow(/dialog\.palette--open--1440x900-light-en\.png .*8 MB/);
  });

  test('UXV-007 every lesson capture carries its module and kind, and the lesson sheets go by module and say both', () => {
    const root = cacheFolder();
    const lesson = (id: string, kind: string) =>
      record(`lesson.${id}.${kind}--1440x900-light-en`, `lesson.${id}`, 'shown', '1440x900-light-en');
    const out = join(root, 'merged');

    // ld-no-nc-contacts is in module 2 and first-blink-simulation in module 0: the name order is the other way round
    mergeRuns(
      [run(root, 'a', [lesson('ld-no-nc-contacts', 'exercise'), lesson('first-blink-simulation', 'reading')], { build: 'abc' })],
      out,
    );

    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')) as { captures: CaptureRecord[] };
    const blink = manifest.captures.find((capture) => capture.name.startsWith('lesson.first-blink-simulation'))!;
    expect(blink.module).toEqual({
      number: 0,
      title: 'Getting ready: a tour of ZPLC, the simulation and, for hardware, checking your board',
    });
    expect(blink.kind).toBe('reading');
    const contacts = manifest.captures.find((capture) => capture.name.startsWith('lesson.ld-no-nc-contacts'))!;
    expect(contacts.module?.number).toBe(2);
    expect(contacts.kind).toBe('exercise');
    const sheet = readFileSync(join(out, 'sheet-lessons-01.html'), 'utf8');
    expect(sheet.indexOf('lesson.first-blink-simulation')).toBeLessThan(sheet.indexOf('lesson.ld-no-nc-contacts'));
    expect(sheet).toContain('<p class="fact">Module 0: Getting ready');
    expect(sheet).toContain('Module 2: Boolean logic and latching');
    expect(sheet).toMatch(/Module 0:[^<]*<\/p><p class="fact">reading/);
    expect(sheet).toMatch(/Module 2:[^<]*<\/p><p class="fact">exercise/);
  });

  test('UXV-003 the unchecked lists move to paged side files under 8 MB, each capture points to its own, and nothing is lost', () => {
    const root = cacheFolder();
    // 12 captures of about 1 MB of unchecked entries each: about 12 MB in all, more than one file may hold
    const entries = (at: number) => Array.from({ length: 9000 }, (_, n) => ({ where: `div.row-${at}-${n} > span`, reason: 'covered' }));
    const captures = Array.from({ length: 12 }, (_, at) =>
      record(`dialog.palette--open--${1000 + at}x900-light-en`, 'dialog.palette', 'open', `${1000 + at}x900-light-en`, {
        unchecked: entries(at),
      }),
    );
    const out = join(root, 'merged');

    mergeRuns([run(root, 'a', captures, { build: 'abc' })], out);

    for (const file of readdirSync(out)) expect(statSync(join(out, file)).size).toBeLessThan(8 * 1024 * 1024);
    const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')) as {
      captures: Array<CaptureRecord & { uncheckedIn?: string }>;
    };
    const sides = readdirSync(out).filter((file) => /^unchecked-dialogs-\d+\.json$/.test(file));
    expect(sides.length).toBeGreaterThan(1);
    for (const capture of manifest.captures) {
      expect(capture.unchecked).toBeUndefined();
      expect(sides).toContain(capture.uncheckedIn!);
      const side = JSON.parse(readFileSync(join(out, capture.uncheckedIn!), 'utf8')) as Record<string, unknown>;
      expect(side[capture.name]).toEqual(entries(Number(capture.condition.slice(0, 4)) - 1000));
    }
  });

  test('UXV-003 any written file of 8 MB or more fails the merge', () => {
    const root = cacheFolder();
    const huge = Array.from({ length: 90000 }, (_, n) => ({
      where: `div.row-${n} > span > b`,
      reason: 'hidden by its scroller or outside',
    }));
    const one = record('dialog.palette--open--1440x900-light-en', 'dialog.palette', 'open', '1440x900-light-en', { unchecked: huge });
    expect(() => mergeRuns([run(root, 'a', [one], { build: 'abc' })], join(root, 'merged'))).toThrow(/unchecked-dialogs-01\.json .*8 MB/);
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

describe('merge:uxv refuses a pass without its 3D set (F-073)', () => {
  const merge = (out: string, runs: string[]) =>
    Bun.spawnSync([process.execPath, join(import.meta.dir, 'merge.ts'), '--out', out, ...runs], { stdout: 'pipe', stderr: 'pipe' });
  const surface = record('dialog.palette--open--1440x900-light-en', 'dialog.palette', 'open', '1440x900-light-en');
  const frame = record(
    'plant3d.belt-to-sensor--working--1280x720-light-medium',
    'plant3d.belt-to-sensor',
    'working',
    '1280x720-light-medium',
  );

  test('a set of runs with no 3D set, or a 3D set of 0 frames, is refused with a message that says so', () => {
    const root = cacheFolder();
    const surfaces = run(root, 's', [surface], { build: 'abc123' });
    const empty3d = run(root, 'plant-3d', [], { build: 'abc123' });
    for (const runs of [[surfaces], [surfaces, empty3d]]) {
      const result = merge(join(root, `merged-${runs.length}`), runs);
      expect(result.exitCode).not.toBe(0);
      expect(result.stderr.toString()).toContain('no frame of the 3D set');
      expect(existsSync(join(root, `merged-${runs.length}`))).toBe(false);
    }
  });

  test('a set of runs with 3D frames is merged', () => {
    const root = cacheFolder();
    const result = merge(join(root, 'merged'), [
      run(root, 's', [surface], { build: 'abc123' }),
      run(root, '3d', [frame], { build: 'abc123' }),
    ]);
    expect(result.exitCode).toBe(0);
    expect(existsSync(join(root, 'merged', 'index.html'))).toBe(true);
  });
});

describe('the 3D frames on the merged sheets (F-073)', () => {
  test('each 3D frame says its scene, window shape, quality, display mode and reduced motion', () => {
    const root = cacheFolder();
    const frames = [
      record('plant3d.merge-lines--working--1280x720-dark-low', 'plant3d.merge-lines', 'working', '1280x720-dark-low'),
      record(
        'plant3d.merge-lines--working--1280x720-light-medium-reduced-motion',
        'plant3d.merge-lines',
        'working',
        '1280x720-light-medium-reduced-motion',
      ),
    ];
    const out = join(root, 'merged');
    mergeRuns([run(root, '3d', frames, { build: 'abc123' })], out);
    const html = readdirSync(out)
      .filter((file) => file.endsWith('.html'))
      .map((file) => readFileSync(join(out, file), 'utf8'))
      .join('\n');
    expect(html).toContain('scene merge-lines; shape 1280x720; quality low; display mode dark; reduced motion no');
    expect(html).toContain('scene merge-lines; shape 1280x720; quality medium; display mode light; reduced motion yes');
    expect(html).toContain('<p class="fact">scene merge-lines; shape 1280x720; quality low; display mode dark; reduced motion no</p>');
  });
});
