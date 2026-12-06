/**
 * Every step of the golden journeys 1, 3, 4 and 5 captured and measured (spec 014 UXV-004; owner L1366 item 2), in en and es, on
 * the development host and on the packaged app, and each step of one set against the same step of the other:
 *
 *   ZPLC_JOURNEY_CAPTURE=<run> [ZPLC_JOURNEY_LOCALE=es] [ZPLC_JOURNEY_EXECUTABLE=<exe>] bun run smoke:journeys
 *   bun run capture:journeys-report <folder>        (<folder> holds the runs dev-en, packaged-en, dev-es and packaged-es)
 *
 * A journey calls `await stepShot(app, <journey>, <step>, <label>)` at each step. With ZPLC_JOURNEY_CAPTURE unset that does nothing.
 * Set, it saves `j<journey>-s<NN>.png` in the run folder and adds one record to its `manifest.json`: the journey, the step, the
 * label, the locale, `dev` or `packaged`, the build commit, what the detectors of scripts/ux found (UXV-004) and which of the seven
 * surfaces the page shows (`surfacesIn`). The page scripts are the functions of scripts/ux injected as source: nothing is imported
 * from /src, so a step is captured on a packaged app as on the development host. A picture already in the folder is refused: every
 * run gets a new folder (owner rule L1254). The focus pass of capture:uxv is not run, because it would move the journey's focus.
 *
 * The report writes `<folder>/differences.md`: one row per step and locale, `same` or `differs` under the rule of compare.ts with
 * its measure, the detector records of each run and an explanation left as "to explain"; beside it the paged pair sheets of pair.ts
 * (`pairs-en/`, `pairs-es/`, at most 8 pictures a sheet) and the coverage of the seven surfaces over every manifest of the folder.
 * Live content (the 3D plant, a clock) may differ from run to run: a `dev-en-repeat` run of the same build is set against dev-en and
 * its differences are listed, never masked. A folder that already holds a report is refused.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { translate } from '../../src/i18n/translate';
import { journeyExecutable, type App } from '../journeyApp';
import { clippersOf, findTextOutOfBox } from '../textFit';
import { buildSha, STILL } from '../ux/capture';
import { detectDefects, type Defect } from '../ux/detectors';
import { collectMeasurement, type Measurement, type Rect } from '../ux/measurement';
import { decodePng, type Png } from '../ux/compare';
import { pairVerdicts, writePairSheets } from '../ux/pair';
import { assertFreshOut } from '../ux/sheets';
import { journeyLocale, type JourneyLocale } from './persona';

/** The seven surfaces the four journeys must show at least once between them (owner L1366 item 2). */
export const SURFACES = [
  'text-editor',
  'graphical-editor',
  'reading-figure',
  'guide-check',
  'plant-running',
  'preferences',
  'assistant',
] as const;
export type StepSurface = (typeof SURFACES)[number];

/** An element of the page by its name, and its box in picture pixels. */
export interface Box {
  name: string;
  rect: Rect;
}

export interface StepRecord {
  /** `j<journey>-s<NN>` (or `j<journey>-s<NN>-<what>` for an extra picture of a step), the name pair.ts pairs the runs by. */
  name: string;
  file: string;
  journey: number;
  step: number | string;
  label: string;
  locale: JourneyLocale;
  build: 'dev' | 'packaged';
  commit: string;
  surfaces: string[];
  defects: Defect[];
  /** The 3D canvases in the picture: the tolerance of compare.ts applies inside them. */
  canvases: Rect[];
  /** The elements that are live by nature (`pageBoxes`): a difference only inside them is live content. */
  live: Box[];
  /** Every measured element and landmark of the page: what a changed region is traced to. */
  boxes: Box[];
  /** What the journey saw at this step that a finding needs (a notice over a control, and so on). */
  evidence?: Record<string, unknown>;
}

/**
 * Runs in the page (injected as source): the elements that are live by nature, which change from run to run with no defect (the
 * time of an Output line, the measured latency of the connection test, the caret of an editor, the 3D canvas), and the landmarks a
 * changed region is traced to where the measurement skips (editors, diagrams, canvases) or groups (panels, regions).
 */
