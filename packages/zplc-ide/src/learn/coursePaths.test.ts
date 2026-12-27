// Learning paths (LRN-043): an ordered list of lessons of one language, with its own locking and its own Continue.
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';

import { emptyProgress, withNote, withPassedIds } from '../../shared/learnProgressModel';
import { LESSON_INDEX } from '../generated/lessonIndex';
import { buildCourseView, continueTarget, courseOrder, lessonStateOf, pathContinueTarget } from './course';
import { validateCourseDefinition, validateCoursePlacement, type CoursePath } from './courseDefinition';
import course from '../../lessons/course.json';
import twoZeroIds from '../../../../tools/ci/two-zero-lesson-ids.json';
import { BASELINE_FILE as BASELINE, evaluate, loadInput } from '../../../../tools/ci/lesson-didactics';

const A = 'blinky-ladder-timer-feedback';
const B = 'seal-in-ladder';
const C = 'boolean-logic-two-hand-guard-ladder';
const OUTSIDE = 'first-blink-simulation';
const at = '2026-10-19T10:00:00.000Z';
const path: CoursePath = {
  id: 'ladder',
  title: { en: 'Ladder from zero', es: 'Escalera desde cero' },
  summary: { en: 'Learn Ladder.', es: 'Aprenda Escalera.' },
  rationale: { en: 'Contacts first.', es: 'Primero los contactos.' },
  language: 'LD',
  lessons: [A, B, C],
};
const passed = (...ids: string[]) => withPassedIds(emptyProgress(), ids);
const withPath = { ...LESSON_INDEX, course: { ...LESSON_INDEX.course, paths: [path] } };

describe('the paths of the course file (LRN-043)', () => {
  const check = (change: (copy: Record<string, unknown>) => void): string[] => {
    const copy = JSON.parse(JSON.stringify({ ...course, paths: [path] })) as Record<string, unknown>;
    change(copy);
    return validateCourseDefinition(copy);
  };
  const pathOf = (copy: Record<string, unknown>): Record<string, unknown> => (copy.paths as Array<Record<string, unknown>>)[0]!;

  it('accepts a course without paths, as before, and a course with a well-formed path', () => {
    expect(validateCourseDefinition(course)).toEqual([]);
    expect(check(() => {})).toEqual([]);
  });

  it('refuses a path with a bad id, a missing text, an unknown language, an unknown key or no lessons', () => {
    expect(check((copy) => (pathOf(copy).id = 'Not A Slug'))).toEqual([
      'path Not A Slug: id must be a slug (lowercase letters, digits and hyphens)',
    ]);
    expect(check((copy) => delete (pathOf(copy).title as Record<string, unknown>).es)).toEqual([
      'path ladder title: the es text is missing',
    ]);
    expect(check((copy) => (pathOf(copy).summary = { en: '', es: 'x' }))).toEqual(['path ladder summary: the en text is missing']);
    expect(check((copy) => delete pathOf(copy).rationale)).toEqual([
      'path ladder rationale: must be an object with a text for each of en and es',
    ]);
    expect(check((copy) => (pathOf(copy).language = 'C'))).toEqual(['path ladder: language must be one of ST, LD, FBD, SFC, IL']);
    expect(check((copy) => (pathOf(copy).extra = 1))).toEqual(['path ladder: unknown key "extra"']);
    expect(check((copy) => (pathOf(copy).lessons = []))).toEqual(['path ladder: lessons must be a non-empty list of lesson ids']);
  });

  it('refuses a path defined twice and a lesson that appears twice in a path', () => {
    expect(check((copy) => (copy.paths = [path, path]))).toEqual(['path ladder: defined twice']);
    expect(check((copy) => (pathOf(copy).lessons = [A, B, A]))).toEqual([`path ladder: lesson "${A}" appears twice`]);
  });

  it('refuses a path that names a lesson the course does not have, and accepts the real lessons', () => {
    const lessons = LESSON_INDEX.lessons;
    expect(validateCoursePlacement({ ...LESSON_INDEX.course, paths: [path] }, lessons)).toEqual([]);
    expect(validateCoursePlacement({ ...LESSON_INDEX.course, paths: [{ ...path, lessons: [A, 'ld-nope'] }] }, lessons)).toEqual([
      'path ladder: lesson "ld-nope" is not a lesson',
    ]);
    expect(validateCoursePlacement(LESSON_INDEX.course, lessons)).toEqual([]);
  });
});

