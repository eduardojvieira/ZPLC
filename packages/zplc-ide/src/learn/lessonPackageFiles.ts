/**
 * Reads the lesson packages of `packages/zplc-ide/lessons/` from disk (Node only; the application reads the generated
 * index instead). Shared by the generator `tools/ci/generate-lesson-index.ts` and by the lesson CI.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { normalizeAddress } from '../boards/boardIoMapping';
import { loadLDFile } from '../models/visualFileLoad';
import { planTryLab } from '../runtime/tryLab';
import { joinLearnerBoards, validateKit, type LearnerKit } from '../boards/wiring/kit';
import {
  WIRING_FILE,
  programWiringProblems,
  validateWiring,
  wiringBoardProblems,
  wiringSafetyProblems,
  type WiringBoard,
  type WiringFile,
} from '../boards/wiring/wiring';
import { parseScene } from '../plant/core/scene';
import { normalizePlantMap, plantKindOf, validatePlantMap, type PlantMap } from '../plants/plantMap';
import { validateCourseDefinition, validateCoursePlacement, type CourseDefinition } from './courseDefinition';
import {
  canonicalJson,
  checkReading,
  expandText,
  hardwareToleranceProblems,
  parseScenarioFile,
  readingCitedFiles,
  readingOf,
  textShape,
  validateChecks,
  validateManifest,
  validateText,
  type LessonChecks,
  type LessonIndex,
  type LessonIndexEntry,
  type LessonLocale,
  type LessonManifest,
  type LessonText,
  type ReadingSource,
  type ScenarioFile,
} from './lessonPackage';

export const LESSONS_DIRECTORY = join(import.meta.dir, '..', '..', 'lessons');
export const PROJECTS_DIRECTORY = join(import.meta.dir, '..', '..', 'projects');
/** The shipped scenes: one directory per scene, with `scene.json` in it (spec 012). */
export const SCENES_DIRECTORY = join(import.meta.dir, '..', '..', 'plant-scenes');
/** The board I/O manifest of the firmware: the one source of the pins of the learner boards (IO-001). */
export const BOARDS_FILE = join(import.meta.dir, '..', '..', '..', '..', 'firmware', 'app', 'boards', 'boards.json');
const LOCALES: readonly LessonLocale[] = ['en', 'es'];

export const sha256Hex = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');
/** The hash the manifest carries: SHA-256 of the canonical JSON of the scenario. */
export const scenarioHash = (scenario: unknown): string => sha256Hex(canonicalJson(scenario));

export interface LessonPackage {
  id: string;
  directory: string;
  manifest: LessonManifest;
  scenario: ScenarioFile;
  scenarioBytes: string;
  texts: Record<LessonLocale, LessonText>;
  checks: LessonChecks | undefined;
  /** The plant's mapping to the starter's I/O (LRN-021); null for a lesson without a plant. */
  plantMap: PlantMap | null;
  /** The parts of a lesson on the hardware track (LRN-014); null for any other lesson. */
  wiring: WiringFile | null;
  /** The reading page and the files it uses (LRN-039, LRN-042); null for a lesson without one. */
  reading: ReadingSource | null;
}

/**
 * The learner boards of the course: the boards `kit.json` beside the lessons names, with the pins of their supply and
 * ground, and their I/O description from boards.json. A broken kit or board entry is reported and leaves no board.
 */
export function loadLearnerBoards(
  lessonsDirectory = LESSONS_DIRECTORY,
  boardsFile = BOARDS_FILE,
): { kit?: LearnerKit; boards: WiringBoard[]; problems: string[] } {
  const problems: string[] = [];
  const kit = readJson(join(lessonsDirectory, 'kit.json'), problems);
  const manifest = readJson(boardsFile, problems);
  if (problems.length > 0) return { boards: [], problems };
  const invalid = validateKit(kit).map((problem) => `kit.json: ${problem}`);
  if (invalid.length > 0) return { boards: [], problems: invalid };
  return { kit: kit as LearnerKit, ...joinLearnerBoards(kit as LearnerKit, manifest) };
}

/** `AT %QX0.0` of Structured Text and Instruction List, `"address": "%I0.0"` of the Ladder, FBD and SFC documents. */
const LOCATED = /\bAT\s+(%[IQ][XWB]?\d+(?:\.\d)?)|"address"\s*:\s*"(%[IQ][XWB]?\d+(?:\.\d)?)"/gi;