export function pageBoxes(): { live: Box[]; landmarks: Box[] } {
  const LIVE: Array<[string, string]> = [
    ['Output clock', '[data-output-level] > div > span:first-of-type:not([data-output-hidden])'],
    ['connection time', '[data-assistant-settings] p[role="status"]'],
    ['editor caret', '.monaco-editor .cursor'],
    ['3D canvas', '[data-plant-canvas]'],
  ];
  const LANDMARKS = [
    '.monaco-editor',
    '.react-flow',
    '[data-ld-rung-id]',
    '[data-plant-canvas]',
    '[data-notification]',
    '[data-external-notice]',
    '[role="tabpanel"]',
    '[role="region"]',
    '[role="toolbar"]',
    '[role="dialog"]',
    '[data-sidebar-kind]',
    '[data-editor-group]',
    '#editor-panel',
    '[data-status-line]',
  ];
  const boxesOf = (name: string, elements: Element[]): Box[] =>
    elements
      .map((element) => {
        const b = element.getBoundingClientRect();
        return { name, rect: { x: b.x, y: b.y, width: b.width, height: b.height } };
      })
      .filter((box) => box.rect.width > 0 && box.rect.height > 0);
  const all = (name: string, selector: string) => boxesOf(name, [...document.querySelectorAll(selector)]);
  // the scripted model of journey 4 listens on a free port of this computer, another one in each run (proven by dev-en-repeat)
  const endpoint = [...document.querySelectorAll<HTMLInputElement>('[data-assistant-settings] input')].filter((input) =>
    /^http:\/\/127\.0\.0\.1:\d+/.test(input.value),
  );
  return {
    live: [...LIVE.flatMap(([name, selector]) => all(name, selector)), ...boxesOf('endpoint of the scripted model', endpoint)],
    landmarks: LANDMARKS.flatMap((selector) => all(selector, selector)),
  };
}

export type DifferenceClass =
  | { kind: 'same' }
  | { kind: 'live'; elements: string[] }
  | { kind: 'to explain'; live: string[]; regions: Array<{ rect: Rect; under: string }> };

/** Pixels on a side of a cell of the grid changed pixels are grouped on; cells that touch make one region. */
const CELL = 8;
/** A live box takes one pixel more on each side: antialiased text bleeds over its box. */
const inside = (x: number, y: number, rect: Rect) =>
  x >= rect.x - 1 && x < rect.x + rect.width + 1 && y >= rect.y - 1 && y < rect.y + rect.height + 1;
const area = (rect: Rect) => rect.width * rect.height;
const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** The element a region is traced to: the smallest box that holds it, else the one that covers most of it. */
function under(region: Rect, boxes: Box[]): string {
  const holding = boxes.filter((box) => overlap(box.rect, region) === area(region));
  if (holding.length > 0) return holding.reduce((a, b) => (area(b.rect) < area(a.rect) ? b : a)).name;
  const most = boxes.reduce<Box | undefined>((a, b) => (overlap(b.rect, region) > (a ? overlap(a.rect, region) : 0) ? b : a), undefined);
  return most?.name ?? 'no measured element';
}

/**
 * The class of a difference between two pictures of a step: `live` when every changed pixel is inside an element live by nature
 * (named), else `to explain` with each region of changed pixels outside them (touching cells of 8 px make one region) and the
 * element under it. Nothing is masked: the pictures are read as they are.
 */
