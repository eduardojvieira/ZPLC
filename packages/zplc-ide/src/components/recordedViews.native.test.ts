/**
 * The recorded views on the scenarios that ship: a scenario longer than the preview keeps its motor, conveyor, crossing or tank view,
 * in the test results and in the replay, and the view knows how many samples were left out.
 */
import { describe, expect } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { itNative, nativeRuntimeBinary } from '../cli/nativeRuntimeGuard';
import { testsRun } from '../cli/toolApi';
import { recordedLabScenes } from './labPlayback';
import { presentWorkspaceTestResult } from './workspaceTestPresentation';

const PROJECTS = join(import.meta.dir, '../../projects');
/** The outputs and, for two of them, the only scenario each view reads: a plant scenario that writes others never had a view. */
const VIEWS: Record<string, { signals: string[]; file?: string }> = {
  'motor-v1': { signals: ['MotorPlant.Command', 'MotorPlant.Running'] },
  'conveyor-v1': { signals: ['Conveyor.BeltCommand', 'Conveyor.DiverterCommand', 'Conveyor.FaultLamp'] },
  'pedestrian-v1': { signals: ['PedestrianCrossing.PedWalk'], file: 'pedestrian-crossing.scenario.json' },
  'tank-v1': { signals: ['TankLevel.Pump'], file: 'tank-level.scenario.json' },
};

const shipped = readdirSync(PROJECTS).flatMap((project) => {
  if (project.endsWith('_starter')) return [];
  const tests = join(PROJECTS, project, 'tests');
  let files: string[];
  try {
    files = readdirSync(tests).filter((file) => file.endsWith('.scenario.json'));
  } catch {
    return [];
  }
  return files.flatMap((file) => {
    const text = readFileSync(join(tests, file), 'utf8');
    const { id, plant } = JSON.parse(text) as { id: string; plant?: string };
    const view = plant === undefined ? undefined : VIEWS[plant];
    const seen = view && (view.file === undefined || view.file === file) && view.signals.every((signal) => text.includes(`"${signal}"`));
    return seen ? [{ project, id }] : [];
  });
});

describe('the recorded views of the shipped scenarios', () => {
  itNative(
    'every plant scenario that has a view keeps it, whatever its length',
    async () => {
      const oldBinary = process.env.ZPLC_NATIVE_SIM_BIN;
      process.env.ZPLC_NATIVE_SIM_BIN = nativeRuntimeBinary;
      try {
        for (const id of ['MotorPlant', 'Conveyor01', 'PedestrianCrossing', 'TankLevel'])
          expect(shipped.map((entry) => entry.id)).toContain(id);
        const missing: string[] = [];
        for (const { project, id } of shipped) {
          const result = await testsRun(join(PROJECTS, project));
          const scene = recordedLabScenes(presentWorkspaceTestResult(result)).find((candidate) => candidate.id === id);
          if (!scene) {
            missing.push(`${project}: ${id}`);
            continue;
          }
          if (!result.ok || !result.traceFile) throw new Error(`${project} did not run`);
          const file = JSON.parse(new TextDecoder().decode(result.traceFile)) as {
            scenarios: Array<{ id: string; trace: Array<{ atMs: number; outputs: Record<string, boolean> }> }>;
          };
          const { trace } = file.scenarios.find((scenario) => scenario.id === id)!;
          expect([project, scene.totalSamples]).toEqual([project, trace.length]);
          const shown = new Set<number>(scene.samples.map((sample) => sample.atMs));
          const changes = trace.filter(
            ({ outputs }, index) => index > 0 && JSON.stringify(outputs) !== JSON.stringify(trace[index - 1]!.outputs),
          );
          expect([project, changes.map((sample) => sample.atMs).filter((atMs) => !shown.has(atMs))]).toEqual([project, []]);
        }
        expect(missing).toEqual([]);
      } finally {
        if (oldBinary === undefined) delete process.env.ZPLC_NATIVE_SIM_BIN;
        else process.env.ZPLC_NATIVE_SIM_BIN = oldBinary;
      }
    },
    120_000,
  );
});
