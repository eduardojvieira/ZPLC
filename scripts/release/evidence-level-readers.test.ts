// Every reader of a board's support level knows the same three levels and the same evidence records (IO-015, REL-022).
// The Python library in firmware/zephyr/scripts/zplc_boards.py is the rule; the templates and scripts around it follow it.
import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import * as supportLevel from '../../packages/zplc-ide/src/boards/supportLevel';
import { presentFirmwareImage } from '../../packages/zplc-ide/src/boards/firmwareImage';
import { parseFirmwareImage, type FirmwareImage } from '../../packages/zplc-ide/electron/firmwareImagesProtocol';
import { boardSummarySchema, toolchainResultSchema } from '../../packages/zplc-ide/src/mcp/resultSchemas';
import {
  presentFirmwareBuildResult,
  presentToolchainInspectResult,
} from '../../packages/zplc-ide/src/components/settings/toolchainPresentation';
import { useAppSettings } from '../../packages/zplc-ide/src/store/useAppSettings';
import * as firmwareImages from './firmware-images';
import { collectRunResults } from './run-results';
import { renderReleaseNotes, type RunResults } from './release-notes';

const LEVELS = ['cross-build', 'serial-hil', 'human-hil'] as const;
type Level = (typeof LEVELS)[number];

const BOARD_ID = 'rpi-pico-rp2040';
const IDE_ID = 'rpi_pico';
const VERSION = '2.1.0';
const COMMIT = '0'.repeat(40);
const HASH = 'a'.repeat(64);
const EXCEPTION = { by: 'the coordinator', order: 'bench by serial port, version 2', date: '2026-12-28' };
const REPO = resolve(import.meta.dir, '..', '..');

const roots: string[] = [];
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

const record = (overrides: Record<string, unknown> = {}) => ({
  schema: 'zplc.hil-record/1',
  board_id: BOARD_ID,
  firmware_version: VERSION,
  commit: COMMIT,
  image_sha256: HASH,
  result: 'pass',
  evidence_level: 'hardware',
  evidence: 'hardware',
  ...overrides,
});

const recordsFor: Record<Level, Array<Record<string, unknown>>> = {
  'cross-build': [record({ result: 'fail' })],
  'serial-hil': [record({ evidence_level: 'serial-hil', evidence: 'serial-hil', exception: EXCEPTION })],
  'human-hil': [record()],
};

function writeRecords(label: string, records: Array<Record<string, unknown>>): { root: string; refs: string[] } {
  const root = mkdtempSync(join(tmpdir(), 'zplc-level-readers-'));
  roots.push(root);
  mkdirSync(join(root, 'records'), { recursive: true });
  const refs = records.map((value, index) => {
    const ref = `records/${label}-${index}.json`;
    writeFileSync(join(root, ref), JSON.stringify(value));
    return ref;
  });
  return { root, refs };
}

const PYTHON = `
import importlib.util, json, sys
from pathlib import Path
root = Path(sys.argv[1])
spec = importlib.util.spec_from_file_location("zplc_boards", root / "firmware/zephyr/scripts/zplc_boards.py")
library = importlib.util.module_from_spec(spec); spec.loader.exec_module(library)
board = json.loads(sys.argv[2])
print(json.dumps(library.support_level(board, Path(sys.argv[3]))["level"]))
`;

function pythonLevel(boardId: string, refs: string[], recordsRoot: string): string {
  const run = Bun.spawnSync(
    ['python3', '-B', '-c', PYTHON, REPO, JSON.stringify({ board_id: boardId, evidence_refs: refs }), recordsRoot],
    { stdout: 'pipe', stderr: 'pipe' },
  );
  if (run.exitCode !== 0) throw new Error(`zplc_boards.py failed: ${run.stderr.toString().trim()}`);
  return JSON.parse(run.stdout.toString()) as string;
}

const image = (level: Level): FirmwareImage => ({
  board: IDE_ID,
  boardId: BOARD_ID,
  displayName: 'Raspberry Pi Pico (RP2040)',
  file: `zplc-runtime-${VERSION}-rpi-pico-rp2040.uf2`,
  format: 'uf2',
  role: 'flash',
  sha256: HASH,
  bytes: 1000,
  evidenceLevel: level,
  learner: true,
  flash: { runner: 'uf2', address: null, args: { 'board-id': 'RPI-RP2' } },
  bundled: 'missing',
});