export function classifyDifference(a: Png, b: Png, live: Box[], boxes: Box[]): DifferenceClass {
  if (a.width !== b.width || a.height !== b.height)
    return {
      kind: 'to explain',
      live: [],
      regions: [{ rect: { x: 0, y: 0, width: a.width, height: a.height }, under: 'the pictures differ in size' }],
    };
  const liveHit = new Set<string>();
  const cells = new Map<number, { x0: number; y0: number; x1: number; y1: number }>();
  const columns = Math.ceil(a.width / CELL);
  let changed = false;
  for (let y = 0; y < a.height; y++)
    for (let x = 0; x < a.width; x++) {
      const at = (y * a.width + x) * 4;
      if (
        a.data[at] === b.data[at] &&
        a.data[at + 1] === b.data[at + 1] &&
        a.data[at + 2] === b.data[at + 2] &&
        a.data[at + 3] === b.data[at + 3]
      )
        continue;
      changed = true;
      const holder = live.find((box) => inside(x, y, box.rect));
      if (holder) {
        liveHit.add(holder.name);
        continue;
      }
      const key = Math.floor(y / CELL) * columns + Math.floor(x / CELL);
      const cell = cells.get(key);
      if (!cell) cells.set(key, { x0: x, y0: y, x1: x, y1: y });
      else Object.assign(cell, { x0: Math.min(cell.x0, x), y0: Math.min(cell.y0, y), x1: Math.max(cell.x1, x), y1: Math.max(cell.y1, y) });
    }
  if (!changed) return { kind: 'same' };
  const elements = [...liveHit].sort();
  if (cells.size === 0) return { kind: 'live', elements };
  const regions: Rect[] = [];
  const seen = new Set<number>();
  for (const start of cells.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const bounds = { ...cells.get(start)! };
    for (const queue = [start]; queue.length > 0;) {
      const key = queue.pop()!;
      const [row, column] = [Math.floor(key / columns), key % columns];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const next = (row + dy) * columns + column + dx;
          if (column + dx < 0 || column + dx >= columns || seen.has(next) || !cells.has(next)) continue;
          seen.add(next);
          queue.push(next);
          const cell = cells.get(next)!;
          Object.assign(bounds, {
            x0: Math.min(bounds.x0, cell.x0),
            y0: Math.min(bounds.y0, cell.y0),
            x1: Math.max(bounds.x1, cell.x1),
            y1: Math.max(bounds.y1, cell.y1),
          });
        }
    }
    regions.push({ x: bounds.x0, y: bounds.y0, width: bounds.x1 - bounds.x0 + 1, height: bounds.y1 - bounds.y0 + 1 });
  }
  regions.sort((p, q) => p.y - q.y || p.x - q.x);
  return { kind: 'to explain', live: elements, regions: regions.map((rect) => ({ rect, under: under(rect, boxes) })) };
}

/**
 * Runs in the page (injected as source, so it uses nothing but its argument): which of the seven surfaces the page shows, in their
 * order. The markers are the data attributes of the components (screens.md, ux/capture.ts markerOf), in neither language.
 * ponytail: presence in the DOM, not geometry; a surface mounted but scrolled away would count. Measure boxes if that happens.
 */
export function surfacesIn(root: Document): string[] {
  const has = (selector: string) => root.querySelector(selector) !== null;
  const tabs = [...root.querySelectorAll('[id^="editor-tab-"][aria-selected="true"]')].map((tab) => tab.id);
  const program = [...root.querySelectorAll('.monaco-editor .view-line')].some(
    (line) => !line.closest('.monaco-diff-editor') && (line.textContent ?? '').trim() !== '',
  );
  const seen: Array<[string, boolean]> = [
    ['text-editor', program && tabs.some((id) => /^editor-tab-file:.*\.(st|il)$/i.test(id))],
    [
      'graphical-editor',
      tabs.some((id) => /^editor-tab-file:.*\.(ld|fbd|sfc)\.json$/i.test(id)) && has('[data-ld-toolbox], [data-ld-rung-id], .react-flow'),
    ],
    ['reading-figure', has('[data-reading-page] figure')],
    ['guide-check', has('[data-sidebar-kind] [data-learn-grade="passed"], [data-sidebar-kind] [data-learn-grade="failed"]')],
    [
      'plant-running',
      has('[data-plant-document]:not([data-visible="false"]) [data-plant-canvas]') && !has('[data-plant-unbound], [data-plant-editor]'),
    ],
    ['preferences', tabs.includes('editor-tab-preferences') && has('[data-preferences-document]')],
    ['assistant', has('[data-sidebar-kind] #agent-mode-ask')],
  ];
  return seen.filter(([, shows]) => shows).map(([surface]) => surface);
}