/** The process-image addresses the sources of a project locate, normalized and sorted, and the ones its io.virtual declares. */
export function programAddresses(projectDirectory: string): { addresses: string[]; virtual: string[] } {
  const sources = join(projectDirectory, 'src');
  const found = new Set<string>();
  for (const file of readdirSync(sources).sort()) {
    for (const match of readFileSync(join(sources, file), 'utf8').matchAll(LOCATED)) {
      const address = normalizeAddress(match[1] ?? match[2]!);
      if (address) found.add(address);
    }
  }
  const config = JSON.parse(readFileSync(join(projectDirectory, 'zplc.json'), 'utf8')) as { io?: { virtual?: Array<{ address: string }> } };
  const virtual = (config.io?.virtual ?? [])
    .map((row) => normalizeAddress(row.address))
    .filter((address): address is string => address !== undefined);
  return { addresses: [...found].sort(), virtual: virtual.sort() };
}

/** Reads and validates `course.json` beside the lesson packages. A missing or broken file is reported and leaves no course. */
export function loadCourse(lessonsDirectory = LESSONS_DIRECTORY): { course: CourseDefinition | undefined; problems: string[] } {
  const file = join(lessonsDirectory, 'course.json');
  if (!existsSync(file)) return { course: undefined, problems: ['course.json: the course file is missing'] };
  const here: string[] = [];
  const raw = readJson(file, here);
  if (here.length > 0) return { course: undefined, problems: here };
  const problems = validateCourseDefinition(raw).map((problem) => `course.json: ${problem}`);
  return { course: problems.length === 0 ? (raw as CourseDefinition) : undefined, problems };
}

export interface LoadedPackages {
  packages: LessonPackage[];
  problems: string[];
}

function readJson(path: string, problems: string[]): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    problems.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}

/** The files under `directory/<name>` as package-relative paths, one level of subdirectories included, in a stable order. */
function filesUnder(directory: string, name: string): string[] {
  const base = join(directory, name);
  if (!existsSync(base)) return [];
  return readdirSync(base, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => `${name}/${relative(base, join(entry.parentPath, entry.name)).split(sep).join('/')}`)
    .sort();
}

/** Reads the reading page of a package, or reports why it cannot be: the two pages come together, the files belong to a page. */
function loadReading(directory: string, id: string, problems: string[]): ReadingSource | null {
  const pages = LOCALES.map((locale) => existsSync(join(directory, `reading.${locale}.md`)));
  const files = [...filesUnder(directory, 'reading'), ...filesUnder(directory, 'images')];
  if (pages.some(Boolean) && !pages.every(Boolean)) {
    problems.push(`${id}: reading.en.md and reading.es.md must both exist or neither`);
    return null;
  }
  if (!pages.every(Boolean)) {
    if (files.length > 0) problems.push(`${id}: the reading/ and images/ files belong to a lesson with a reading page`);
    return null;
  }
  const page = (locale: LessonLocale): string => readFileSync(join(directory, `reading.${locale}.md`), 'utf8');
  return {
    en: page('en'),
    es: page('es'),
    files: Object.fromEntries(
      files.filter((path) => path.startsWith('reading/')).map((path) => [path, readFileSync(join(directory, path), 'utf8')]),
    ),
    images: Object.fromEntries(
      files.filter((path) => path.startsWith('images/')).map((path) => [path, new Uint8Array(readFileSync(join(directory, path)))]),
    ),
  };
}

/**
 * The checks of a reading page that need the compiler, the Ladder loader and the starter: every `ld-figure` file loads as a
 * Ladder model, every `ld-try` program compiles and names only its own variables, as the try-it lab plans it, and the files
 * the prose cites exist in the starter.
 */
