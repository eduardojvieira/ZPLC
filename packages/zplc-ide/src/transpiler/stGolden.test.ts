/**
 * The guard of LNG-029 and LNG-030: the Structured Text generated for every FBD diagram and every Ladder file of the repository,
 * and for one synthetic diagram per function FBD placed before LNG-029 and one synthetic rung per Ladder box, stays identical byte
 * for byte. The golden was recorded on the code before the change.
 *
 * The rule (owner, 2026-12-25): the golden watches the translator, so an entry is recorded again only when its diagram changed on
 * purpose, and every commit that records shows that the entries it changes are those of the diagrams that changed, and no other:
 *
 *   ZPLC_RECORD_ST_GOLDEN=1 bun test src/transpiler/stGolden.test.ts     records, in packages/zplc-ide
 *   bun tools/ci/reference-records.ts <before> [<after>]                 shows it, and fails when an entry has no diagram that changed
 *
 * When the translator itself changes, the entries that change need a decision of the owner.
 */
import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

import { transpileToST, type PLCLanguage } from '../compiler';
import type { ProjectSourceFile } from '../models/projectBlocks';
import { collectProjectBlocks } from '../models/projectBlocks';
import { box, coil, contact, ldFile, variable } from './ldFunctionFixture';

const ROOT = resolve(import.meta.dir, '../../../..');
const GOLDEN = join(import.meta.dir, 'golden', 'st-golden.json');
const SCANNED = ['packages/zplc-ide/lessons', 'packages/zplc-ide/projects', 'conformance/lng', 'tools/hil'];

/**
 * Files that were refused only because FBD did not place a standard function (SQRT). D-37 removed that premise: the case now places a
 * COMM_PUBLISH, which the transpiler translates and the build refuses by name, so it is no longer the file the golden recorded.
 */
const NOW_TRANSLATED = new Set(['conformance/lng/lng-002-fbd-catalogue-type-not-buildable.fbd.json']);

interface Entry {
  sha256: string;
  success: boolean;
  text: string;
}

function walk(dir: string): string[] {
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? (name === 'node_modules' ? [] : walk(path)) : [path];
    });
}

/** The ST sources of the project a file belongs to (the folder of its zplc.json, else its own folder): the blocks it may place. */
function projectSources(file: string): ProjectSourceFile[] {
  let dir = dirname(file);
  for (let up = dir; up.startsWith(ROOT) && up !== ROOT; up = dirname(up)) {
    if (existsSync(join(up, 'zplc.json'))) {
      dir = up;
      break;
    }
  }
  const files = dir === dirname(file) ? readdirSync(dir).map((name) => join(dir, name)) : walk(dir);
  return files
    .filter((path) => path.endsWith('.st'))
    .map((path) => ({ name: path, path, content: readFileSync(path, 'utf8'), language: 'ST' }));
}

function entry(content: string, language: PLCLanguage, sources: ProjectSourceFile[] = []): Entry {
  const result = transpileToST(content, language, undefined, collectProjectBlocks(sources));
  const text = result.success ? result.source : result.errors.join('\n');
  return { sha256: createHash('sha256').update(text).digest('hex'), success: result.success, text };
}

// =============================================================================
// Synthetic fixtures: the functions no file of the repository places (FBD MAX, NAND, NOR, MOD) and every Ladder box
// =============================================================================

const port = (name: string, type = 'ANY') => ({ name, type });

function fbdFixture(type: string, pins: Array<[string, string]>): string {
  const local = pins.map(([pin, pinType]) => ({ name: `V_${pin}`, type: pinType }));
  const resultType = pins.some(([, t]) => t === 'BOOL') && type !== 'SEL' ? 'BOOL' : 'INT';
  const blocks: unknown[] = [
    { id: 'blk', type, position: { x: 200, y: 0 } },
    { id: 'sink', type: 'output', variableName: 'Result', position: { x: 400, y: 0 }, inputs: [port('IN')], outputs: [] },
    ...pins.map(([pin], index) => ({
      id: `src${index}`,
      type: 'input',
      variableName: `V_${pin}`,
      position: { x: 0, y: index * 60 },
      inputs: [port('IN')],
      outputs: [port('OUT')],
    })),
  ];
  const connections = [
    ...pins.map(([pin], index) => ({ id: `w${index}`, from: { block: `src${index}`, port: 'OUT' }, to: { block: 'blk', port: pin } })),
    { id: 'wout', from: { block: 'blk', port: 'OUT' }, to: { block: 'sink', port: 'IN' } },
  ];
  return JSON.stringify({
    name: `Fixture_${type}`,
    variables: { local, inputs: [], outputs: [{ name: 'Result', type: resultType }] },
    blocks,
    connections,
  });
}