const toolchainPayload = (level: Level) => ({
  ok: true,
  summary: {
    scope: 'local-firmware-build-prerequisites',
    ready: true,
    checks: [
      'repository-manifest',
      'west',
      'python3',
      'cmake',
      'ninja',
      'zephyr-base',
      'zephyr-sdk',
      'arm-toolchain',
      'xtensa-toolchain',
    ].map((id) => ({ id, status: 'ready' })),
    boards: [
      ['rpi_pico', 'rpi_pico/rp2040'],
      ['waveshare_rp2040_zero', 'rp2040_zero/rp2040'],
      ['nucleo_h743zi', 'nucleo_h743zi/stm32h743xx'],
      ['stm32f746g_disco', 'stm32f746g_disco/stm32f746xx'],
      ['arduino_giga_r1', 'arduino_giga_r1/stm32h747xx/m7'],
      ['esp32s3_devkitc', 'esp32s3_devkitc/esp32s3/procpu'],
    ].map(([ideId, zephyrBoard]) => ({ ideId, zephyrBoard, validationLevel: level })),
  },
  evidence: { schemaVersion: 1, operation: 'toolchain-inspect', outcome: 'passed', diagnostics: [], artifacts: [] },
});

const buildPayload = (level: Level) => {
  const artifact = { kind: 'firmware-elf', sha256: HASH, byteLength: 52 };
  return {
    ok: true,
    summary: {
      schemaVersion: 1,
      scope: 'local-ephemeral-cross-build',
      sourceIdentity: 'unverified',
      board: { boardId: BOARD_ID, ideId: IDE_ID, zephyrBoard: 'rpi_pico/rp2040', validationLevel: level },
      artifact,
      output: { stdoutBytes: 0, stderrBytes: 0, truncated: false },
    },
    evidence: { schemaVersion: 1, operation: 'firmware-build', outcome: 'passed', diagnostics: [], artifacts: [artifact] },
  };
};

const notesInput = (level: Level): RunResults => ({
  schemaVersion: 1,
  version: VERSION,
  tag: `v${VERSION}`,
  commit: COMMIT,
  runUrl: 'https://github.com/example/zplc/actions/runs/1',
  jobs: [],
  assets: [
    {
      name: `zplc-runtime-${VERSION}-rpi-pico-rp2040.uf2`,
      platform: 'firmware',
      job: 'build-firmware',
      signing: 'unsigned',
      evidenceLevel: level,
      checks: { signature: 'not-run', launch: 'not-run', install: 'not-run' },
    },
  ],
  suites: [],
  knownFailures: [],
  channels: [],
  changes: [],
  knownIssues: [],
});

const LEVEL_TEXT: Record<Level, string> = {
  'cross-build': 'cross-build (the firmware builds for the board and fits its flash and RAM budget; no run on the board has passed)',
  'serial-hil':
    'serial-hil (a program ran the bench image that the record names, not this file, on the real board ' +
    'through its serial port, and it passed; nobody measured an output from outside)',
  'human-hil': 'human-hil (a person ran a recorded procedure on the board, and the record names the firmware version and image it covers)',
};

function runResultsFor(level: Level, root: string): RunResults {
  const bundle = join(root, 'bundle');
  mkdirSync(bundle, { recursive: true });
  const file = `zplc-runtime-${VERSION}-rpi-pico-rp2040.uf2`;
  writeFileSync(
    join(bundle, 'release-evidence-firmware.json'),
    JSON.stringify({
      schemaVersion: 1,
      version: VERSION,
      tag: `v${VERSION}`,
      commitSha: COMMIT,
      artifacts: [{ name: file, byteLength: 1, sha256: HASH }],
    }),
  );
  writeFileSync(
    join(bundle, `zplc-runtime-${VERSION}.manifest.json`),
    JSON.stringify({ schema: 'zplc.firmware-release/1', images: [{ file, evidenceLevel: level }] }),
  );
  return collectRunResults({
    version: VERSION,
    tag: `v${VERSION}`,
    commit: COMMIT,
    runUrl: 'https://github.com/example/zplc/actions/runs/1',
    evidenceDirectory: bundle,
    junit: [],
    expectedFailures: [],
    status: {},
    channels: [],
    needs: { 'build-firmware': { result: 'success' } },
  });
}