function readingFileProblems(source: ReadingSource, scenario: ScenarioFile, starterRoot: string): string[] {
  const problems: string[] = [];
  const checked = checkReading(source, scenario);
  if (checked.problems.length > 0) return checked.problems;
  for (const directive of checked.directives) {
    if (directive.kind !== 'ld-figure' && directive.kind !== 'ld-try') continue;
    const text = source.files[directive.data.src]!;
    if (directive.kind === 'ld-figure') {
      const loaded = loadLDFile(directive.data.src, text);
      if (!loaded.ok) problems.push(`${directive.data.src} is not a Ladder file: ${loaded.error.violations.join('; ')}`);
      continue;
    }
    // The lab's own plan: the same compilation and the same name resolution the reading page will run (LRN-041).
    const planned = planTryLab(text, directive.data);
    if (planned.ok) continue;
    if (planned.reason === 'compile') problems.push(`${directive.data.src} does not compile: ${planned.message.split('\n', 1)[0]}`);
    else if (planned.reason === 'input') problems.push(`${directive.data.src} has no BOOL input ${planned.name} for its ld-try`);
    else problems.push(`${directive.data.src} has no output ${planned.name} for its ld-try`);
  }
  for (const locale of LOCALES)
    for (const file of readingCitedFiles(checked.expanded[locale]))
      if (!existsSync(join(starterRoot, file))) problems.push(`reading.${locale}.md: cites ${file}, which the starter does not have`);
  return problems;
}

