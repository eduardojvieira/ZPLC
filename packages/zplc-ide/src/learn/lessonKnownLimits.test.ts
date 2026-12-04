import { afterAll, beforeAll, describe, expect } from 'bun:test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { lessonCheck } from './lessonCheck';
import { PROJECTS_DIRECTORY, loadLessonPackages } from './lessonPackageFiles';

/**
 * Known limits of the lesson grade in 2.1.0, pinned as they are today so a change shows up here.
 *
 * A12 (specs/012-zplc-2-1-plant-simulation/course-outline.md): the st-strings scenario reads only the BOOL lamps Fits and
 * LineOk, and LineOk is written by the learner's program from Panel.Ok, so the grade does not force the program to build
 * the text. The two programs below pass 16 of 16. In 2.2 a scenario condition reads AlarmText.Line, and both move to
 * the `wrong` list of lessons/st-strings/checks.json.
 *
 * A12 also holds for pressure-scaling-ladder: its scenario reads only the BOOL outputs Compressor and LowAir, so a program with
 * no scaling rung, whose limits are written in counts (2720, 3360 and 1920 for 6.0, 8.0 and 3.5 bar), passes 18 of 18. In 2.2 a
 * scenario condition reads Pressure, and it moves to the `wrong` list of lessons/pressure-scaling-ladder/checks.json.
 */

const SWITCHES = 'Case1 := Case1, Case2 := Case2, Case3 := Case3, Case4 := Case4, Case5 := Case5, Case6 := Case6, Standby := Standby';
const program = (body: string) =>
  `PROGRAM AlarmText
VAR_INPUT
    Case1 AT %I0.0 : BOOL; Case2 AT %I0.1 : BOOL; Case3 AT %I0.2 : BOOL; Case4 AT %I0.3 : BOOL; Case5 AT %I0.4 : BOOL; Case6 AT %I0.5 : ` +
  `BOOL; Standby AT %I0.6 : BOOL;
END_VAR
VAR_OUTPUT
    Fits AT %QX0.0 : BOOL; LineOk AT %QX0.1 : BOOL;
END_VAR
VAR Bench : AlarmBench; Panel : PanelCheck; Line : STRING[8]; END_VAR
${body}
END_PROGRAM
`;

const A12_PROGRAMS = {
  // One literal line per alarm instead of a text built with CONCAT.
  hard: program(`Bench(${SWITCHES});
IF Case1 AND Standby THEN Line := 'PUMP-06';
ELSIF Case1 THEN Line := 'PUMP-05';
ELSIF Case2 AND Standby THEN Line := 'PUMP-43';
ELSIF Case2 THEN Line := 'PUMP-42';
ELSIF Case3 AND Standby THEN Line := 'MOTOR-11';
ELSIF Case3 THEN Line := 'MOTOR-10';
ELSIF Case4 THEN Line := 'COMPRESS';
ELSIF Case5 THEN Line := 'BOILER-0';
ELSIF Case6 AND Standby THEN Line := 'FAN-01';
ELSIF Case6 THEN Line := 'FAN-00';
END_IF;
Fits := NOT (Case4 OR Case5);
Panel(Line := Line, ${SWITCHES});
LineOk := Panel.Ok;`),
  // No text at all: the two lamps written directly.
  min: program(`Fits := NOT (Case4 OR Case5);
LineOk := TRUE;`),
};

const LESSON_ID = 'st-strings';
const lesson = loadLessonPackages().packages.find(({ id }) => id === LESSON_ID)!;
const clock = () => new Date('2026-10-10T12:00:00.000Z');
const LOADED_NATIVE_MS = 240_000;
let workRoot = '';
let previousBinary: string | undefined;

beforeAll(() => {
  workRoot = mkdtempSync(join(tmpdir(), 'zplc-lesson-limits-'));
  previousBinary = process.env.ZPLC_NATIVE_SIM_BIN;
  process.env.ZPLC_NATIVE_SIM_BIN = nativeRuntimeBinary;
});
afterAll(() => {
  if (previousBinary === undefined) delete process.env.ZPLC_NATIVE_SIM_BIN;
  else process.env.ZPLC_NATIVE_SIM_BIN = previousBinary;
  rmSync(workRoot, { recursive: true, force: true });
});

describe('known limit A12: the st-strings grade does not read the text', () => {
  for (const [name, source] of Object.entries(A12_PROGRAMS)) {
    itNative(
      `program "${name}" passes 16 of 16 (in 2.2 it is wrong)`,
      async () => {
        const root = join(workRoot, name);
        cpSync(join(PROJECTS_DIRECTORY, lesson.manifest.starter.project), root, { recursive: true });
        writeFileSync(join(root, lesson.manifest.starter.program), source);
        const check = await lessonCheck(root, LESSON_ID, { clock });
        expect(
          check.ok && {
            result: check.record.result,
            assertions: check.record.assertions,
            failed: check.record.failedAssertions.length,
          },
        ).toEqual({ result: 'passed', assertions: { total: 16, passed: 16 }, failed: 0 });
      },
      LOADED_NATIVE_MS,
    );
  }
});

/** The reference solution of pressure-scaling-ladder without its scaling rung, each limit compared with Raw in counts. */
function rawThresholds(): string {
  const solution = loadLessonPackages().packages.find(({ id }) => id === 'pressure-scaling-ladder')!.manifest.solution;
  const model = JSON.parse(readFileSync(join(PROJECTS_DIRECTORY, solution.project, solution.program), 'utf8'));
  const counts: Record<string, string> = { '60': '2720', '80': '3360', '35': '1920' };
  model.rungs = model.rungs.filter((rung: { grid: Array<Array<{ element: { output?: string } | null }>> }) =>
    rung.grid.every((row) => row.every((cell) => cell.element?.output !== 'Pressure')),
  );
  model.rungs.forEach((rung: { id: string; number: number }, index: number) =>
    Object.assign(rung, { id: `rung_${index + 1}`, number: index + 1 }),
  );
  for (const rung of model.rungs)
    for (const row of rung.grid)
      for (const { element } of row) if (element?.operands?.[0] === 'Pressure') element.operands = ['Raw', counts[element.operands[1]]];
  return `${JSON.stringify(model, null, 2)}\n`;
}

describe('known limit A12: the pressure-scaling-ladder grade does not read the scaled pressure', () => {
  itNative(
    'program "rawThresholds" passes 18 of 18 (in 2.2 it is wrong)',
    async () => {
      const air = loadLessonPackages().packages.find(({ id }) => id === 'pressure-scaling-ladder')!;
      const root = join(workRoot, 'rawThresholds');
      cpSync(join(PROJECTS_DIRECTORY, air.manifest.starter.project), root, { recursive: true });
      writeFileSync(join(root, air.manifest.starter.program), rawThresholds());
      const check = await lessonCheck(root, air.id, { clock });
      expect(
        check.ok && {
          result: check.record.result,
          assertions: check.record.assertions,
          failed: check.record.failedAssertions.length,
        },
      ).toEqual({ result: 'passed', assertions: { total: 18, passed: 18 }, failed: 0 });
    },
    LOADED_NATIVE_MS,
  );
});