describe('every reader of the support level knows the same three levels (IO-015, REL-022)', () => {
  test('the IDE and the release scripts list the same three levels', () => {
    expect((supportLevel as { SUPPORT_LEVELS?: readonly string[] }).SUPPORT_LEVELS).toEqual([...LEVELS]);
    expect((firmwareImages as { EVIDENCE_LEVELS?: readonly string[] }).EVIDENCE_LEVELS).toEqual([...LEVELS]);
  });

  for (const level of LEVELS) {
    test(`every reader answers ${level}`, async () => {
      const { root, refs } = writeRecords(level, recordsFor[level]);
      const parsed = refs.map((ref) => JSON.parse(readFileSync(join(root, ref), 'utf8')) as unknown);
      const pairs = refs.map((ref, index) => [ref, parsed[index]!] as const);

      expect(pythonLevel(BOARD_ID, refs, root)).toBe(level);
      expect(supportLevel.supportLevelFromRecords(BOARD_ID, pairs).level).toBe(level);
      expect(await supportLevel.supportLevelFromFiles(BOARD_ID, refs, async (ref) => readFileSync(join(root, ref), 'utf8'))).toBe(level);

      expect(firmwareImages.manifestLevel(level)).toBe(level);
      expect(parseFirmwareImage(image(level), 'missing')?.evidenceLevel).toBe(level);

      const before = useAppSettings.getState().settings.language;
      try {
        for (const language of ['en', 'es'] as const) {
          useAppSettings.getState().update({ language });
          const shown = presentFirmwareImage(
            { status: 'available', version: VERSION, commit: COMMIT, folder: '/opt/ZPLC/resources/firmware', images: [image(level)] },
            IDE_ID,
            { version: VERSION, platform: 'linux' },
          );
          expect(shown.kind).toBe('ready');
          if (shown.kind === 'ready') expect(shown.evidence.startsWith(level)).toBe(true);
        }
      } finally {
        useAppSettings.getState().update({ language: before });
      }

      expect(
        boardSummarySchema.safeParse({
          boardId: BOARD_ID,
          ideId: IDE_ID,
          zephyrBoard: 'rpi_pico/rp2040',
          validationLevel: level,
        }).success,
      ).toBe(true);
      const toolchain = toolchainResultSchema.safeParse(toolchainPayload(level));
      expect(toolchain.success && toolchain.data.summary.boards[0]?.validationLevel).toBe(level);

      expect(presentToolchainInspectResult(toolchainPayload(level)).kind).toBe('ready');
      expect(presentFirmwareBuildResult(buildPayload(level)).kind).toBe('success');

      const notes = renderReleaseNotes(notesInput(level));
      expect(notes).toContain(`Evidence level of the board: ${LEVEL_TEXT[level]}`);

      const results = runResultsFor(level, root);
      expect(results.assets.find((asset) => asset.name === `zplc-runtime-${VERSION}-rpi-pico-rp2040.uf2`)?.evidenceLevel).toBe(level);
    });
  }
});

describe('a record that gives nothing keeps the board at cross-build in Python and in TypeScript alike', () => {
  const cases: Array<[string, Record<string, unknown>]> = [
    ['a serial-hil record without its exception', record({ evidence_level: 'serial-hil', evidence: 'serial-hil' })],
    [
      'a serial-hil record missing a field of its exception',
      record({
        evidence_level: 'serial-hil',
        evidence: 'serial-hil',
        exception: { by: EXCEPTION.by, order: EXCEPTION.order },
      }),
    ],
    [
      'a serial-hil record with a blank field of its exception',
      record({
        evidence_level: 'serial-hil',
        evidence: 'serial-hil',
        exception: { ...EXCEPTION, by: ' ' },
      }),
    ],
    ['a serial-hil record without its evidence', record({ evidence_level: 'serial-hil', exception: EXCEPTION })],
    [
      'a serial-hil record whose evidence says hardware',
      record({ evidence_level: 'serial-hil', evidence: 'hardware', exception: EXCEPTION }),
    ],
    ['a serial-hil record whose level says hardware', record({ evidence_level: 'hardware', evidence: 'serial-hil', exception: EXCEPTION })],
    [
      'a serial-hil record without evidence_level',
      Object.fromEntries(
        Object.entries(record({ evidence: 'serial-hil', exception: EXCEPTION })).filter(([key]) => key !== 'evidence_level'),
      ),
    ],
    [
      'a serial-hil record that names an emulator',
      record({
        evidence_level: 'serial-hil',
        evidence: 'serial-hil',
        exception: EXCEPTION,
        emulator: { name: 'rp2040js', version: '1', patch_sha256: null },
      }),
    ],
    [
      'a failing serial-hil record',
      record({
        evidence_level: 'serial-hil',
        evidence: 'serial-hil',
        exception: EXCEPTION,
        result: 'fail',
      }),
    ],
    ['a failing hardware record', record({ result: 'fail' })],
    ['a hardware record that carries an exception', record({ exception: EXCEPTION })],
    ['a hardware record of another board', record({ board_id: 'rpi-pico-rp2040-other' })],
    [
      'a serial-hil record of another board',
      record({
        evidence_level: 'serial-hil',
        evidence: 'serial-hil',
        exception: EXCEPTION,
        board_id: 'rpi-pico-rp2040-other',
      }),
    ],
  ];

  for (const [name, value] of cases) {
    test(name, async () => {
      const { root, refs } = writeRecords('negative', [value]);
      expect(pythonLevel(BOARD_ID, refs, root)).toBe('cross-build');
      expect(supportLevel.supportLevelFromRecords(BOARD_ID, [[refs[0]!, value]]).level).toBe('cross-build');
      expect(await supportLevel.supportLevelFromFiles(BOARD_ID, refs, async (ref) => readFileSync(join(root, ref), 'utf8'))).toBe(
        'cross-build',
      );
    });
  }
});
