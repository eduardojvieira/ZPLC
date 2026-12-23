// The scene-lesson guard (K2): the static rules, proven on fixture lessons built over the shipped scene `belt-to-sensor`
// and on the real scene lessons of the tree. The rules that grade a program on the native runtime are proven in
// packages/zplc-ide/src/learn/sceneLessons.test.ts.
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'bun:test';

import { LESSON_INDEX } from '../../packages/zplc-ide/src/generated/lessonIndex';
import { canonicalJson, type LessonIndex, type LessonIndexEntry } from '../../packages/zplc-ide/src/learn/lessonPackage';
import { scenarioHash } from '../../packages/zplc-ide/src/learn/lessonPackageFiles';
import {
  PLANT_LESSON_PINS,
  TWO_ZERO_LESSON_IDS,
  alternativePairFaults,
  SCENES_DIRECTORY,
  checkSceneLessons,
  missingSceneLessons,
  plantLessonPinFaults,
  sceneLessonStaticFaults,
  starterMayBeUngraded,
} from './scene-lessons';

const SCENE = join(SCENES_DIRECTORY, 'belt-to-sensor');
const baseScenario = JSON.parse(readFileSync(join(SCENE, 'scenario.json'), 'utf8')) as { expectations: unknown[] };

function fixtureLesson(id: string, scenario: unknown = baseScenario, over: Partial<LessonIndexEntry> = {}): LessonIndexEntry {
  return {
    id,
    version: 1,
    scene: 'belt-to-sensor',
    plant: null,
    starter: { project: 'fixture_starter', program: 'BeltToSensor.st' },
    solution: { project: 'fixture_solution', program: 'BeltToSensor.st' },
    scenario: {
      id: 'belt-to-sensor',
      path: 'tests/belt-to-sensor.scenario.json',
      sha256: scenarioHash(scenario),
      tickMs: 10,
      durationMs: 8000,
      assertions: (scenario as { expectations: unknown[] }).expectations.length,
      canonical: canonicalJson(scenario),
    },
    ...over,
  } as unknown as LessonIndexEntry;
}

/** The 2.0 index plus a Ladder twin of `first-blink-simulation`, changed by `over` (a lesson not a prerequisite of it, so a pair). */
function withTwin(over: Partial<LessonIndexEntry> = {}): LessonIndex {
  const base = LESSON_INDEX.lessons.find((lesson) => lesson.id === 'first-blink-simulation')!;
  return {
    ...LESSON_INDEX,
    lessons: [...LESSON_INDEX.lessons, { ...base, id: 'first-blink-simulation-ladder', order: base.order + 0.5, ...over }],
  };
}