const INTS: Array<[string, string]> = [
  ['IN1', 'INT'],
  ['IN2', 'INT'],
];
const BOOLS: Array<[string, string]> = [
  ['IN1', 'BOOL'],
  ['IN2', 'BOOL'],
];
const FBD_FIXTURES: Record<string, string> = {
  MAX: fbdFixture('MAX', INTS),
  MIN: fbdFixture('MIN', INTS),
  LIMIT: fbdFixture('LIMIT', [
    ['MN', 'INT'],
    ['IN', 'INT'],
    ['MX', 'INT'],
  ]),
  SEL: fbdFixture('SEL', [
    ['G', 'BOOL'],
    ['IN0', 'INT'],
    ['IN1', 'INT'],
  ]),
  NAND: fbdFixture('NAND', BOOLS),
  NOR: fbdFixture('NOR', BOOLS),
  ABS: fbdFixture('ABS', [['IN', 'INT']]),
  MOD: fbdFixture('MOD', INTS),
};

const LD_BOXES: Record<string, string[]> = {
  GT: ['A', 'B'],
  GE: ['A', 'B'],
  EQ: ['A', 'B'],
  NE: ['A', 'B'],
  LE: ['A', 'B'],
  LT: ['A', 'B'],
  ADD: ['A', 'B'],
  SUB: ['A', '5'],
  MUL: ['A', 'B'],
  DIV: ['A', 'B'],
  MOD: ['A', 'B'],
  MOVE: ['A'],
  LIMIT: ['0', 'A', 'B'],
  MIN: ['A', 'B'],
  MAX: ['A', 'B'],
};
const COMPARES = new Set(['GT', 'GE', 'EQ', 'NE', 'LE', 'LT']);
const LD_FIXTURES: Record<string, string> = Object.fromEntries(
  Object.entries(LD_BOXES).map(([name, operands]) => [
    name,
    JSON.stringify(
      ldFile(
        {
          local: [variable('A', 'INT'), variable('B', 'INT'), variable('Sum', 'INT'), variable('Start', 'BOOL'), variable('Lamp', 'BOOL')],
        },
        contact('c1', 'Start'),
        COMPARES.has(name) ? box('f1', name, operands) : box('f1', name, operands, 'Sum'),
        coil('k1', 'Lamp'),
      ),
    ),
  ]),
);

function current(): Record<string, Entry> {
  const entries: Record<string, Entry> = {};
  for (const folder of SCANNED) {
    for (const path of walk(join(ROOT, folder))) {
      const language = path.endsWith('.fbd.json') ? 'FBD' : path.endsWith('.ld.json') ? 'LD' : undefined;
      if (language)
        // the golden keys are POSIX paths; path.relative gives the separator of the platform (a backslash on Windows)
        entries[relative(ROOT, path).split(sep).join('/')] = entry(readFileSync(path, 'utf8'), language, projectSources(path));
    }
  }
  for (const [name, content] of Object.entries(FBD_FIXTURES)) entries[`fixture/fbd/${name}`] = entry(content, 'FBD');
  for (const [name, content] of Object.entries(LD_FIXTURES)) entries[`fixture/ld/${name}`] = entry(content, 'LD');
  return entries;
}

