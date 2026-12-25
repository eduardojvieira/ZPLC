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

  itNative(
    'a program without a variable that the lesson looks for is told which one, and a map with a wrong point is not',
    async () => {
      const rename = (from: string, to: string, files: string[]) => (root: string) => {
        for (const name of files) {
          const path = join(root, name);
          writeFileSync(path, readFileSync(path, 'utf8').replace(new RegExp(`\\b${from}\\b`, 'g'), to));
        }
      };
      // what F2 leaves: the program and the plant map agree, and the scenario of the lesson keeps the old name
      const both = ['src/BeltToSensor.st', 'plant-map.json'];
      const renamed = await grade('plant_belt_to_sensor', LESSON, {}, rename('Run', 'Drive', both));
      expect(renamed).toMatchObject({ ok: false, reason: 'not-graded', missing: ['BeltToSensor.Run'] });
      const map = await grade('plant_belt_to_sensor', LESSON, {}, rename('BeltToSensor.Emit', 'BeltToSensor.Nope', ['plant-map.json']));
      expect(map).toMatchObject({ ok: false, reason: 'not-graded' });
      expect('missing' in map).toBe(false);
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
    },
    120_000,
  );
});
