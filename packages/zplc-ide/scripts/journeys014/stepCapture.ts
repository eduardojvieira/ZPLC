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

export interface StepRecord {
  /** `j<journey>-s<NN>`, the name pair.ts pairs the runs by. */
  name: string;
  file: string;
  journey: number;
  step: number;
  label: string;
  locale: JourneyLocale;
  build: 'dev' | 'packaged';
  commit: string;
  surfaces: string[];
  defects: Defect[];
  /** The 3D canvases in the picture: the tolerance of compare.ts applies inside them. */
  canvases: Rect[];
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
  step: number,
  label: string,
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  const folder = env.ZPLC_JOURNEY_CAPTURE;
  if (!folder) return;
  const name = `j${journey}-s${String(step).padStart(2, '0')}`;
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
  try {
    shot = (await app.cdp.command('Page.captureScreenshot', { format: 'png' })) as { data: string };
    page = await app.eval(`(${collectMeasurement.toString()})(${JSON.stringify({ locale, focus: false })}, ${clippersOf.toString()})`);
    textOutOfBox = await app.eval<string[]>(`(${findTextOutOfBox.toString()})(${JSON.stringify(strips(locale))})`);
    surfaces = await app.eval<string[]>(`(${surfacesIn.toString()})(document)`);
    canvases = await app.eval<Rect[]>(
      `[...document.querySelectorAll('[data-plant-canvas]')].map((c) => { const b = c.getBoundingClientRect(); ` +
        `return { x: b.x, y: b.y, width: b.width, height: b.height }; })`,
    );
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

/** Writes `<folder>/differences.md` and the pair sheets of each locale; returns the counts of the rows by kind. */
export function journeysReport(folder: string): { same: number; differs: number; onlyOne: number; notRun: string[] } {
  const report = join(folder, 'differences.md');
  if (existsSync(report)) throw new Error(`${folder} already holds a report (differences.md): every run gets a new folder (L1254)`);
  const present = (run: string) => existsSync(join(folder, run, 'manifest.json'));
  const notRun = RUNS.filter((run) => !present(run));
  const counts = { same: 0, differs: 0, onlyOne: 0 };
  const lines = [
    '# Golden journeys: each step on the development host against the packaged app',
    '',
    `Folder: ${folder}. Rule: compare.ts (every pixel outside the 3D canvases equal; inside, at most 2 of 255 on 0.1 %).`,
    'Every difference is a finding to explain; the explanation column is written by a person.',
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
      '| Step | Label | Verdict | Detectors in dev | Detectors in packaged | Explanation |',
      '| ---- | ----- | ------- | ---------------- | --------------------- | ----------- |',
    );
    const names = [...new Set([...devSteps.keys(), ...packagedSteps.keys()])].sort();
    for (const name of names) {
      const a = devSteps.get(name);
      const b = packagedSteps.get(name);
      const verdict = verdicts.get(name);
      const text = verdict ? measure(verdict.text) : a ? 'only in dev' : 'only in packaged';
      if (!verdict) counts.onlyOne++;
      else if (verdict.same) counts.same++;
      else counts.differs++;
      lines.push(
        `| ${name} | ${cell((a ?? b)!.label)} | ${cell(text)} | ${cell(records(a?.defects))} | ${cell(records(b?.defects))} | ` +
          `${verdict?.same ? '' : 'to explain'} |`,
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
    lines.push(
      '## Run to run: dev-en against dev-en-repeat',
      '',
      'The same build captured twice on the development host: what differs here is live content (the 3D plant, a clock), listed,',
      'not masked. A step that differs here can differ between dev and packaged for the same reason; it is still to explain.',
      '',
      '| Step | Verdict |',
      '| ---- | ------- |',
      ...[...verdicts.keys()].sort().map((name) => `| ${name} | ${cell(measure(verdicts.get(name)!.text))} |`),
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
    `${result.same} same, ${result.differs} differ, ${result.onlyOne} in one run only` +
      `${result.notRun.length > 0 ? `; not captured: ${result.notRun.join(', ')}` : ''}; ${join(resolve(folder), 'differences.md')}`,
  );
}