describe('the state of a lesson inside a path (LRN-043)', () => {
  it('keeps the global rules when no path is given: prerequisites decide', () => {
    expect(lessonStateOf(LESSON_INDEX, B, emptyProgress(), false)).toEqual({ state: 'locked', missing: ['boolean-logic-two-hand-guard'] });
    expect(lessonStateOf(LESSON_INDEX, B, emptyProgress(), false, undefined)).toEqual({
      state: 'locked',
      missing: ['boolean-logic-two-hand-guard'],
    });
  });

  it('opens the first lesson always, and each next one when the lesson before it in the path is passed', () => {
    expect(lessonStateOf(LESSON_INDEX, A, null, false, path)).toEqual({ state: 'available', missing: [] });
    expect(lessonStateOf(LESSON_INDEX, B, emptyProgress(), false, path)).toEqual({ state: 'locked', missing: [A] });
    expect(lessonStateOf(LESSON_INDEX, C, passed(A), false, path)).toEqual({ state: 'locked', missing: [B] });
    expect(lessonStateOf(LESSON_INDEX, B, passed(A), false, path)).toEqual({ state: 'available', missing: [] });
    expect(lessonStateOf(LESSON_INDEX, C, passed(A, B), false, path)).toEqual({ state: 'available', missing: [] });
    expect(lessonStateOf(LESSON_INDEX, C, passed(A, B, C), false, path)).toEqual({ state: 'passed', missing: [] });
  });

  it('replaces the prerequisites of the lesson with the path order, so a lesson the global course locks is open', () => {
    // seal-in-ladder waits for boolean-logic-two-hand-guard in the full course; in the path it waits only for the first lesson.
    expect(lessonStateOf(LESSON_INDEX, B, passed(A), false)).toEqual({ state: 'locked', missing: ['boolean-logic-two-hand-guard'] });
    expect(lessonStateOf(LESSON_INDEX, B, passed(A), false, path)).toEqual({ state: 'available', missing: [] });
    // and the other way: a global prerequisite that is passed does not open a lesson whose path predecessor is not.
    expect(lessonStateOf(LESSON_INDEX, C, passed('boolean-logic-two-hand-guard', A), false, path)).toEqual({
      state: 'locked',
      missing: [B],
    });
  });

  it('never locks a lesson that is started, and unlocks everything when everything is unlocked', () => {
    const started = withNote(emptyProgress(), { lessonId: C, started: true }, at);
    expect(lessonStateOf(LESSON_INDEX, C, started, false, path)).toEqual({ state: 'in-progress', missing: [] });
    expect(lessonStateOf(LESSON_INDEX, C, emptyProgress(), true, path)).toEqual({ state: 'available', missing: [] });
  });

  it('uses the global rules for a lesson that is not in the path', () => {
    expect(lessonStateOf(LESSON_INDEX, OUTSIDE, emptyProgress(), false, path)).toEqual({ state: 'available', missing: [] });
    expect(lessonStateOf(LESSON_INDEX, 'scan-cycle-one-scan-memory', emptyProgress(), false, path)).toEqual({
      state: 'locked',
      missing: [OUTSIDE],
    });
  });
});

describe('the paths in the course view and the Continue of a path (LRN-043)', () => {
  it('lists no path for a course that has none, and the full-course view is unchanged', () => {
    const noPaths = { ...LESSON_INDEX, course: { ...LESSON_INDEX.course, paths: [] } };
    const plain = buildCourseView(noPaths, emptyProgress(), { locale: 'en', unlockAll: false });
    expect(plain.paths).toEqual([]);
    const view = buildCourseView(withPath, emptyProgress(), { locale: 'en', unlockAll: false });
    expect(view.modules).toEqual(plain.modules);
    expect(view.titles).toEqual(plain.titles);
    expect(continueTarget(view, emptyProgress())).toBe(continueTarget(plain, emptyProgress()));
  });

  it('exposes each path in its language with its lessons in path order, locked by the path', () => {
    const view = buildCourseView(withPath, passed(A), { locale: 'es', unlockAll: false });
    expect(view.paths).toHaveLength(1);
    const [shown] = view.paths;
    expect(shown).toMatchObject({
      id: 'ladder',
      title: 'Escalera desde cero',
      summary: 'Aprenda Escalera.',
      rationale: 'Primero los contactos.',
      language: 'LD',
      passed: 1,
      total: 3,
    });
    expect(shown!.lessons.map((lesson) => [lesson.id, lesson.state, lesson.module])).toEqual([
      [A, 'passed', 1],
      [B, 'available', 2],
      [C, 'locked', 2],
    ]);
    expect(shown!.lessons[2]!.missing).toEqual([B]);
  });

  it('continues with the first lesson of the path that is not passed, and with none when all are', () => {
    const state = (progress = emptyProgress(), unlockAll = false) =>
      buildCourseView(withPath, progress, { locale: 'en', unlockAll }).paths[0]!;
    expect(pathContinueTarget(state())).toBe(A);
    expect(pathContinueTarget(state(passed(A)))).toBe(B);
    expect(pathContinueTarget(state(passed(A, B)))).toBe(C);
    expect(pathContinueTarget(state(passed(A, C)))).toBe(B);
    expect(pathContinueTarget(state(passed(A, B, C)))).toBeNull();
    expect(pathContinueTarget(state(emptyProgress(), true))).toBe(A);
  });
});