describe('LNG-029 the ST of every existing diagram, and of every rung for the Ladder half, is identical byte for byte', () => {
  const now = current();
  const recorded = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, Entry>;
  // a file of NOW_TRANSLATED keeps the entry that was recorded: its test reads that it was refused
  const kept = Object.fromEntries(Object.entries(recorded).filter(([key]) => NOW_TRANSLATED.has(key)));
  if (process.env.ZPLC_RECORD_ST_GOLDEN === '1') writeFileSync(GOLDEN, `${JSON.stringify({ ...now, ...kept }, null, 2)}\n`);
  const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, Entry>;

  // 173 = the 167 files recorded for LNG-029 plus six new reading figures of course column 1 (owner 2026-11-26), recorded by this
  // test's own code with every earlier entry unchanged: ld-scan-cycle/reading/capper-chain, ld-no-nc-contacts/reading/tank-fill,
  // ld-series-parallel/reading/compressor, seal-in-ladder/reading/booth-extractor,
  // boolean-logic-two-hand-guard-ladder/reading/diverter-flap and set-reset-alarm-latch-ladder/reading/tank-filling.
  // 174 adds ld-analog-scaling/reading/pump-command, the module 4 figure of the same course column 1 (owner 2026-11-26).
  // 175 adds one-logic-five-languages/reading/warning-beacon, the module 9 figure of the same course column 1.
  // 183 adds the eight Ladder figures of the 2.1 plant readings (course T6, under the same 2026-11-26 decision): reading/ of
  // plant-belt-to-sensor-ladder, -belt-transfer-, -colour-separation-, -counted-queue-, -height-chain-, -latch-two-sensors-,
  // -merge-lines- and -weight-sorting-ladder; every earlier entry unchanged.
  // 184 adds plant-estop-interlocks-ladder/reading/compressor (2.1 plant readings, same 2026-11-26 decision); every earlier entry
  // unchanged.
  // 185 adds plant-manual-auto-ladder/reading/ticket-machine (2.1 plant readings, same 2026-11-26 decision); every earlier entry unchanged.
  // 192 adds the four diagrams of the starter and the solution of timer-pulse-tp-ladder and counter-down-up-down-ladder (course T8,
  // the owner's decision for T8: new entries only, every earlier entry unchanged byte for byte) and the three Ladder figures of
  // their readings (same 2026-11-26 decision as the plant readings): timer-pulse-tp-ladder/reading/soap-dispenser,
  // counter-down-up-down-ladder/reading/snack-machine and counter-down-up-down-ladder/reading/shelf.
  // 195 adds the two diagrams of the starter and the solution of pressure-scaling-ladder (the lesson that closes module 4 of the
  // Ladder path, owner 2026-12-04: new entries only, every earlier entry unchanged byte for byte) and the Ladder figure of its
  // reading, pressure-scaling-ladder/reading/freezer (same 2026-11-26 decision).
  // 198 adds the two diagrams of the starter and the solution of step-sequence-ladder (the 2.1 lesson that ends module 5 of the
  // ladder path, owner 2026-12-04 L1173: new entries only, every earlier entry unchanged byte for byte) and the Ladder figure of
  // its reading (same 2026-11-26 decision): step-sequence-ladder/reading/coffee-machine.
  // 201 adds the two diagrams of the starter and the solution of spray-booth-ladder, the lesson that closes module 7 of the ladder
  // path (owner, logbook L1173: new entries only, every earlier entry unchanged byte for byte), and the Ladder figure of its reading
  // (same 2026-11-26 decision): spray-booth-ladder/reading/rinse-arch.
  it('covers the 201 files and the 23 synthetic fixtures', () => {
    const keys = Object.keys(golden);
    expect(keys.filter((key) => !key.startsWith('fixture/')).length).toBe(201);
    expect(keys.filter((key) => key.startsWith('fixture/')).length).toBe(23);
    expect(Object.keys(now).sort()).toEqual(keys.sort());
  });

  it('every synthetic fixture translates', () => {
    for (const [key, value] of Object.entries(golden)) if (key.startsWith('fixture/')) expect([key, value.success]).toEqual([key, true]);
  });

  for (const [key, value] of Object.entries(golden)) {
    it(key, () => {
      if (NOW_TRANSLATED.has(key)) {
        // it was refused because FBD placed no SQRT; by D-37 it is a case the build refuses, and nothing that translated before changes
        expect([value.success, now[key]?.success]).toEqual([false, true]);
        return;
      }
      expect(now[key]?.text).toBe(value.text);
      expect(now[key]?.sha256).toBe(value.sha256);
    });
  }
});