/** The steps that show each surface (by name, once each), and the surfaces no step shows. */
export function coverage(records: Array<Pick<StepRecord, 'name' | 'surfaces'>>): {
  seen: Record<StepSurface, string[]>;
  missing: StepSurface[];
} {
  const seen = Object.fromEntries(
    SURFACES.map((surface) => [
      surface,
      [...new Set(records.filter((record) => record.surfaces.includes(surface)).map((record) => record.name))].sort(),
    ]),
  ) as Record<StepSurface, string[]>;
  return { seen, missing: SURFACES.filter((surface) => seen[surface].length === 0) };
}

const STILL_ID = 'jrn-step-still';
const still = (on: boolean) =>
  on
    ? `(() => { const s = document.createElement('style'); s.id = '${STILL_ID}'; s.textContent = ${JSON.stringify(STILL)}; ` +
      `document.head.append(s); return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))); })()`
    : `document.getElementById('${STILL_ID}')?.remove()`;
/** The strips that scroll sideways on purpose, as capture.ts names them: the editor tabs and a long rung. */
const strips = (locale: JourneyLocale) => [
  `[role="tablist"][aria-label=${JSON.stringify(translate(locale, 'workbench.editor.views'))}]`,
  '[data-ld-rung-id] .overflow-x-auto',
];

const manifestOf = (folder: string): { captures: StepRecord[] } =>
  existsSync(join(folder, 'manifest.json')) ? JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) : { captures: [] };

