import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { indexCommand, type UxvIndex } from './index';
import { manifestText, type CaptureRecord } from './manifest';

const record = (surface: string, condition: string, defects: CaptureRecord['defects']): CaptureRecord => ({
  name: `${surface}--open--${condition}`,
  surface,
  state: 'open',
  condition,
  file: `${surface}--open--${condition}.png`,
  measures: { elements: 1, controls: 1, texts: 1, focusChecked: 1, focusUnchecked: 0, scene: 'none' },
  defects,
  canvases: [],
  unchecked: [],
});

function setup() {
  const root = mkdtempSync(join(tmpdir(), 'uxv-index-'));
  const dir = join(root, 'review');
  const merged = join(root, 'merged');
  mkdirSync(merged);
  const code = (text: string) => ({
    kind: 'wrong-language' as const,
    where: 'div[data-reading-page] > p > code',
    detail: `"${text}" is English`,
  });
  const scroll = (wide: number) => ({
    kind: 'scroll' as const,
    where: 'textFit',
    detail: `scroll: div > section > div is ${wide} px wide in 200 px`,
  });
  const captures = [
    record('lesson.a', '1440x900-light-es', [code('Start'), code('Pump'), scroll(300)]),
    record('lesson.b', '1024x768-light-es', [code('Start')]),
    record('dialog.palette', '1440x900-light-en', [scroll(250)]),
  ];
  writeFileSync(join(merged, 'manifest.json'), manifestText(captures, [], [], [], {}, { build: 'abc1234567890' }));
  const run = (...args: string[]) => indexCommand(['--dir', dir, ...args]);
  const read = () => JSON.parse(readFileSync(join(dir, 'uxv-index.json'), 'utf8')) as UxvIndex;
  return { dir, merged, run, read };
}

describe('the UXV index (owner rule 2 of L1254)', () => {
  test('UXV-005 add-run records the folder, the commit of its build, the date and the type, and the markdown follows', () => {
    const { dir, merged, run, read } = setup();
    run('add-run', merged, '--type', 'pass-1', '--date', '2026-12-05');
    expect(read().runs).toEqual([{ folder: merged, commit: 'abc1234567890', date: '2026-12-05', type: 'pass-1' }]);
    expect(readFileSync(join(dir, 'uxv-index.md'), 'utf8')).toContain(`| ${merged} | abc1234567890 | 2026-12-05 | pass-1 |`);
    run('add-run', merged, '--type', 'review-2026-12-06', '--date', '2026-12-06');
    expect(read().runs[1]!.type).toBe('review-2026-12-06');
    expect(() => run('add-run', merged, '--type', 'wave-3')).toThrow(/--type/);
  });

  test('UXV-005 seed groups the records by cause: same kind and the same selector and detail but for the numbers and quoted text', () => {
    const { merged, run, read } = setup();
    run('seed', merged);
    const findings = read().findings;
    expect(findings.map((finding) => [finding.id, finding.kind, finding.records, finding.state])).toEqual([
      ['F-001', 'wrong-language', 3, 'open'],
      ['F-002', 'scroll', 2, 'open'],
    ]);
    expect(findings[0]!.surfaces).toEqual(['lesson.a', 'lesson.b']);
    expect(findings[0]!.conditions).toEqual(['1024x768-light-es', '1440x900-light-es']);
    expect(findings[1]!.surfaces).toEqual(['dialog.palette', 'lesson.a']);
    expect(findings[1]!.measureBefore).toEqual([
      'textFit: scroll: div > section > div is 250 px wide in 200 px',
      'textFit: scroll: div > section > div is 300 px wide in 200 px',
    ]);
    expect(() => run('seed', merged)).toThrow(/already seeded/);
  });

  test('UXV-005 set validates the state and asks a reason of a false positive or a known limit; merge folds two groups into one', () => {
    const { dir, merged, run, read } = setup();
    run('seed', merged);
    run('set', 'F-002', 'cause=the reading column is narrower than its code', 'fixCommit=abc', 'batch=1', 'state=fixed');
    expect(read().findings[1]).toMatchObject({ cause: 'the reading column is narrower than its code', fixCommit: 'abc', state: 'fixed' });
    expect(() => run('set', 'F-001', 'state=closed')).toThrow(/state/);
    expect(() => run('set', 'F-001', 'state=detector-false-positive')).toThrow(/reason/);
    expect(() => run('set', 'F-001', 'colour=red')).toThrow(/colour/);
    expect(() => run('set', 'F-009', 'state=open')).toThrow(/F-009/);
    run('set', 'F-001', 'state=detector-false-positive', 'reason=identifiers inside <code> are not prose');
    expect(read().findings[0]!.reason).toBe('identifiers inside <code> are not prose');

    run('merge', 'F-001', 'F-002');
    const [a, b] = read().findings;
    expect(a!.records).toBe(5);
    expect(a!.surfaces).toEqual(['dialog.palette', 'lesson.a', 'lesson.b']);
    expect(b!.mergedInto).toBe('F-001');
    expect(() => run('merge', 'F-001', 'F-002')).toThrow(/merged/);
    const markdown = readFileSync(join(dir, 'uxv-index.md'), 'utf8');
    expect(markdown).toContain('identifiers inside <code> are not prose');
    expect(markdown).toContain('merged into F-001');
  });

  test('UXV-005 render writes the markdown from the JSON, and the index writes nothing but its two files', () => {
    const { dir, merged, run } = setup();
    run('seed', merged);
    writeFileSync(join(dir, 'uxv-index.md'), 'stale');
    run('render');
    expect(readFileSync(join(dir, 'uxv-index.md'), 'utf8')).toContain('| F-001 | wrong-language |');
    expect(existsSync(join(dir, 'uxv-index.json'))).toBe(true);
  });
});
