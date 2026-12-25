import { describe, expect } from 'bun:test';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { itNative } from '../cli/nativeRuntimeGuard';
import { GRADE_LIMIT_MS, lessonCheck, type LessonCheckOptions } from './lessonCheck';
import { LESSONS_DIRECTORY } from './lessonPackageFiles';

// GDE-004, LRN-026: the Check the Guide calls grades a scene lesson on a plant fact (the path of tools/ci/scene-lessons.ts).
const LESSON = 'plant-belt-to-sensor';
const PROJECTS = join(LESSONS_DIRECTORY, '..', 'projects');

async function grade(project: string, lesson = LESSON, options: LessonCheckOptions = {}, change?: (root: string) => void) {
  const root = mkdtempSync(join(tmpdir(), 'zplc-g2-scene-'));
  try {
    cpSync(join(PROJECTS, project), root, { recursive: true });
    change?.(root);
    return await lessonCheck(root, lesson, options);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('a scene lesson is graded by the lesson check (GDE-004)', () => {
  itNative(
    'GDE-004 a scene lesson is graded on a plant fact: the solution passes, the starter fails on the fact',
    async () => {
      const solution = await grade('plant_belt_to_sensor');
      expect(solution.ok && solution.record.result).toBe('passed');
      const starter = await grade('plant_belt_to_sensor_starter');
      expect(starter.ok).toBe(true);
      if (!starter.ok) return;
      expect(starter.record.result).toBe('failed');
      expect(starter.record.failedAssertions.some((failure) => Object.keys(failure.expected).some((key) => key.startsWith('fact:')))).toBe(
        true,
      );
    },
    120_000,
  );

  itNative(
    'R4-09 a program that faults in the scene is reported with its fault',
    async () => {
      const program = join(
        'src',
        readdirSync(join(PROJECTS, 'plant_belt_to_sensor', 'src')).find((name) => name.endsWith('.st'))!,
      );
      const faulted = await grade('plant_belt_to_sensor', LESSON, {}, (root) => {
        const text = readFileSync(join(root, program), 'utf8');
        const at = text.lastIndexOf('END_PROGRAM');
        const declared = text.lastIndexOf('END_VAR', at) + 'END_VAR'.length;
        const zero = `${text.slice(0, declared)}\nVAR Zero : INT; END_VAR${text.slice(declared, at)}Zero := 1 / Zero;\n${text.slice(at)}`;
        writeFileSync(join(root, program), zero);
      });
      expect(faulted.ok).toBe(false);
      expect(!faulted.ok && faulted.evidence?.diagnostics).toMatchObject([
        { code: 'RUNTIME_FAILED', fault: { cause: 'divisionByZero', code: 3, line: expect.any(Number) as never } },
      ]);
    },
    60_000,
  );

  const ST = 'src/BeltToSensor.st';
  const MAP = 'plant-map.json';
  const SCENE = 'scene.json';
  const replace =
    (from: string | RegExp, to: string, files: string[]) =>
    (root: string): void => {
      for (const name of files) {
        const path = join(root, name);
        const text = readFileSync(path, 'utf8');
        const next = text.replaceAll(typeof from === 'string' ? from : new RegExp(from, 'g'), to);
        expect({ name, changed: next !== text }).toEqual({ name, changed: true });
        writeFileSync(path, next);
      }
    };
  // what does not fit is told as it is: each sentence of the Guide says what to correct, and a false one sends the person elsewhere
  for (const [what, change, misfit] of [
    ['an output renamed with F2', replace(/\bRun\b/, 'Drive', [ST, MAP]), { kind: 'variable', names: ['Run'], of: 'BeltToSensor' }],
    ['a program renamed', replace('BeltToSensor', 'Line', [ST, MAP]), { kind: 'program', names: ['BeltToSensor'] }],
    ['a wrong point of the map', replace('BeltToSensor.Emit', 'BeltToSensor.Nope', [MAP]), { kind: 'point', names: ['BeltToSensor.Nope'] }],
    ['an output without an address', replace('Run  AT %Q0.0 : BOOL', 'Run : BOOL', [ST]), { kind: 'output', names: ['Run'] }],
    ['an input at an output', replace('Start  AT %I0.0', 'Start  AT %Q0.5', [ST]), { kind: 'input', names: ['Start'] }],
    ['a part renamed in the scene and the map', replace('StartButton', 'Go', [SCENE, MAP]), { kind: 'part', names: ['StartButton'] }],
    ['a part renamed in the scene', replace('Belt1', 'Belt2', [SCENE]), { kind: 'part', names: ['Belt1'] }],
    ['a signal that the part has not', replace('Belt1.run', 'Belt1.fly', [MAP]), { kind: 'signal', names: ['Belt1.fly'] }],
  ] as const)
    itNative(
      `${what} is told as the cause`,
      async () => {
        const result = await grade('plant_belt_to_sensor', LESSON, {}, change);
        expect(result.ok ? 'graded' : result.misfit).toEqual(misfit as never);
      },
      60_000,
    );

  itNative(
    'the untouched starter of a lesson that builds a scene is told which part is not placed yet',
    async () => {
      for (const [project, lesson] of [
        ['plant_build_belt_scene_starter', 'plant-build-belt-scene'],
        ['plant_change_scene_starter', 'plant-change-scene'],
      ] as const) {
        const result = await grade(project, lesson);
        expect(result).toMatchObject({ ok: false, misfit: { kind: 'part' } });
      }
    },
    60_000,
  );

  itNative(
    'a check that takes longer than its limit says so, for a lesson with a scene and for one without, and a cancelled one says that',
    async () => {
      expect(GRADE_LIMIT_MS).toBe(60_000); // the budget of the grading of a lesson (CRS-006)
      const codes = (result: Awaited<ReturnType<typeof grade>>) =>
        result.ok ? 'graded' : result.evidence?.diagnostics.map(({ code }) => code);
      for (const timeoutMs of [0, 60]) {
        expect(codes(await grade('plant_belt_to_sensor', LESSON, { timeoutMs }))).toEqual(['TEST_TIMEOUT']);
        expect(codes(await grade('first_blink', 'first-blink-simulation', { timeoutMs: 0 }))).toEqual(['TEST_TIMEOUT']);
      }
      expect(codes(await grade('plant_belt_to_sensor', LESSON, { signal: AbortSignal.abort() }))).toEqual(['TEST_CANCELLED']);
      // a run that was stopped names nobody, though the program has not what the lesson looks for
      const emptied = replace(/PROGRAM (\w+)/, 'PROGRAM $1x', ['src/FirstBlink.st']);
      for (const options of [{ timeoutMs: 0 }, { signal: AbortSignal.abort() }]) {
        const stopped = await grade('first_blink', 'first-blink-simulation', options, emptied);
        expect(stopped.ok ? 'graded' : stopped.misfit).toBeUndefined();
      }
      expect(await grade('first_blink', 'first-blink-simulation', {}, emptied)).toMatchObject({ misfit: { kind: 'program' } });
    },
    120_000,
  );
});