/** Captures and measures one step of a journey into ZPLC_JOURNEY_CAPTURE; nothing when it is unset. */
export async function stepShot(
  app: App,
  journey: number,
  step: number | string,
  label: string,
  env: Record<string, string | undefined> = process.env,
  evidence?: Record<string, unknown>,
): Promise<void> {
  const folder = env.ZPLC_JOURNEY_CAPTURE;
  if (!folder) return;
  const name = `j${journey}-s${typeof step === 'number' ? String(step).padStart(2, '0') : step}`;
  const file = `${name}.png`;
  if (existsSync(join(folder, file))) throw new Error(`${file} is already in ${folder}: every run gets a new folder (L1254)`);
  mkdirSync(folder, { recursive: true });
  const locale = journeyLocale(env);
  // motion and the caret stand still for the picture only (the rule of capture:uxv); the style is taken away right after
  await app.eval(still(true));
  let shot: { data: string };
  let page: Omit<Measurement, 'textOutOfBox'>;
  let textOutOfBox: string[];
  let surfaces: string[];
  let canvases: Rect[];
  let boxes: ReturnType<typeof pageBoxes>;
  try {
    shot = (await app.cdp.command('Page.captureScreenshot', { format: 'png' })) as { data: string };
    page = await app.eval(`(${collectMeasurement.toString()})(${JSON.stringify({ locale, focus: false })}, ${clippersOf.toString()})`);
    textOutOfBox = await app.eval<string[]>(`(${findTextOutOfBox.toString()})(${JSON.stringify(strips(locale))})`);
    surfaces = await app.eval<string[]>(`(${surfacesIn.toString()})(document)`);
    canvases = await app.eval<Rect[]>(
      `[...document.querySelectorAll('[data-plant-canvas]')].map((c) => { const b = c.getBoundingClientRect(); ` +
        `return { x: b.x, y: b.y, width: b.width, height: b.height }; })`,
    );
    boxes = await app.eval(`(${pageBoxes.toString()})()`);
  } finally {
    await app.eval(still(false));
  }
  writeFileSync(join(folder, file), Buffer.from(shot.data, 'base64'));
  const record: StepRecord = {
    name,
    file,
    journey,
    step,
    label,
    locale,
    build: journeyExecutable(env) ? 'packaged' : 'dev',
    commit: buildSha(),
    surfaces,
    // an app surface is judged by its window, as capture:uxv judges it
    defects: detectDefects({ ...page, textOutOfBox, page: undefined }),
    canvases,
    live: boxes.live,
    boxes: [...page.elements.map((element) => ({ name: element.name, rect: element.rect })), ...boxes.landmarks],
    ...(evidence ? { evidence } : {}),
  };
  const manifest = manifestOf(folder);
  manifest.captures.push(record);
  writeFileSync(join(folder, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

const RUNS = ['dev-en', 'packaged-en', 'dev-es', 'packaged-es'] as const;
const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const records = (defects: Defect[] | undefined) =>
  defects === undefined ? 'not captured' : defects.length === 0 ? 'none' : defects.map((d) => `${d.kind} ${d.where}`).join('; ');
const measure = (text: string) => (text.startsWith('changed: ') ? `differs: ${text.slice('changed: '.length)}` : 'same');
const SHOWN_REGIONS = 8;
/** The regions cell and the explanation cell of a pair that differs, from the pictures and the boxes of both records. */
function explain(
  runA: string,
  a: StepRecord,
  runB: string,
  b: StepRecord,
): { kind: 'live' | 'to explain'; regions: string; explanation: string } {
  const found = classifyDifference(
    decodePng(readFileSync(join(runA, a.file))),
    decodePng(readFileSync(join(runB, b.file))),
    [...(a.live ?? []), ...(b.live ?? [])],
    a.boxes ?? b.boxes ?? [],
  );
  if (found.kind === 'live') return { kind: 'live', regions: '', explanation: `live: ${found.elements.join(', ')}` };
  if (found.kind === 'same') return { kind: 'to explain', regions: 'no pixel differs', explanation: 'to explain' };
  const text = found.regions
    .slice(0, SHOWN_REGIONS)
    .map(({ rect, under }) => `(${rect.x},${rect.y} ${rect.width}x${rect.height}) under ${under}`);
  if (found.regions.length > SHOWN_REGIONS) text.push(`and ${found.regions.length - SHOWN_REGIONS} more regions`);
  if (found.live.length > 0) text.push(`also live: ${found.live.join(', ')}`);
  return { kind: 'to explain', regions: text.join('; '), explanation: 'to explain' };
}

/** Writes `<folder>/differences.md` and the pair sheets of each locale; returns the counts of the rows by kind. */
export function journeysReport(folder: string): { same: number; live: number; toExplain: number; onlyOne: number; notRun: string[] } {
  const report = join(folder, 'differences.md');
  if (existsSync(report)) throw new Error(`${folder} already holds a report (differences.md): every run gets a new folder (L1254)`);
  const present = (run: string) => existsSync(join(folder, run, 'manifest.json'));
  const notRun = RUNS.filter((run) => !present(run));
  const counts = { same: 0, live: 0, toExplain: 0, onlyOne: 0 };
  const lines = [
    '# Golden journeys: each step on the development host against the packaged app',
    '',
    `Folder: ${folder}. Rule: compare.ts (every pixel outside the 3D canvases equal; inside, at most 2 of 255 on 0.1 %).`,
    'A difference whose changed pixels are all inside elements live by nature is "live: <element>"; any other is "to explain",',
    'with each region of changed pixels outside them and the element under it. The pictures are not masked.',
    '',
  ];
  for (const locale of ['en', 'es'] as const) {
    const dev = join(folder, `dev-${locale}`);
    const packaged = join(folder, `packaged-${locale}`);
    lines.push(`## ${locale}`, '');
    if (!present(`dev-${locale}`) || !present(`packaged-${locale}`)) {
      lines.push(`dev-${locale} and packaged-${locale}: not captured (${notRun.join(', ')} missing)`, '');
      continue;
    }
    const { verdicts, changed, same, onlyBefore, onlyAfter } = pairVerdicts(dev, packaged);
    const out = join(folder, `pairs-${locale}`);
    assertFreshOut(out);
    writePairSheets(
      dev,
      packaged,
      out,
      [...changed, ...same],
      verdicts,
      `<p>dev-${locale} (before) against packaged-${locale} (after)</p>`,
    );
    const devSteps = new Map(manifestOf(dev).captures.map((c) => [c.name, c]));
    const packagedSteps = new Map(manifestOf(packaged).captures.map((c) => [c.name, c]));
    lines.push(
      `Pair sheets: pairs-${locale}/index.html`,
      '',
      '| Step | Label | Verdict | Detectors in dev | Detectors in packaged | Regions | Explanation |',
      '| ---- | ----- | ------- | ---------------- | --------------------- | ------- | ----------- |',
    );
    const names = [...new Set([...devSteps.keys(), ...packagedSteps.keys()])].sort();
    for (const name of names) {
      const a = devSteps.get(name);
      const b = packagedSteps.get(name);
      const verdict = verdicts.get(name);
      const text = verdict ? measure(verdict.text) : a ? 'only in dev' : 'only in packaged';
      let found = { regions: '', explanation: 'to explain' };
      if (!verdict) counts.onlyOne++;
      else if (verdict.same) {
        counts.same++;
        found = { regions: '', explanation: '' };
      } else {
        const classed = explain(dev, a!, packaged, b!);
        counts[classed.kind === 'live' ? 'live' : 'toExplain']++;
        found = classed;
      }
      lines.push(
        `| ${name} | ${cell((a ?? b)!.label)} | ${cell(text)} | ${cell(records(a?.defects))} | ${cell(records(b?.defects))} | ` +
          `${cell(found.regions)} | ${found.explanation} |`,
      );
    }
    lines.push(
      '',
      `${same.length} same, ${changed.length} differ, ${onlyBefore.length} only in dev, ${onlyAfter.length} only in packaged`,
      '',
    );
  }
  const repeat = join(folder, 'dev-en-repeat');
  if (present('dev-en') && existsSync(join(repeat, 'manifest.json'))) {
    const { verdicts, changed } = pairVerdicts(join(folder, 'dev-en'), repeat);
    const first = new Map(manifestOf(join(folder, 'dev-en')).captures.map((c) => [c.name, c]));
    const second = new Map(manifestOf(repeat).captures.map((c) => [c.name, c]));
    const row = (name: string) => {
      const { same, text } = verdicts.get(name)!;
      const found = same ? { regions: '', explanation: '' } : explain(join(folder, 'dev-en'), first.get(name)!, repeat, second.get(name)!);
      return `| ${name} | ${cell(measure(text))} | ${cell(found.regions)} | ${found.explanation} |`;
    };
    lines.push(
      '## Run to run: dev-en against dev-en-repeat',
      '',
      'The same build captured twice on the development host: what differs here is live content (the 3D plant, a clock), listed,',
      'not masked. A step that differs here can differ between dev and packaged for the same reason; it is still to explain.',
      '',
      '| Step | Verdict | Regions | Class |',
      '| ---- | ------- | ------- | ----- |',
      ...[...verdicts.keys()].sort().map(row),
      '',
      `${changed.length} of ${verdicts.size} steps differ between two development runs`,
      '',
    );
  }
  const all = readdirSync(folder)
    .filter((run) => existsSync(join(folder, run, 'manifest.json')))
    .flatMap((run) => manifestOf(join(folder, run)).captures);
  const { seen, missing } = coverage(all);
  const journeys = [...new Set(all.map((record) => record.journey))].sort();
  lines.push(
    '## Coverage of the seven surfaces',
    '',
    `Journeys captured: ${journeys.join(', ') || 'none'} (the four of the owner's rule are 1, 3, 4 and 5).`,
    '',
    '| Surface | Steps that show it |',
    '| ------- | ------------------ |',
    ...SURFACES.map((surface) => `| ${surface} | ${seen[surface].join(', ') || 'MISSING'} |`),
    '',
    missing.length === 0 ? 'Every surface is shown at least once.' : `Missing: ${missing.join(', ')}.`,
    '',
  );
  writeFileSync(report, lines.join('\n'));
  return { ...counts, notRun };
}

if (import.meta.main) {
  const folder = Bun.argv[2];
  if (!folder) throw new Error('usage: bun run capture:journeys-report <folder with dev-en, packaged-en, dev-es, packaged-es>');
  const result = journeysReport(resolve(folder));
  console.log(
    `${result.same} same, ${result.live} live, ${result.toExplain} to explain, ${result.onlyOne} in one run only` +
      `${result.notRun.length > 0 ? `; not captured: ${result.notRun.join(', ')}` : ''}; ${join(resolve(folder), 'differences.md')}`,
  );
}