/** Loads and validates every package. A broken package is reported by its problems and left out. */
export function loadLessonPackages(
  lessonsDirectory = LESSONS_DIRECTORY,
  projectsDirectory = PROJECTS_DIRECTORY,
  scenesDirectory = SCENES_DIRECTORY,
): LoadedPackages {
  const problems: string[] = [];
  const packages: LessonPackage[] = [];
  let learnerBoards: ReturnType<typeof loadLearnerBoards> | undefined;
  const directories = readdirSync(lessonsDirectory)
    .filter((name) => statSync(join(lessonsDirectory, name)).isDirectory())
    .sort();
  for (const id of directories) {
    const directory = join(lessonsDirectory, id);
    const here: string[] = [];
    const manifest = readJson(join(directory, 'lesson.json'), here);
    const manifestProblems = validateManifest(manifest);
    here.push(...manifestProblems.map((problem) => `${id}/lesson.json: ${problem}`));
    if (manifestProblems.length > 0 || manifest === undefined) {
      problems.push(...here);
      continue;
    }
    const typed = manifest as LessonManifest;
    if (typed.id !== id) here.push(`${id}/lesson.json: id "${typed.id}" must equal the directory name`);
    const scenarioRaw = readJson(join(directory, typed.scenario.file), here);
    const scenarioParsed = parseScenarioFile(scenarioRaw);
    here.push(...scenarioParsed.problems.map((problem) => `${id}/${typed.scenario.file}: ${problem}`));
    const texts: Partial<Record<LessonLocale, LessonText>> = {};
    for (const locale of LOCALES) {
      const raw = readJson(join(directory, `text.${locale}.json`), here);
      const textProblems = validateText(raw);
      here.push(...textProblems.map((problem) => `${id}/text.${locale}.json: ${problem}`));
      if (textProblems.length === 0) texts[locale] = raw as LessonText;
    }
    let checks: LessonChecks | undefined;
    if (existsSync(join(directory, 'checks.json'))) {
      const raw = readJson(join(directory, 'checks.json'), here);
      const checkProblems = validateChecks(raw);
      here.push(...checkProblems.map((problem) => `${id}/checks.json: ${problem}`));
      if (checkProblems.length === 0) checks = raw as LessonChecks;
    }
    // LRN-021: a lesson that names a plant ships that plant's mapping next to its starter; one that does not ships none.
    let plantMap: PlantMap | null = null;
    const hasMap = existsSync(join(directory, 'plant-map.json'));
    if (typed.plant !== null && !hasMap) here.push(`${id}: the lesson names the plant "${typed.plant}" but has no plant-map.json`);
    const scene = typeof typed.scene === 'string' ? typed.scene : null;
    if (scene !== null && !hasMap) here.push(`${id}: the lesson names the scene "${scene}" but has no plant-map.json`);
    if (typed.plant === null && scene === null && hasMap)
      here.push(`${id}: plant-map.json belongs to a lesson that names a plant or a scene`);
    if (scene !== null && hasMap) {
      const raw = readJson(join(directory, 'plant-map.json'), here);
      const mapProblems = validatePlantMap(raw);
      here.push(...mapProblems.map((problem) => `${id}/plant-map.json: ${problem}`));
      if (mapProblems.length === 0) {
        plantMap = raw as PlantMap;
        const target = normalizePlantMap(plantMap).target;
        const mapScene = 'scene' in target ? target.scene : undefined;
        if (mapScene !== scene)
          here.push(`${id}/plant-map.json: ${mapScene ? `scene "${mapScene}"` : 'a 2.0 plant'} differs from the manifest scene "${scene}"`);
      }
    }
    if (scene !== null) {
      const sceneFile = join(scenesDirectory, scene, 'scene.json');
      if (!existsSync(sceneFile))
        here.push(`${id}: the lesson names the scene "${scene}" but plant-scenes/${scene}/scene.json does not exist`);
      else {
        const parsed = parseScene(readFileSync(sceneFile, 'utf8'));
        if ('problems' in parsed)
          here.push(
            ...parsed.problems.map((problem) => `${id}/scene ${scene}: ${problem.path ? `${problem.path}: ` : ''}${problem.message}`),
          );
      }
      if ((scenarioRaw as { scene?: unknown } | undefined)?.scene === undefined)
        here.push(`${id}/${typed.scenario.file}: a lesson that names a scene has a scenario with a "scene" block`);
    }
    if (typed.plant !== null && hasMap) {
      const raw = readJson(join(directory, 'plant-map.json'), here);
      const mapProblems = validatePlantMap(raw);
      here.push(...mapProblems.map((problem) => `${id}/plant-map.json: ${problem}`));
      if (mapProblems.length === 0) {
        plantMap = raw as PlantMap;
        const mapPlant = plantKindOf(plantMap);
        if (mapPlant !== typed.plant)
          here.push(`${id}/plant-map.json: plant "${mapPlant ?? 'a scene'}" differs from the manifest plant "${typed.plant}"`);
      }
    }
    // LRN-013, LRN-014: a lesson on the hardware track ships its wiring, which fits both learner boards and its program.
    let wiring: WiringFile | null = null;
    const hasWiring = existsSync(join(directory, WIRING_FILE));
    if (typed.hardware && !hasWiring) here.push(`${id}: the lesson is on the hardware track but has no ${WIRING_FILE}`);
    if (!typed.hardware && hasWiring) here.push(`${id}: ${WIRING_FILE} belongs to a lesson on the hardware track`);
    if (typed.hardware && hasWiring) {
      const raw = readJson(join(directory, WIRING_FILE), here);
      const shape = validateWiring(raw);
      here.push(...shape.map((problem) => `${id}/${WIRING_FILE}: ${problem}`));
      learnerBoards ??= loadLearnerBoards(lessonsDirectory);
      here.push(...learnerBoards.problems);
      if (shape.length === 0 && learnerBoards.problems.length === 0) {
        wiring = raw as WiringFile;
        const solution = join(projectsDirectory, typed.solution.project);
        const fits = [...wiringBoardProblems(wiring, learnerBoards.boards), ...wiringSafetyProblems(wiring, learnerBoards.boards)];
        const program = existsSync(join(solution, 'zplc.json')) ? programAddresses(solution) : undefined;
        const used =
          fits.length === 0 && program ? programWiringProblems(wiring, learnerBoards.boards, program.addresses, program.virtual) : [];
        here.push(...[...fits, ...used].map((problem) => `${id}/${WIRING_FILE}: ${problem}`));
      }
      // LRN-024: the time tolerance covers a sampling period of the check and a scan of the starter's slowest task.
      const starterConfig = join(projectsDirectory, typed.starter.project, 'zplc.json');
      const tasks = existsSync(starterConfig)
        ? ((JSON.parse(readFileSync(starterConfig, 'utf8')) as { tasks?: Array<{ interval_ms?: unknown }> }).tasks ?? [])
        : [];
      const scans = tasks
        .map((task) => task.interval_ms)
        .filter((interval): interval is number => typeof interval === 'number' && interval > 0);
      if (scans.length > 0)
        here.push(...hardwareToleranceProblems(typed.hardware.tolerances.timeMs, Math.max(...scans)).map((problem) => `${id}: ${problem}`));
    }
    const scenario = scenarioParsed.scenario;
    if (scenario) {
      if (scenario.id !== typed.scenario.id)
        here.push(`${id}: scenario id "${scenario.id}" differs from the manifest "${typed.scenario.id}"`);
      if (scene !== null && scenario.plant !== undefined)
        here.push(
          `${id}/${typed.scenario.file}: scenario.plant: a scene lesson names its scene in the scenario's scene block, not a plant`,
        );
      else if ((scenario.plant ?? null) !== typed.plant)
        here.push(`${id}: manifest plant "${typed.plant}" differs from the scenario plant "${scenario.plant ?? null}"`);
      const hash = scenarioHash(scenarioRaw);
      if (hash !== typed.scenario.sha256)
        here.push(
          `${id}: scenario hash is ${hash} but the manifest pins ${typed.scenario.sha256}; bump the lesson version and pin the new hash`,
        );
      for (const part of [typed.starter, typed.solution]) {
        const project = join(projectsDirectory, part.project);
        if (!existsSync(join(project, 'zplc.json'))) here.push(`${id}: example project "${part.project}" does not exist`);
        else if (!existsSync(join(project, part.program)))
          here.push(`${id}: "${part.program}" does not exist in example project "${part.project}"`);
      }
    }
    const reading = loadReading(directory, id, here);
    if (reading && scenario)
      here.push(
        ...readingFileProblems(reading, scenario, join(projectsDirectory, typed.starter.project)).map((problem) =>
          /^(?:reading\.(?:en|es)\.md|images\/)/.test(problem) ? `${id}/${problem}` : `${id}: ${problem}`,
        ),
      );
    problems.push(...here);
    if (here.length === 0 && scenario && texts.en && texts.es) {
      packages.push({
        id,
        directory,
        manifest: typed,
        scenario,
        scenarioBytes: canonicalJson(scenarioRaw),
        texts: { en: texts.en, es: texts.es },
        checks,
        plantMap,
        wiring,
        reading,
      });
    }
  }
  return { packages, problems };
}