const roots: string[] = [];
afterAll(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

describe('the scene-lesson guard (CRS-003, CRS-005, CRS-006, CRS-010)', () => {
  // Grading the real scene lessons needs the native runtime: packages/zplc-ide/src/learn/sceneLessons.test.ts does it.
  it('passes on the tree today: every scene lesson is well formed, and the ten plant lessons are as pinned', () => {
    const sceneLessons = LESSON_INDEX.lessons.filter((lesson) => lesson.scene);
    expect(sceneLessons.length).toBeGreaterThan(0);
    expect(sceneLessons.flatMap((lesson) => sceneLessonStaticFaults(lesson))).toEqual([]);
    expect(plantLessonPinFaults(LESSON_INDEX.lessons)).toEqual([]);
  });

  it('CRS-005 a scene lesson with no fact expectation is refused', () => {
    const outputsOnly = { ...baseScenario, expectations: [{ at: 7000, 'Belt1.run': true }] };
    expect(sceneLessonStaticFaults(fixtureLesson('no-fact', outputsOnly))).toEqual([
      expect.stringContaining('no expectation on a plant fact'),
    ]);
    expect(sceneLessonStaticFaults(fixtureLesson('with-fact'))).toEqual([]);
  });

  it('CRS-005 a fact the scene does not have, a scenario without a scene block and a stale hash are refused', () => {
    const wrongFact = JSON.parse(JSON.stringify(baseScenario).replace(/fact:count:EyeFar/g, 'fact:count:Nope')) as typeof baseScenario;
    expect(sceneLessonStaticFaults(fixtureLesson('wrong-fact', wrongFact)).join('\n')).toContain('Nope');
    const { scene: _scene, ...noScene } = baseScenario as typeof baseScenario & { scene: unknown };
    expect(sceneLessonStaticFaults(fixtureLesson('no-scene', noScene)).join('\n')).toContain('scene block');
    const stale = fixtureLesson('stale');
    expect(sceneLessonStaticFaults({ ...stale, scenario: { ...stale.scenario, sha256: '0'.repeat(64) } }).join('\n')).toContain('sha256');
  });

  it('CRS-003 a lesson whose scene directory does not exist is refused', () => {
    expect(sceneLessonStaticFaults(fixtureLesson('gone', baseScenario, { scene: 'no-such-scene' })).join('\n')).toContain('no-such-scene');
  });

  it('CRS-003 missingSceneLessons lists the scenes no lesson names', () => {
    const scenes = mkdtempSync(join(tmpdir(), 'zplc-scenes-'));
    roots.push(scenes);
    for (const id of ['a', 'b', 'c']) cpSync(SCENE, join(scenes, id), { recursive: true });
    expect(missingSceneLessons([fixtureLesson('x', baseScenario, { scene: 'b' })], scenes)).toEqual(['a', 'c']);
    expect(missingSceneLessons([], scenes)).toEqual(['a', 'b', 'c']);
    // On the tree: a scene that a lesson names is never listed, and every listed scene has no lesson.
    const named = new Set(LESSON_INDEX.lessons.flatMap((lesson) => (lesson.scene ? [lesson.scene] : [])));
    expect(missingSceneLessons(LESSON_INDEX.lessons).filter((id) => named.has(id))).toEqual([]);
    expect(missingSceneLessons(LESSON_INDEX.lessons)).not.toContain('belt-to-sensor');
  });

  it('R7-L3 a Ladder sibling has the hash of its ST lesson', async () => {
    const st = fixtureLesson('plant-x');
    const other = { ...baseScenario, durationMs: 9000 };
    const ladder = fixtureLesson('plant-x-ladder', other);
    const result = await checkSceneLessons({ lessons: [st, ladder], grade: false });
    expect(result.problems.join('\n')).toContain('plant-x-ladder');
    expect(result.problems.join('\n')).toContain('plant-x');
    const same = await checkSceneLessons({ lessons: [st, fixtureLesson('plant-x-ladder')], grade: false });
    expect(same.problems).toEqual([]);
  });

  it('CRS-010 the ten 2.0 plant lessons keep their scenario hashes and projects', () => {
    expect(Object.keys(PLANT_LESSON_PINS)).toHaveLength(10);
    const lessons = LESSON_INDEX.lessons;
    const changed = (id: string, over: Partial<LessonIndexEntry>) =>
      plantLessonPinFaults(lessons.map((lesson) => (lesson.id === id ? { ...lesson, ...over } : lesson))).join('\n');
    const lesson = lessons.find((entry) => entry.id === 'motor-plant-feedback')!;
    expect(changed('motor-plant-feedback', { scenario: { ...lesson.scenario, sha256: 'f'.repeat(64) } })).toContain('motor-plant-feedback');
    expect(changed('motor-plant-feedback', { starter: { ...lesson.starter, project: 'other' } })).toContain('starter');
    expect(changed('motor-plant-feedback', { solution: { ...lesson.solution, project: 'other' } })).toContain('solution');
    // only the manifest tracks and unsupported may change
    expect(changed('motor-plant-feedback', { tracks: [...lesson.tracks, 'hardware'], unsupported: {} })).toBe('');
    expect(plantLessonPinFaults(lessons.filter((entry) => entry.id !== 'motor-plant-feedback')).join('\n')).toContain(
      'motor-plant-feedback',
    );
  });
});

describe('a scene-building starter may not grade for a missing part', () => {
  const solution = readFileSync(join(SCENE, 'scene.json'), 'utf8');
  const empty = JSON.stringify({ schemaVersion: 1, name: 'Empty floor', parts: [], cameras: [] });

  it('is allowed only for another scene and only for missing-part codes', () => {
    expect(starterMayBeUngraded(empty, solution, ['SCENE_FACT_UNKNOWN'])).toBe(true);
    expect(starterMayBeUngraded(empty, solution, ['SCENE_BINDING_INVALID', 'SCENE_FACT_UNKNOWN'])).toBe(true);
    expect(starterMayBeUngraded(solution, solution, ['SCENE_FACT_UNKNOWN'])).toBe(false);
    expect(starterMayBeUngraded(empty, solution, ['SCENE_FACT_UNKNOWN', 'COMPILE_FAILED'])).toBe(false);
    expect(starterMayBeUngraded(empty, solution, ['SCENE_MAP_INVALID'])).toBe(false);
    expect(starterMayBeUngraded(empty, solution, [])).toBe(false);
  });
});

describe('the alternative pairs (M7-K5)', () => {
  const base = LESSON_INDEX.lessons.find((lesson) => lesson.id === 'first-blink-simulation')!;

  it('the 2.0 tree has no pair, and the 2.0 course total stays 68', () => {
    expect(TWO_ZERO_LESSON_IDS).toHaveLength(68);
    expect(alternativePairFaults(LESSON_INDEX)).toEqual([]);
    // each of the 7 -ladder lessons of 2.0 requires its ST twin or has none
    const twoZero = new Set<string>(TWO_ZERO_LESSON_IDS);
    const ladders = LESSON_INDEX.lessons.filter((lesson) => twoZero.has(lesson.id) && lesson.id.endsWith('-ladder'));
    expect(ladders).toHaveLength(7);
    for (const ladder of ladders) {
      const twin = LESSON_INDEX.lessons.find((lesson) => lesson.id === ladder.id.slice(0, -'-ladder'.length));
      expect(twin === undefined || ladder.prerequisites.includes(twin.id)).toBe(true);
    }
  });

  it('a pair whose twin has the same scene, scenario and text structure is accepted', () => {
    expect(alternativePairFaults(withTwin())).toEqual([]);
  });

  it('refuses a pair with another scene, another scenario file or another text structure', () => {
    expect(alternativePairFaults(withTwin({ scene: 'other-scene' })).join('\n')).toContain('scene differs');
    const canonical = base.scenario.canonical + ' ';
    expect(alternativePairFaults(withTwin({ scenario: { ...base.scenario, canonical } })).join('\n')).toContain('scenario file differs');
    const text = { ...base.text, es: { ...base.text.es, hints: base.text.es.hints.slice(1) } };
    expect(alternativePairFaults(withTwin({ text })).join('\n')).toContain('text structure differs');
  });

  it('refuses a pair that the course order separates: the twin waits for a lesson its sibling does not', () => {
    // courseOrder keeps a twin next to its sibling whatever its order (7d498e46), so only a prerequisite can part them.
    expect(alternativePairFaults(withTwin({ prerequisites: ['scan-cycle-one-scan-memory'] })).join('\n')).toContain('not next to');
  });

  it('refuses a 2.0 lesson that became an alternative, and a 2.0 lesson that went missing', () => {
    // the fixture gives the Ladder lesson the scenario of its twin: the two may differ in the tree
    const { scenario } = LESSON_INDEX.lessons.find((lesson) => lesson.id === 'tank-level-fault-reset')!;
    const tank = LESSON_INDEX.lessons.map((lesson) =>
      lesson.id === 'tank-level-fault-reset-ladder' ? { ...lesson, scenario, prerequisites: [] } : lesson,
    );
    expect(alternativePairFaults({ ...LESSON_INDEX, lessons: tank }).join('\n')).toContain('must not be an alternative');
    expect(alternativePairFaults({ ...LESSON_INDEX, lessons: LESSON_INDEX.lessons.slice(1) }).join('\n')).toContain('missing');
  });
});
