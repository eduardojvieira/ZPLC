/**
 * The merge of the runs of one UXV pass (spec 014 UXV-003, UXV-004, UXV-005):
 *
 *   bun scripts/ux/merge.ts --out <folder> <run>...        (bun run merge:uxv --out <folder> <run>...)
 *
 * A pass of D-36 runs as several capture runs (one per condition, the lessons, the 3D set of scripts/plant/uxvSet.ts), each in its
 * own folder, so that a failure costs one run. The merge copies their pictures into one folder and writes what a single full run
 * would: one `manifest.json` (the union of the captures, unreached surfaces, notes and failed conditions; the defect summary and
 * the states no capture shows computed again over the union), the sheets of sheets.ts (`sheet-<area>-NN.html` per section of
 * screens.md, `sheet-lessons-NN.html`, the same per area a run names itself (the 3D set), at most 8 pictures each, under 8 MB with
 * their pictures, and one `index.html` that links them in order), and `defects.md`, the reviewer's list of every measured defect.
 * The manifest also lists the source runs and the build they captured, and every lesson capture carries its `module` (number and
 * title, from src/generated/lessonIndex.json) and `kind` (reading or exercise), which the lesson sheets show, in course order
 * (UXV-007). Every file of the folder stays under 8 MB, the merge fails otherwise: the `unchecked` list of each capture, most of the
 * bytes, is moved to `unchecked-<area>-NN.json` ({ capture name: list }), and the capture in manifest.json names that file in
 * `uncheckedIn`. Runs of two builds, or one capture name in two runs, are an error.
 * The output folder is inside a `.cache` folder and new or empty (sheets.ts assertFreshOut): a merge never empties a folder.
 * `merge:uxv` refuses runs that hold no frame of the 3D set (F-073): no capture:uxv-3d run, or one that drew nothing.
 */
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { buildSha, prepareOut, slug } from './capture';
import { defectSummary, manifestText, parseScreens, statesNotProduced, type CaptureRecord } from './manifest';
import { assertFilesUnder, assertFreshOut, MAX_SHEET_BYTES, writeIndex, writeSheets, type SheetItem, type WrittenSheet } from './sheets';

const REPOSITORY = resolve(import.meta.dir, '..', '..', '..', '..');
/** A side file is cut before this many bytes, leaving room under the 8 MB of a file for the indentation of its page. */
const SIDE_FILE_BUDGET = MAX_SHEET_BYTES * 0.9;
const LESSON_INDEX = join(import.meta.dir, '..', '..', 'src', 'generated', 'lessonIndex.json');

interface LessonIndex {
  lessons: Array<{ id: string; module: number; order: number }>;
  course: { modules: Array<{ id: number; title: { en: string } }> };
}

/** UXV-007: the module (number and title) and the kind of a lesson capture, `lesson.<id>.<kind>--<condition>`; others unchanged. */
export function withLesson(capture: CaptureRecord, index: LessonIndex): CaptureRecord {
  const match = /^lesson\.(.+)\.(reading|exercise)--/.exec(capture.name);
  const lesson = match && index.lessons.find((candidate) => candidate.id === match[1]);
  if (!match || !lesson) return capture;
  const title = index.course.modules.find((module) => module.id === lesson.module)?.title.en ?? '';
  return { ...capture, module: { number: lesson.module, title }, kind: match[2] as 'reading' | 'exercise' };
}
/** F-073: what a 3D frame of scripts/plant/uxvSet.ts is, from its condition `<w>x<h>-<mode>-<quality>[-reduced-motion]`. */
function frame3d(capture: CaptureRecord): string[] {
  const match = /^(\d+x\d+)-(light|dark|high-contrast)-(low|medium|high)(-reduced-motion)?$/.exec(capture.condition);
  if (!capture.surface.startsWith('plant3d.') || !match) return [];
  const [, shape, mode, quality, reduced] = match;
  const scene = capture.surface.slice('plant3d.'.length);
  return [`scene ${scene}; shape ${shape}; quality ${quality}; display mode ${mode}; reduced motion ${reduced ? 'yes' : 'no'}`];
}
const SCREENS = join(REPOSITORY, 'specs', '014-zplc-2-1-release-quality', 'screens.md');

interface RunManifest {
  captures: CaptureRecord[];
  unreached?: Array<{ surface: string; reason: string }>;
  notes?: string[];
  failedConditions?: Array<{ condition: string; error: string }>;
  build?: string;
}

const unique = <T>(items: T[]): T[] => [...new Map(items.map((item) => [JSON.stringify(item), item])).values()];
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** Every measured defect, one line each: what the reviewer goes through (UXV-004, UXV-005). */
export function defectList(captures: CaptureRecord[]): string {
  const rows = captures.flatMap((capture) =>
    capture.defects.map(
      (defect) =>
        `| ${cell(capture.surface)} | ${cell(capture.state)} | ${cell(capture.condition)} | ${defect.kind} | ` +
        `${cell(`${defect.where}: ${defect.detail}`)} |`,
    ),
  );
  const summary = defectSummary(captures);
  return (
    `# Measured defects\n\n${rows.length} measured defects on ${captures.length} captures; ${summary.defects} once per condition, ` +
    'selector and kind.\n\n| Surface | State | Condition | Kind | Selector: detail |\n| --- | --- | --- | --- | --- |\n' +
    `${rows.join('\n')}\n`
  );
}