/**
 * Cross-package rules: unique ids, one lesson per order of a module (the course sorts by module, then order), existing and acyclic
 * prerequisites, the same text structure in every language.
 */
export function validateCourse(packages: readonly LessonPackage[], course?: CourseDefinition): string[] {
  const problems: string[] = course
    ? validateCoursePlacement(
        course,
        packages.map(({ manifest }) => manifest),
      )
    : [];
  const ids = new Set(packages.map((item) => item.id));
  const places = new Map<string, string>();
  for (const { id, manifest } of packages) {
    const place = `order ${manifest.order} of module ${manifest.module}`;
    const other = places.get(place);
    if (other) problems.push(`${id}: ${place} is also used by ${other}`);
    places.set(place, id);
    for (const prerequisite of manifest.prerequisites)
      if (!ids.has(prerequisite)) problems.push(`${id}: prerequisite "${prerequisite}" is not a lesson`);
  }
  const visiting = new Set<string>();
  const done = new Set<string>();
  const visit = (id: string): void => {
    if (done.has(id)) return;
    if (visiting.has(id)) {
      problems.push(`${id}: prerequisites form a cycle`);
      return;
    }
    visiting.add(id);
    for (const prerequisite of packages.find((item) => item.id === id)?.manifest.prerequisites ?? [])
      if (ids.has(prerequisite)) visit(prerequisite);
    visiting.delete(id);
    done.add(id);
  };
  for (const { id } of packages) visit(id);
  for (const { id, texts } of packages) {
    if (textShape(texts.en) !== textShape(texts.es))
      problems.push(`${id}: English and Spanish do not have the same structure (stage keys, hint levels, quoted facts)`);
  }
  return problems;
}

/** The generated index of the packages, in course order, with the text expanded. Problems of expansion are returned. */
export function buildIndex(packages: readonly LessonPackage[], course: CourseDefinition): { index: LessonIndex; problems: string[] } {
  const problems: string[] = [];
  const lessons: LessonIndexEntry[] = [...packages]
    .sort((left, right) => left.manifest.order - right.manifest.order || left.manifest.module - right.manifest.module)
    .map(({ id, manifest, scenario, scenarioBytes, texts, plantMap, wiring, reading }) => {
      const expanded = Object.fromEntries(
        LOCALES.map((locale) => {
          const result = expandText(texts[locale], scenario, locale);
          problems.push(...result.problems.map((problem) => `${id}/text.${locale}.json: ${problem}`));
          return [locale, result.text];
        }),
      ) as unknown as LessonIndexEntry['text'];
      const bundled = reading ? readingOf(reading, scenario) : undefined;
      problems.push(...(bundled?.problems ?? []).map((problem) => `${id}/${problem}`));
      return {
        id: manifest.id,
        version: manifest.version,
        order: manifest.order,
        module: manifest.module,
        level: manifest.level,
        prerequisites: manifest.prerequisites,
        languages: manifest.languages,
        tracks: manifest.tracks,
        unsupported: manifest.unsupported,
        plant: manifest.plant,
        ...(typeof manifest.scene === 'string' ? { scene: manifest.scene } : {}),
        plantMap,
        estimatedMinutes: manifest.estimatedMinutes,
        starter: manifest.starter,
        solution: manifest.solution,
        scenario: {
          id: manifest.scenario.id,
          path: manifest.scenario.path,
          sha256: manifest.scenario.sha256,
          tickMs: scenario.tickMs,
          durationMs: scenario.durationMs,
          assertions: scenario.expectations.length,
          canonical: scenarioBytes,
        },
        regressionScenarios: manifest.regressionScenarios,
        hardware: manifest.hardware && wiring ? { wiring, tolerances: manifest.hardware.tolerances } : null,
        text: expanded,
        ...(bundled ? { reading: bundled.reading } : {}),
      };
    });
  return { index: { schemaVersion: 1, lessons, course }, problems };
}