describe('Continue stays in the path of the learner (LRN-043)', () => {
  const after = (last: string, ids: readonly string[]) => {
    const progress = withNote(passed(...ids), { lessonId: last, last: true }, at);
    return continueTarget(buildCourseView(LESSON_INDEX, progress, { locale: 'en', unlockAll: false }), progress);
  };
  const paths = LESSON_INDEX.course.paths ?? [];
  const lessonsOf = (id: string) => paths.find((shown) => shown.id === id)!.lessons;

  // The Guide offers the lesson that follows in the path (GDE-008), so both name one next lesson.
  for (const shown of paths) {
    it('offers the next lesson of the path after each lesson: ' + shown.id, () => {
      const offered = shown.lessons.slice(0, -1).map((id, n) => after(id, shown.lessons.slice(0, n + 1)));
      expect(offered).toEqual(shown.lessons.slice(1));
    });
  }

  it('returns to a lesson that was skipped before it leaves the path', () => {
    const lessons = lessonsOf('ladder');
    const skipped = lessons[3]!;
    const rest = lessons.filter((id) => id !== skipped);
    expect(after(lessons.at(-1)!, rest)).toBe(skipped);
  });

  it('goes on in course order when the whole path is passed', () => {
    const lessons = lessonsOf('st');
    const next = after(lessons.at(-1)!, lessons);
    expect(next).not.toBeNull();
    expect(lessons).not.toContain(next!);
  });
});

// The topics LRN-044 names, each mapped to the lesson of the Ladder path that teaches it, in the order of the path (D6).
const LADDER_TOPICS: Array<[topic: string, lesson: string]> = [
  ['what a PLC is, inputs and outputs', 'ld-what-is-a-plc'],
  ['the scan cycle', 'ld-scan-cycle'],
  ['a first blink', 'blinky-ladder-timer-feedback'],
  ['NO and NC contacts', 'ld-no-nc-contacts'],
  ['series and parallel logic', 'ld-series-parallel'],
  ['a two-hand guard', 'boolean-logic-two-hand-guard-ladder'],
  ['seal-in', 'seal-in-ladder'],
  ['set and reset', 'set-reset-alarm-latch-ladder'],
  ['edges', 'ld-edges'],
  ['timers', 'timers-on-delay-off-delay-ladder'],
  ['a pulse of fixed length', 'timer-pulse-tp-ladder'],
  ['counters', 'edge-counter-pulses-ladder'],
  ['counting up and down', 'counter-down-up-down-ladder'],
  ['variables and I/O addresses', 'ld-variables-and-types'],
  ['comparison and arithmetic', 'ld-compare-math'],
  ['analog scaling', 'ld-analog-scaling'],
  ['a program written from its declarations: scaling', 'pressure-scaling-ladder'],
  ['sequences', 'ld-sequence-step-bits'],
  ['a program written from its declarations: a whole sequence', 'step-sequence-ladder'],
  ['interlocks', 'interlock-reversing-ladder'],
  ['faults and reset', 'tank-level-fault-reset-ladder'],
  ['function blocks', 'ld-function-blocks'],
  ['a program written from its declarations: function blocks', 'spray-booth-ladder'],
  ['diagnosis with the debugger', 'ld-diagnosis-debugger'],
  ['a final project', 'ld-final-project'],
  ['the same logic in the other languages', 'one-logic-five-languages'],
];