export function mergeRuns(runs: string[], out: string): { captures: CaptureRecord[]; build: string } {
  assertFreshOut(out);
  const manifests = runs.map((run) => JSON.parse(readFileSync(join(run, 'manifest.json'), 'utf8')) as RunManifest);
  const from = new Map<string, string>();
  manifests.forEach((manifest, at) => {
    for (const capture of manifest.captures) {
      const other = from.get(capture.name);
      if (other !== undefined) throw new Error(`${capture.name} is in two runs: ${other} and ${runs[at]}`);
      from.set(capture.name, runs[at]!);
    }
  });
  const builds = [...new Set(manifests.flatMap((manifest) => (manifest.build ? [manifest.build] : [])))];
  if (builds.length > 1) throw new Error(`the runs are of two builds or more (${builds.join(', ')}): capture them again on one`);
  const notes = unique(manifests.flatMap((manifest) => manifest.notes ?? []));
  // runs that recorded no build: the checkout the merge runs in, said so in the notes
  const build = builds[0] ?? buildSha();
  if (builds.length === 0) notes.push('no run recorded its build: the build is the checkout the merge ran in');

  prepareOut(out);
  const index = JSON.parse(readFileSync(LESSON_INDEX, 'utf8')) as LessonIndex;
  const captures = manifests.flatMap((manifest) => manifest.captures).map((capture) => withLesson(capture, index));
  const lessonOrder = (capture: CaptureRecord) => {
    const lesson = index.lessons.find((candidate) => capture.name.startsWith(`lesson.${candidate.id}.`));
    return lesson ? lesson.module * 10000 + lesson.order : Number.MAX_SAFE_INTEGER;
  };
  captures.forEach((capture) => copyFileSync(join(from.get(capture.name)!, capture.file), join(out, capture.file)));
  const surfaces = parseScreens(readFileSync(SCREENS, 'utf8'));
  const sorted = [...captures].sort((a, b) => (a.name < b.name ? -1 : 1));
  // the areas in the order of screens.md, then the areas the runs name themselves; lessons on their own sheet as capture.ts does
  const areaOf = (capture: CaptureRecord) =>
    capture.surface.startsWith('lesson.')
      ? 'Lessons'
      : (capture.area ?? surfaces.find((surface) => surface.id === capture.surface)?.area ?? 'Other');
  const areas = [...new Set([...surfaces.map((surface) => surface.area), ...sorted.map(areaOf)])];
  const item = (capture: CaptureRecord): SheetItem => ({
    title: capture.name,
    lines: [
      ...(capture.module ? [`Module ${capture.module.number}: ${capture.module.title}`, capture.kind!] : []),
      ...frame3d(capture),
      ...capture.defects.map((defect) => `${defect.kind}: ${defect.where}: ${defect.detail}`),
    ],
    pictures: [{ src: capture.file, label: capture.condition }],
  });
  const sheets: WrittenSheet[] = [];
  for (const area of areas) {
    const shown = sorted.filter((capture) => areaOf(capture) === area);
    // the lessons in course order: module, then the order in the module, then the name
    if (area === 'Lessons') shown.sort((a, b) => lessonOrder(a) - lessonOrder(b) || (a.name < b.name ? -1 : 1));
    if (shown.length > 0) sheets.push(...writeSheets(out, `sheet-${slug(area)}`, area, shown.map(item)));
  }
  writeIndex(out, `The captures of ${build}`, sheets);
  writeFileSync(join(out, 'defects.md'), defectList(sorted));
  // the unchecked lists are most of the bytes: each area's in paged side files, and each capture points to its file
  const pointers = new Map<string, string>();
  for (const area of areas) {
    let page: Record<string, CaptureRecord['unchecked']> = {};
    let bytes = 0;
    let number = 0;
    const flush = () => {
      if (Object.keys(page).length === 0) return;
      const file = `unchecked-${slug(area)}-${String(++number).padStart(2, '0')}.json`;
      writeFileSync(join(out, file), `${JSON.stringify(page, null, 2)}\n`);
      for (const name of Object.keys(page)) pointers.set(name, file);
      page = {};
      bytes = 0;
    };
    for (const capture of sorted.filter((candidate) => areaOf(candidate) === area)) {
      const size = JSON.stringify({ [capture.name]: capture.unchecked ?? [] }, null, 4).length;
      if (bytes + size > SIDE_FILE_BUDGET) flush();
      page[capture.name] = capture.unchecked ?? [];
      bytes += size;
    }
    flush();
  }
  writeFileSync(
    join(out, 'manifest.json'),
    manifestText(
      captures.map((capture) => ({ ...capture, unchecked: undefined, uncheckedIn: pointers.get(capture.name) })),
      unique(manifests.flatMap((manifest) => manifest.unreached ?? [])),
      unique(manifests.flatMap((manifest) => manifest.failedConditions ?? [])),
      notes,
      statesNotProduced(surfaces, captures),
      { sources: runs, build },
    ),
  );
  assertFilesUnder(out);
  return { captures: sorted, build };
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({ args: Bun.argv.slice(2), options: { out: { type: 'string' } }, allowPositionals: true });
  if (!values.out || positionals.length === 0) throw new Error('usage: bun scripts/ux/merge.ts --out <folder> <run>...');
  const out = resolve(values.out);
  // F-073: a pass is the surfaces, the lessons and the 3D set; a run of capture:uxv-3d that drew nothing is no 3D set
  const frames3d = positionals
    .flatMap((run) => (JSON.parse(readFileSync(join(resolve(run), 'manifest.json'), 'utf8')) as RunManifest).captures)
    .filter((capture) => capture.surface.startsWith('plant3d.')).length;
  if (frames3d === 0) {
    console.error('merge:uxv: the runs hold no frame of the 3D set: run capture:uxv-3d and pass its folder; nothing was merged');
    process.exit(1);
  }
  const { captures, build } = mergeRuns(
    positionals.map((run) => resolve(run)),
    out,
  );
  const summary = defectSummary(captures);
  console.log(`merged ${positionals.length} runs of ${build}: ${captures.length} captures, ${summary.defects} defects; ${out}`);
}