const HEADER = [
  '// GENERATED by tools/ci/generate-lesson-index.ts from packages/zplc-ide/lessons/*/. Do not edit.',
  '// `bun tools/ci/generate-lesson-index.ts --check` fails when this file or lessonIndex.json is out of date with the lesson packages.',
  '// It is the one source of lesson ids (LRN-028): Studio, the progress store and the MCP course resource read it.',
  '// The data is in lessonIndex.json so that this module stays small (IDE-014 measures modules, not data files).',
].join('\n');

/** The exact text of `src/generated/lessonIndex.ts`: the id list and the type, over the data of `lessonIndex.json`. */
export function renderIndexModule(index: LessonIndex): string {
  const ids = index.lessons.map((lesson) => JSON.stringify(lesson.id)).join(',\n  ');
  return (
    `${HEADER}\nimport type { LessonIndex } from '../learn/lessonPackage';\nimport data from './lessonIndex.json';\n\nexport const ` +
    `LESSON_IDS = [\n  ${ids},\n] as const;\n\nexport type LessonId = typeof LESSON_IDS[number];\n\nexport const LESSON_INDEX = data as ` +
    `unknown as LessonIndex;\n`
  );
}

/** The exact text of `src/generated/lessonIndex.json`. */
export function renderIndexData(index: LessonIndex): string {
  return `${JSON.stringify(index, null, 2)}\n`;
}

/** The exact text of `src/generated/lessonIds.ts`: the ids alone, so the start page needs no lesson data for them. */
export function renderLessonIdsModule(index: LessonIndex): string {
  const ids = index.lessons.map((lesson) => JSON.stringify(lesson.id)).join(',\n  ');
  return (
    '// GENERATED by tools/ci/generate-lesson-index.ts from the lesson packages. Do not edit.\n' +
    '// The ids of the lessons, without their text or readings (LRN-028).\n' +
    `export const LESSON_IDS = [\n  ${ids},\n] as const;\n\nexport type LessonId = typeof LESSON_IDS[number];\n`
  );
}

/** The exact text of `src/generated/lessonCatalog.json`: the list data the Welcome screen and Learn home need at start. */
export function renderLessonCatalogData(index: LessonIndex): string {
  const lessons = index.lessons.map((entry) => {
    const { reading, ...rest } = entry;
    const text = Object.fromEntries(
      LOCALES.map((locale) => {
        const full = entry.text[locale];
        return [
          locale,
          {
            title: full.title,
            summary: full.summary,
            scope: full.scope,
            objectives: full.objectives,
            stages: [],
            hints: [],
            faultCases: [],
          },
        ];
      }),
    ) as unknown as LessonIndexEntry['text'];
    return { ...rest, text, ...(reading ? { hasReading: true } : {}) };
  });
  return `${JSON.stringify({ schemaVersion: index.schemaVersion, lessons, course: index.course }, null, 2)}\n`;
}

/** The exact text of `src/generated/lessonContent.json`: the full text and reading page of every lesson, loaded on use. */
export function renderLessonContentData(index: LessonIndex): string {
  const content = Object.fromEntries(
    index.lessons.map((entry) => [entry.id, { text: entry.text, ...(entry.reading ? { reading: entry.reading } : {}) }]),
  );
  return `${JSON.stringify(content, null, 2)}\n`;
}