describe('the Ladder path teaches from zero (LRN-044)', () => {
  const ladder = LESSON_INDEX.course.paths?.find((entry) => entry.id === 'ladder');
  const lessonOf = (id: string) => LESSON_INDEX.lessons.find((lesson) => lesson.id === id);

  it('LRN-044 holds the 26 lessons of the outline, in order, and names a lesson for each topic', () => {
    expect(ladder?.lessons).toEqual(LADDER_TOPICS.map(([, lesson]) => lesson));
    for (const [topic, lesson] of LADDER_TOPICS) expect(ladder?.lessons, `no lesson on ${topic}`).toContain(lesson);
  });

  it('LRN-044 gives every lesson a reading page in English and Spanish, a Simulation track and the language LD', () => {
    for (const id of ladder?.lessons ?? []) {
      const lesson = lessonOf(id);
      expect(lesson, `${id} exists`).toBeDefined();
      expect(lesson?.reading?.en.trim().length, `${id} reading.en.md`).toBeGreaterThan(0);
      expect(lesson?.reading?.es.trim().length, `${id} reading.es.md`).toBeGreaterThan(0);
      expect(lesson?.tracks, `${id} tracks`).toContain('simulation');
      expect(lesson?.languages, `${id} languages`).toContain('LD');
    }
    expect(ladder?.language).toBe('LD');
  });
});

// The two plant paths (M7-K4, CRS-002): each path carries only the sibling of its language (owner, 2026-11-13); the lessons
// that are only FBD, SFC or IL stay in their modules.
describe('the plant paths plant-st and plant-ld (CRS-002)', () => {
  const pathOf = (id: string) => LESSON_INDEX.course.paths?.find((entry) => entry.id === id);
  const plant = courseOrder(LESSON_INDEX).filter((lesson) => lesson.module >= 12);

  it('CRS-002 the course has the paths ladder, plant-st and plant-ld, each with lessons of its language only', () => {
    expect(LESSON_INDEX.course.paths?.map((entry) => [entry.id, entry.language])).toEqual([
      ['ladder', 'LD'],
      ['st', 'ST'],
      ['plant-st', 'ST'],
      ['plant-ld', 'LD'],
    ]);
    for (const id of ['plant-st', 'plant-ld']) {
      const entry = pathOf(id)!;
      for (const lesson of entry.lessons) {
        expect(LESSON_INDEX.lessons.find((candidate) => candidate.id === lesson)?.languages, `${id}: ${lesson}`).toContain(entry.language);
      }
    }
  });

  it('CRS-002 plant-st holds every ST lesson of modules 12 to 19 and plant-ld every Ladder one, in course order', () => {
    expect(pathOf('plant-st')?.lessons).toEqual(plant.filter((lesson) => lesson.languages.includes('ST')).map((lesson) => lesson.id));
    expect(pathOf('plant-ld')?.lessons).toEqual(plant.filter((lesson) => lesson.languages.includes('LD')).map((lesson) => lesson.id));
    expect(pathOf('plant-st')?.lessons).toHaveLength(23);
    expect(pathOf('plant-ld')?.lessons).toHaveLength(14);
    // a path never holds both siblings of a pair
    for (const id of pathOf('plant-st')!.lessons) expect(pathOf('plant-st')!.lessons).not.toContain(`${id}-ladder`);
  });

  it('CRS-002 the first lesson of a path is open and the next opens when it is passed', () => {
    for (const id of ['plant-st', 'plant-ld']) {
      const entry = pathOf(id)!;
      const [first, second] = entry.lessons;
      expect(lessonStateOf(LESSON_INDEX, first!, emptyProgress(), false, entry)).toEqual({ state: 'available', missing: [] });
      expect(lessonStateOf(LESSON_INDEX, second!, emptyProgress(), false, entry)).toEqual({ state: 'locked', missing: [first] });
      expect(lessonStateOf(LESSON_INDEX, second!, passed(first!), false, entry)).toEqual({ state: 'available', missing: [] });
    }
  });
});

