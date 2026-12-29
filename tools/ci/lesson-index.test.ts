// The generated lesson index (LRN-028) and the lesson package format (LRN-027): the index is what the packages produce,
// a changed scenario must be re-pinned, and no product file keeps a hand-written list of lesson ids.
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'bun:test';

import { LESSON_IDS, LESSON_INDEX } from '../../packages/zplc-ide/src/generated/lessonIndex';
import { LESSONS_DIRECTORY, buildIndex, loadCourse, loadLessonPackages } from '../../packages/zplc-ide/src/learn/lessonPackageFiles';
import { generate, updateHashes } from './generate-lesson-index';

const ROOT = resolve(import.meta.dir, '../..');
const temporary: string[] = [];
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

function copyOfLessons(): string {
  const root = mkdtempSync(join(tmpdir(), 'zplc-lessons-'));
  temporary.push(root);
  cpSync(LESSONS_DIRECTORY, root, { recursive: true });
  return root;
}

describe('the generated lesson index (LRN-027, LRN-028)', () => {
  it('holds exactly what the lesson packages produce', () => {
    const { packages, problems } = loadLessonPackages();
    expect(problems).toEqual([]);
    const { course, problems: courseProblems } = loadCourse();
    expect(courseProblems).toEqual([]);
    const built = buildIndex(packages, course!);
    expect(built.problems).toEqual([]);
    expect(LESSON_INDEX).toEqual(built.index);
    expect<string[]>([...LESSON_IDS]).toEqual(built.index.lessons.map((lesson) => lesson.id));
  });

  it('refuses a lesson that names a plant without its mapping, or a mapping that names another plant (LRN-021)', () => {
    const root = copyOfLessons();
    rmSync(join(root, 'tank-level-fault-reset', 'plant-map.json'));
    writeFileSync(
      join(root, 'motor-plant-feedback', 'plant-map.json'),
      readFileSync(join(LESSONS_DIRECTORY, 'tank-level-fault-reset', 'plant-map.json'), 'utf8'),
    );
    const { problems } = generate(root);
    expect(problems.some((problem) => problem.includes('tank-level-fault-reset') && problem.includes('has no plant-map.json'))).toBe(true);
    expect(
      problems.some(
        (problem) => problem.includes('motor-plant-feedback/plant-map.json') && problem.includes('differs from the manifest plant'),
      ),
    ).toBe(true);
  });

  it('is current as a file: `--check` of the generator exits 0', () => {
    const run = Bun.spawnSync(['bun', join(import.meta.dir, 'generate-lesson-index.ts'), '--check'], { cwd: ROOT });
    expect({ code: run.exitCode, out: run.stdout.toString(), err: run.stderr.toString() }).toEqual({
      code: 0,
      out: 'lesson index is current\n',
      err: '',
    });
  });

  it('refuses a scenario that changed without its hash being re-pinned, then accepts it with a new version', () => {
    const lessons = copyOfLessons();
    const scenarioFile = join(lessons, 'motor-start-stop-safe', 'scenario.json');
    const scenario = JSON.parse(readFileSync(scenarioFile, 'utf8')) as { durationMs: number; expectations: unknown[] };
    scenario.expectations.pop();
    writeFileSync(scenarioFile, JSON.stringify(scenario));
    const stale = generate(lessons);
    expect(stale.problems.some((problem) => problem.includes('motor-start-stop-safe') && problem.includes('scenario hash'))).toBe(true);

    expect(updateHashes(lessons)).toEqual(['motor-start-stop-safe']);
    const pinned = generate(lessons);
    expect(pinned.problems.filter((problem) => problem.startsWith('motor-start-stop-safe: scenario hash'))).toEqual([]);
    const before = loadLessonPackages(LESSONS_DIRECTORY).packages.find((item) => item.id === 'motor-start-stop-safe')!;
    const after = loadLessonPackages(lessons).packages.find((item) => item.id === 'motor-start-stop-safe');
    expect(after?.manifest.version).toBe(before.manifest.version + 1);
    expect(after?.manifest.scenario.sha256).not.toBe(before.manifest.scenario.sha256);
  });

  it('raises the version of a lesson whose learner-visible content changed, once, and leaves the others alone', () => {
    const lessons = copyOfLessons();
    const file = join(lessons, 'first-blink-simulation', 'lesson.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8')) as { version: number; unsupported: { hardware: { reason: { en: string } } } };
    manifest.unsupported.hardware.reason.en = 'A changed reason.';
    writeFileSync(file, JSON.stringify(manifest));
    expect(updateHashes(lessons)).toEqual(['first-blink-simulation']);
    expect(loadLessonPackages(lessons).packages.find((item) => item.id === 'first-blink-simulation')?.manifest.version).toBe(
      manifest.version + 1,
    );
    // Run again: the version is already raised over the committed index, so nothing changes.
    expect(updateHashes(lessons)).toEqual([]);
  });

  it('holds the course structure of lessons/course.json, and refuses a missing or broken course file (LRN-005)', () => {
    expect(LESSON_INDEX.course.modules).toHaveLength(20);
    const missing = copyOfLessons();
    rmSync(join(missing, 'course.json'));
    expect(generate(missing).problems).toEqual(['course.json: the course file is missing']);
    const broken = copyOfLessons();
    const file = join(broken, 'course.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace('"requires": 1', '"requires": 5'));
    expect(generate(broken).problems.some((problem) => problem.startsWith('course.json: module 2') && problem.includes('requires'))).toBe(
      true,
    );
  });

  it('refuses a lesson placed in a module the manifest cannot name or at another level than its module (LRN-005, LRN-007)', () => {
    const lessons = copyOfLessons();
    const file = join(lessons, 'scan-cycle-one-scan-memory', 'lesson.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace('"module": 1', '"module": 40'));
    expect(
      generate(lessons).problems.some(
        (problem) => problem.startsWith('scan-cycle-one-scan-memory/lesson.json') && problem.includes('manifest.module'),
      ),
    ).toBe(true);
    const wrongLevel = copyOfLessons();
    const other = join(wrongLevel, 'scan-cycle-one-scan-memory', 'lesson.json');
    writeFileSync(other, readFileSync(other, 'utf8').replace('"level": "foundation"', '"level": "advanced"'));
    expect(generate(wrongLevel).problems.some((problem) => problem.startsWith('scan-cycle-one-scan-memory: level advanced'))).toBe(true);
  });

  it('refuses a lesson whose text quotes a time its scenario does not have', () => {
    const lessons = copyOfLessons();
    const textFile = join(lessons, 'motor-plant-feedback', 'text.en.json');
    writeFileSync(textFile, readFileSync(textFile, 'utf8').replace('{{t:10}}', '{{t:15}}'));
    expect(generate(lessons).problems.some((problem) => problem.includes('time 15 ms is not on the timeline'))).toBe(true);
  });

  it('refuses a lesson without its two hint levels or without the six stages', () => {
    const lessons = copyOfLessons();
    const textFile = join(lessons, 'edge-counter-pulses', 'text.es.json');
    const text = JSON.parse(readFileSync(textFile, 'utf8')) as { hints: unknown[]; stages: Array<{ key: string }> };
    text.hints.pop();
    text.stages = text.stages.filter((stage) => stage.key !== 'edit');
    writeFileSync(textFile, JSON.stringify(text));
    const { problems } = generate(lessons);
    expect(problems.some((problem) => problem.includes('level 1 and level 2'))).toBe(true);
    expect(problems.some((problem) => problem.includes('objective, predict, edit, run, observe, reflect'))).toBe(true);
  });

  it('LRN-029 refuses English and Spanish texts that do not have the same structure', () => {
    const lessons = copyOfLessons();
    const textFile = join(lessons, 'scan-cycle-one-scan-memory', 'text.es.json');
    const text = JSON.parse(readFileSync(textFile, 'utf8')) as { objectives: string[] };
    text.objectives.push('Un tercer objetivo que el inglés no tiene.');
    writeFileSync(textFile, JSON.stringify(text));
    expect(generate(lessons).problems.some((problem) => problem.includes('same structure'))).toBe(true);
  });
});

const SOURCE_ROOTS = [
  'packages/zplc-ide/src',
  'packages/zplc-ide/electron',
  'packages/zplc-ide/scripts',
  'packages/zplc-compiler/src',
  'packages/zplc-hil/src',
  'scripts',
  'tools',
];
const SKIPPED = /(?:^|\/)(?:node_modules|dist|electron-dist|build|generated|fixtures)(?:\/|$)|\.test\.[cm]?[jt]sx?$|\.d\.ts$/;
const CODE = /\.(?:ts|tsx|js|jsx|mjs|cjs)$/;

function productFiles(directory: string): string[] {
  const result: string[] = [];
  const base = join(ROOT, directory);
  if (!existsSync(base)) return result;
  const walk = (current: string): void => {
    for (const name of readdirSync(current)) {
      const path = join(current, name);
      const relativePath = relative(ROOT, path).replaceAll('\\', '/');
      if (SKIPPED.test(relativePath)) continue;
      if (statSync(path).isDirectory()) walk(path);
      else if (CODE.test(name)) result.push(path);
    }
  };
  walk(base);
  return result;
}

describe('lesson ids have one source (LRN-028)', () => {
  const ids = loadLessonPackages().packages.map((item) => item.id);

  it('knows the lesson ids from the manifests', () => {
    expect(ids.length).toBeGreaterThanOrEqual(10);
  });

  it('is not repeated as a hand-written list in any product source file', () => {
    const offenders: string[] = [];
    for (const directory of SOURCE_ROOTS) {
      for (const file of productFiles(directory)) {
        const text = readFileSync(file, 'utf8');
        const named = ids.filter((id) => text.includes(`'${id}'`) || text.includes(`"${id}"`) || text.includes(`\`${id}\``));
        // One literal is a typed constant that stops compiling when the lesson goes; two or more is a list.
        if (named.length >= 2) offenders.push(`${relative(ROOT, file)}: ${named.length} lesson ids`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('the reading pages in the generated index (LRN-042)', () => {
  const FIXTURE = join(ROOT, 'packages/zplc-ide/src/learn/fixtures/reading/valid');
  const LESSON = 'first-blink-simulation';
  /** A copy of the lessons in which LESSON has no reading page, whether or not the shipped lesson has one. */
  const withoutReading = (): string => {
    const lessons = copyOfLessons();
    for (const file of ['reading.en.md', 'reading.es.md', 'reading', 'images'])
      rmSync(join(lessons, LESSON, file), { recursive: true, force: true });
    return lessons;
  };
  /** A copy of the lessons in which LESSON has the fixture reading page instead of its own. */
  const withReading = (): string => {
    const lessons = withoutReading();
    cpSync(FIXTURE, join(lessons, LESSON), { recursive: true });
    return lessons;
  };
  /** The lessons of a copy that hold a reading page. */
  const readingIds = (lessons: string): string[] =>
    readdirSync(lessons)
      .filter((id) => existsSync(join(lessons, id, 'reading.en.md')))
      .sort();

  it('bundles the reading of a lesson that has one, and the data differs from the committed file, which `--check` refuses', () => {
    const lessons = withReading();
    const { problems, data } = generate(lessons);
    expect(problems).toEqual([]);
    const entries = (JSON.parse(data) as { lessons: Array<{ id: string; reading?: { en: string; images: string[] } }> }).lessons;
    expect(entries.find((entry) => entry.id === LESSON)?.reading?.images).toEqual(['images/dot.png', 'images/panel.svg']);
    // every lesson of the copy that holds a reading page is bundled with it, the fixture lesson among them
    expect(readingIds(lessons)).toContain(LESSON);
    expect(
      entries
        .filter((entry) => entry.reading)
        .map((entry) => entry.id)
        .sort(),
    ).toEqual(readingIds(lessons));
    expect(readFileSync(join(ROOT, 'packages/zplc-ide/src/generated/lessonIndex.json'), 'utf8')).not.toBe(data);
  });

  it('leaves the bytes of every lesson without reading as they are', () => {
    const plain = generate(copyOfLessons());
    expect(plain.problems).toEqual([]);
    expect(plain.data).toBe(readFileSync(join(ROOT, 'packages/zplc-ide/src/generated/lessonIndex.json'), 'utf8'));
    const bare = generate(withoutReading());
    expect(bare.problems).toEqual([]);
    const entries = (JSON.parse(bare.data) as { lessons: Array<{ id: string }> }).lessons;
    expect(entries.find((entry) => entry.id === LESSON)).not.toHaveProperty('reading');
  });

  it('reports a broken reading page through the generator, with the lesson and the line', () => {
    const lessons = withReading();
    const file = join(lessons, LESSON, 'reading.en.md');
    writeFileSync(file, readFileSync(file, 'utf8').replace('## A first page', '# A first page'));
    // The broken page drops the lesson from the packages, so its dependants also report it missing.
    expect(generate(lessons).problems.filter((problem) => problem.startsWith(LESSON))).toEqual([
      `${LESSON}/reading.en.md:1: level-1 headings are not allowed: the title comes from the lesson text`,
    ]);
  });

  it('counts a change of the reading as learner-visible: the version of the lesson is raised once', () => {
    const lessons = withReading();
    const before = loadLessonPackages(LESSONS_DIRECTORY).packages.find((item) => item.id === LESSON)!.manifest.version;
    expect(updateHashes(lessons)).toEqual([LESSON]);
    expect(loadLessonPackages(lessons).packages.find((item) => item.id === LESSON)?.manifest.version).toBe(before + 1);
    expect(updateHashes(lessons)).toEqual([]);
  });
});

describe('the contributing page names the files the generator writes', () => {
  it('lists every generated lesson file in both languages', () => {
    const files = ['lessonIndex.ts', 'lessonIndex.json', 'lessonIds.ts', 'lessonCatalog.json', 'lessonContent.json'];
    for (const page of ['docs/docs/contributing/index.md', 'docs/i18n/es/docusaurus-plugin-content-docs/current/contributing/index.md']) {
      const text = readFileSync(join(ROOT, page), 'utf8');
      for (const file of files) expect({ page, file, found: text.includes(file) }).toEqual({ page, file, found: true });
    }
  });
});

describe('the paths of the course in the generated index (LRN-043)', () => {
  const pathOf = (lessons: string[]) => ({
    id: 'ladder',
    title: { en: 'Ladder', es: 'Escalera' },
    summary: { en: 'Ladder from zero.', es: 'Escalera desde cero.' },
    rationale: { en: 'Contacts first.', es: 'Primero los contactos.' },
    language: 'LD',
    lessons,
  });
  const withPaths = (paths: unknown[]): string => {
    const lessons = copyOfLessons();
    const file = join(lessons, 'course.json');
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), paths }));
    return lessons;
  };

  it('embeds the paths of course.json in the index, and a course without paths adds no key', () => {
    const { problems, data } = generate(withPaths([pathOf(['blinky-ladder-timer-feedback', 'seal-in-ladder'])]));
    expect(problems).toEqual([]);
    expect((JSON.parse(data) as { course: { paths: unknown[] } }).course.paths).toEqual([
      pathOf(['blinky-ladder-timer-feedback', 'seal-in-ladder']),
    ]);
    const withoutPaths = copyOfLessons();
    const file = join(withoutPaths, 'course.json');
    const { paths: _paths, ...course } = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
    writeFileSync(file, JSON.stringify(course));
    expect((JSON.parse(generate(withoutPaths).data) as { course: object }).course).not.toHaveProperty('paths');
  });

  it('refuses a path that names a lesson no package has, or a path with a broken definition', () => {
    expect(generate(withPaths([pathOf(['blinky-ladder-timer-feedback', 'ld-nope'])])).problems).toEqual([
      'path ladder: lesson "ld-nope" is not a lesson',
    ]);
    expect(generate(withPaths([{ ...pathOf(['seal-in-ladder']), language: 'C' }])).problems).toEqual([
      'course.json: path ladder: language must be one of ST, LD, FBD, SFC, IL',
    ]);
  });
});
