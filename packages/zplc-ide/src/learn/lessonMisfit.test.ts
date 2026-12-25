// Every place where a lesson names something of the project, one at a time: none of them is forgotten, and a fact is no variable.
import { describe, expect, it } from 'bun:test';
import { join } from 'node:path';
import type { DebugMap } from '../compiler';
import '../plant/core/plantCore'; // the shipped parts register when it loads
import { LESSON_INDEX } from '../generated/lessonIndex';
import { misfitOf } from './lessonCheck';
import { findMisfit, type NamedScenario } from './lessonMisfit';
import { LESSONS_DIRECTORY } from './lessonPackageFiles';

const program = (vars: Record<string, [region: string, type: string]>): DebugMap =>
  ({
    pou: {
      Main: { type: 'PROGRAM', vars: Object.fromEntries(Object.entries(vars).map(([name, [region, type]]) => [name, { region, type }])) },
    },
  }) as unknown as DebugMap;
const debugMap = program({ Go: ['IPI', 'BOOL'], Run: ['OPI', 'BOOL'], Level: ['IPI', 'INT'], Bit: ['WORK', 'BOOL'] });
const cause = (scenario: NamedScenario, map = debugMap) => findMisfit(scenario, { debugMap: map });
const lost = (...names: string[]) => ({ kind: 'variable', names, of: 'Main' }) as const;

describe('what a lesson names in the program', () => {
  it('the inputs it sets, the outputs it expects and the end of an UNTIL', () => {
    expect(cause({ events: [{ set: { 'Main.Go': true } }], expectations: [{ condition: { 'Main.Run': true } }] })).toBeUndefined();
    expect(cause({ events: [{ set: { 'Main.Go': true, 'Main.Start': true } }] })).toEqual(lost('Start'));
    expect(cause({ expectations: [{ condition: { 'Main.Lamp': true } }] })).toEqual(lost('Lamp'));
    expect(cause({ expectations: [{ condition: { 'Main.Run': true }, until: { 'Main.Done': true } }] })).toEqual(lost('Done'));
    // the engine reads the end of an UNTIL at the inputs
    expect(cause({ expectations: [{ condition: { 'Main.Run': true }, until: { 'Main.Go': true } }] })).toBeUndefined();
    expect(cause({ expectations: [{ condition: { 'Main.Run': true }, until: { 'Main.Run': true } }] })).toEqual({
      kind: 'input',
      names: ['Run'],
    });
    expect(cause({ expectations: [{ condition: { 'fact:itemsRemoved': 1, 'Main.Run': true } }] })).toBeUndefined();
  });

  it('the names that a plant of 2.0 binds', () => {
    const misfit = cause({ plant: 'motor-v1' })!;
    expect(misfit).toMatchObject({ kind: 'program', names: ['MotorPlant'] });
    const motor = { pou: { MotorPlant: { type: 'PROGRAM', vars: { Command: { region: 'OPI', type: 'BOOL' } } } } } as unknown as DebugMap;
    const names = cause({ plant: 'motor-v1' }, motor)!;
    expect(names).toMatchObject({ kind: 'variable', of: 'MotorPlant' });
    expect(names.names).not.toContain('Command');
  });

  it('a variable that is there with another type, or at no address of its kind', () => {
    expect(cause({ events: [{ set: { 'Main.Level': true } }] })).toEqual({ kind: 'type', names: ['Level'], of: 'BOOL' });
    expect(cause({ events: [{ set: { 'Main.Run': true } }] })).toEqual({ kind: 'input', names: ['Run'] });
    expect(cause({ expectations: [{ condition: { 'Main.Bit': true, 'Main.Go': true } }] })).toEqual({
      kind: 'output',
      names: ['Bit', 'Go'],
    });
  });

  it('says nothing of a program that does not build, and gives 8 names at most', () => {
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, at) => [`Main.V${at}`, true]));
    expect(findMisfit({ events: [{ set: many }] }, {})).toBeUndefined();
    expect(cause({ events: [{ set: many }] })!.names).toHaveLength(8);
  });
});

describe('the solutions that ship', () => {
  it('fit their lesson: nothing is said of any of them', async () => {
    const said: string[] = [];
    for (const lesson of LESSON_INDEX.lessons) {
      const root = join(LESSONS_DIRECTORY, '..', 'projects', lesson.solution.project);
      const { canonical } = lesson.scenario;
      const { misfit } = await misfitOf(root, canonical);
      if (misfit) said.push(`${lesson.id}: ${misfit.kind} ${misfit.names.join()}`);
      // the same project is read and compiled: a lesson that asks for a name it lacks is told of it
      const scenario = JSON.parse(canonical) as NamedScenario;
      const asksMore = { ...scenario, events: [...(scenario.events ?? []), { set: { 'Nowhere.X': true } }] };
      if (!(await misfitOf(root, JSON.stringify(asksMore))).misfit) said.push(`${lesson.id}: was not read`);
    }
    expect(said).toEqual([]);
    expect(LESSON_INDEX.lessons.length).toBeGreaterThanOrEqual(127);
  }, 120_000);
});