// The path "Structured Text from zero" (CRS-022): the lessons of section 6.2 of the course outline that exist in 2.1.0, in the
// outline's order (all 33 of them are written).
const ST_TOPICS: Array<[topic: string, lesson: string]> = [
  ['what a PLC is and a first program', 'first-blink-simulation'],
  ['the scan cycle', 'scan-cycle-one-scan-memory'],
  ['IF, ELSIF and ELSE', 'st-if-then-else'],
  ['a first function block', 'blink-structured-text'],
  ['boolean operators', 'boolean-logic-two-hand-guard'],
  ['SR and RS', 'set-reset-alarm-latch'],
  ['seal-in with stop and overload', 'motor-start-stop-safe'],
  ['TON and TOF', 'timers-on-delay-off-delay'],
  ['TP', 'timer-pulse-tp'],
  ['edges and CTU', 'edge-counter-pulses'],
  ['CTD and CTUD', 'counter-down-up-down'],
  ['INT, arithmetic and comparison', 'types-arithmetic-comparison'],
  ['REAL', 'st-real-numbers'],
  ['analog scaling with integers', 'analog-scaling-integer'],
  ['bits and words', 'st-bits-and-words'],
  ['CASE state machine', 'pedestrian-crossing-states'],
  ['command and feedback', 'motor-plant-feedback'],
  ['interlock and permissive', 'interlock-guard-permissive'],
  ['level control with faults', 'tank-level-fault-reset'],
  ['a user FUNCTION', 'st-user-function'],
  ['function blocks and two instances', 'function-block-pump-pair'],
  ['ARRAY and FOR', 'st-arrays-for'],
  ['WHILE and REPEAT', 'st-while-repeat'],
  ['STRUCT', 'st-structures'],
  ['arrays of structures', 'structures-arrays-call-panel'],
  ['VAR_GLOBAL and VAR_EXTERNAL', 'st-global-variables'],
  ['diagnosis from the trace', 'conveyor-two-parts-diagnosis'],
  ['classification and jam', 'conveyor-classification-jam'],
  ['temporal assertions', 'temporal-assertions-jam-fault'],
  ['Modbus register', 'modbus-register-round-trip'],
  ['MQTT publish and subscribe', 'mqtt-publish-subscribe'],
  ['STRING', 'st-strings'],
  ['a small machine from its description', 'capstone-packing-station'],
];

describe('the path "Structured Text from zero" (CRS-022)', () => {
  const st = LESSON_INDEX.course.paths?.find((entry) => entry.id === 'st');

  it('CRS-022 exists, in Structured Text, with the 33 lessons of the outline, in the outline order', () => {
    expect(st?.language).toBe('ST');
    expect(st?.title).toEqual({ en: 'Structured Text from zero', es: 'Texto estructurado desde cero' });
    expect(st?.lessons).toEqual(ST_TOPICS.map(([, lesson]) => lesson));
    expect(st?.lessons).toHaveLength(33);
  });

  it('CRS-022 every lesson of it exists, is in Structured Text and offers the Simulation track', () => {
    for (const id of st?.lessons ?? []) {
      const lesson = LESSON_INDEX.lessons.find((candidate) => candidate.id === id);
      expect(lesson, `${id} exists`).toBeDefined();
      expect(lesson?.languages, `${id} languages`).toContain('ST');
      expect(lesson?.tracks, `${id} tracks`).toContain('simulation');
    }
  });

  it('CRS-022 follows course order inside each module, so each explanation comes first', () => {
    const course = courseOrder(LESSON_INDEX).map((lesson) => lesson.id);
    const lessons = st?.lessons ?? [];
    expect([...lessons].sort((left, right) => course.indexOf(left) - course.indexOf(right))).toEqual([...lessons]);
  });

  it('CRS-022 the whole course gives each lesson an order of its own inside its module', () => {
    const seen = new Map<string, string>();
    for (const lesson of LESSON_INDEX.lessons) {
      const key = `${lesson.module}:${lesson.order}`;
      expect(seen.get(key), `${lesson.id} shares order ${lesson.order} of module ${lesson.module}`).toBeUndefined();
      seen.set(key, lesson.id);
    }
  });

  it('CRS-022 passes the rules order, reading and grows, except what the committed baseline records', () => {
    const rows = evaluate(loadInput().input).filter((row) => st?.lessons.includes(row.lesson.id));
    expect(rows).toHaveLength(33);
    const baseline = new Set((JSON.parse(readFileSync(BASELINE, 'utf8')) as { offences: string[] }).offences);
    for (const row of rows) {
      expect(row.offences.order, `${row.lesson.id} order`).toBeUndefined();
      // reading and grows: only the offences the baseline already records (lessons of 2.0 whose reading page or starter is
      // still to be rewritten); the path adds none of its own.
      for (const rule of ['reading', 'grows'] as const) {
        if (row.offences[rule]) expect(baseline.has(`${row.lesson.id}:${rule}`), `${row.lesson.id} ${rule}`).toBe(true);
      }
    }
    // the eleven lessons written for the path break no rule at all, whatever the baseline holds
    const written = (st?.lessons ?? []).filter((id) => !(twoZeroIds as string[]).includes(id));
    expect(written).toHaveLength(11);
    for (const id of written) expect(rows.find((row) => row.lesson.id === id)?.offences, id).toEqual({});
  });
});
