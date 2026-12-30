/**
 * The capture tool of spec 014 (UXV-003, UXV-004): every surface of screens.md that a command opens, in the covering set of
 * conditions of D-36, captured without a person and measured for the defects a machine can find.
 *
 *   bun scripts/ux/capture.ts [--out <folder>] [--surface <id>]... [--condition <name>]... [--lesson <id>]... [--no-lessons]
 *
 * The folder (default `<repository>/.cache/claude-ux-review/uxv`) gets `<surface>--<state>--<condition>.png` for each capture,
 * `manifest.json` (every capture with its measures and defects, and every surface the tool cannot reach yet, with why) and one
 * `sheet-<area>.html` per section of screens.md. It exits 0 when the run completed, defects or not; 1 when it failed (runExitCode).
 *
 * A pass runs as several runs, each in its own folder (a condition, the lessons, the 3D set of `bun run capture:uxv-3d`);
 * `bun run merge:uxv --out <folder> <run>...` joins them into one manifest, its sheets and `defects.md` (merge.ts), and
 * `bun run pair:uxv <before> <after> --out <folder>` sets the captures of two runs side by side for a correction (pair.ts).
 *
 * What is fixed so that two runs on one build give the same picture: the data (Blinky with one I/O point and the assembler
 * scene, at one path under the output folder), the window size and scale, the language, the theme and the density, set
 * through the stores before anything is shown; motion (reduced motion, no animation, no transition, no caret); and the plant
 * time, because nothing here runs the program or the plant: the virtual clock stays at zero.
 *
 * Two runs on one build are the same pictures under the rule of compare.ts (`bun run compare:uxv <run A> <run B>`): every pixel outside the
 * 3D canvases byte-equal, inside them at most 2 of 255 on at most 0.1 % of the canvas area. The folder must be inside a `.cache` folder
 * (real path), and an existing one needs the `.uxv-out` file a past run wrote.
 *
 * The same journey harness as run-journeys.ts and interfaceBudget.ts: a Vite dev server and a headless Electron development
 * host with the native POSIX runtime, one fresh profile per condition. Nothing here touches a board, deploys, forces or runs.
 *
 * With ZPLC_JOURNEY_EXECUTABLE=<the executable of an unpacked packaged app> (UXV-009) the same tool captures that app instead: the
 * condition is set through the stored preferences and the window loaded again, the fixture is opened from Recent projects, and a
 * route that needs the development server (a page script that imports /src) or a dev-only hook is listed as not reached with
 * "not runnable on a packaged app" and its reason.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

import { translate } from '../../src/i18n/translate';
import { clippersOf, findTextOutOfBox } from '../textFit';
import {
  captureName,
  captureRecord,
  defectSummary,
  conditionName,
  conditionsFor,
  lessonCaptureName,
  lessonConditions,
  lessonPlan,
  type LessonKind,
  manifestText,
  parseScreens,
  statesNotProduced,
  type CaptureRecord,
  type Condition,
  type Surface,
} from './manifest';
import { collectMeasurement, type Measurement, type Rect } from './measurement';
import { LESSON_SAMPLE } from './lessonSample';
import { SCENE_BOUNDS } from './sceneBounds';
import {
  COMMANDS,
  COVERED,
  PLANT_LESSON,
  SEQUENTIAL,
  STUB_RELEASE,
  page,
  reveal,
  shownAt,
  UNREACHED,
  simulatorCommand,
  type Launch,
  type Route,
} from './routes';
import { captureSite, serveSite, sitePlan } from './site';
import { EDITOR_ROUTES, statesProject, writeStatesFixture } from './statesEditor';
import { duplicatePictures, ROUTES as BASE_ROUTES, stateReason } from './statesLearnPlant';
import type { App, Harness } from '../journeyApp';

/** The routes of routes.ts and statesLearnPlant.ts, then those of statesEditor.ts (XR-02). */
const ROUTES = [...BASE_ROUTES, ...EDITOR_ROUTES];
const REPOSITORY = resolve(import.meta.dir, '..', '..', '..', '..');
const SCREENS = join(REPOSITORY, 'specs', '014-zplc-2-1-release-quality', 'screens.md');

/**
 * A command a default plan names runs only when it is a view command of the capture allow-list (`COMMANDS` in routes.ts). Every
 * command, a plan's or a route's, runs through the guard of that list: simulate-only commands only in the native simulation.
 */
export const isNever = (command: string): boolean => !new RegExp(COMMANDS.views).test(command);

/** The file the tool writes in a folder it made, so that a later run knows the folder is its own. */
export const OUT_MARKER = '.uxv-out';

/**
 * `--out` is emptied before a run. On its real path (symlinks followed, taken from the deepest folder that exists) it must be inside
 * a `.cache` folder, and an existing folder with files in it must carry the marker of a past run: shared folders are never emptied.
 */
export function assertSafeOut(out: string): void {
  const wanted = resolve(out);
  let probe = wanted;
  const rest: string[] = [];
  while (!existsSync(probe)) {
    rest.unshift(basename(probe));
    probe = dirname(probe);
  }
  const real = join(realpathSync(probe), ...rest);
  const parts = real.split(sep);
  const cache = parts.lastIndexOf('.cache');
  if (cache < 0 || cache >= parts.length - 1)
    throw new Error(`--out ${out} must be a folder inside a .cache folder (the run empties it); try ${join(REPOSITORY, '.cache', 'uxv')}`);
  if (existsSync(real) && readdirSync(real).length > 0 && !existsSync(join(real, OUT_MARKER)))
    throw new Error(`--out ${out} has files in it and was not made by this tool (no ${OUT_MARKER}); choose a new folder`);
}
/** Empties `--out` under the rule of assertSafeOut and marks it as a folder of the tool. */
export function prepareOut(out: string): void {
  assertSafeOut(out);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, OUT_MARKER), 'made by scripts/ux: a run may empty this folder\n');
}

/** The commit the pictures are of: the build the development host serves from this checkout. */
export const buildSha = (): string =>
  Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: REPOSITORY }).stdout.toString().trim() || 'unknown';

/** The surfaces the open workbench shows with no command, and the state they are in there. */
const ON_OPEN: Array<[string, string]> = [
  ['shell.commandBar', 'idle'],
  ['shell.activityRail', 'normal'],
  ['shell.status', 'idle'],
  ['activity.project', 'normal'],
];
/** The language editors, each opened on its file of the fixture project, and the name its tab shows. */
const EDITORS: Record<string, { file: string; tab: string; body: string }> = {
  'editor.ld': { file: 'src/main.ld.json', tab: 'main.ld', body: '[data-ld-rung-id]' },
  'editor.st': { file: 'src/main.st', tab: 'main.st', body: '.monaco-editor .view-lines' },
  'editor.il': { file: 'src/main.il', tab: 'main.il', body: '.monaco-editor .view-lines' },
  'editor.fbd': { file: 'src/main.fbd.json', tab: 'main.fbd', body: '.react-flow__node' },
  'editor.sfc': { file: 'src/main.sfc.json', tab: 'main.sfc', body: '.react-flow__node' },
};
/** Surfaces reached another way than their command of screens.md, or that cannot be reached yet, and why. */
const SPECIAL: Record<
  string,
  | { command: string; click?: string; state: string }
  | { lesson: { id: string; stage: LessonKind }; command?: string; state: string }
  | { script: string; state: string }
  | { unreached: string }
> = {
  // the plant document shows the operate panel beside the 3D view as soon as the fixture scene is open (no run, no board)
  'plant.operate': { command: 'view.plant', state: 'idle' },
  'plant.chooser': { command: 'view.plant', state: 'normal' },
  // the navigator hosts the dialog; where the primary sidebar is hidden (the compact shell) it is shown first, as a click on its rail would
  'dialog.explorer': {
    state: 'normal',
    script: page(
      `const { useShellLayout } = await import('/src/store/useShellLayout.ts'); ` +
        `useShellLayout.getState().showActivity('project'); useShellLayout.getState().setPrimaryVisible(true); ` +
        `return run('project.newProgram');`,
    ),
  },
  'activity.plant.group': { command: 'view.showProject', state: 'scenes' },
  // the Assistant exists only while a provider is configured: the store the view reads says one is (no request is made)
  'secondary.assistant': {
    state: 'normal',
    script:
      `(async () => { const { useSecondaryView, useAssistantProvider } = await import('/src/shell/useSelection.ts'); ` +
      `useAssistantProvider.setState({ available: true, refresh: async () => undefined }); ` +
      `const { useShellLayout } = await import('/src/store/useShellLayout.ts'); ` +
      `const { shellDensity } = await import('/src/shell/shellDensity.ts'); ` +
      `const compact = shellDensity(window.innerWidth) === 'compact'; useSecondaryView.getState().show('assistant'); ` +
      `useShellLayout.getState().setSecondaryInPrimary(compact); ` +
      `const layout = useShellLayout.getState(); if (compact) layout.setPrimaryVisible(true); else layout.setSecondaryVisible(true); ` +
      `return 'ran'; })()`,
  },

  // a lesson with a reading, opened as a person opens it from the Learn home: its reading, the try-it in it, then the exercise
  'learn.reading': { lesson: { id: LESSON_SAMPLE, stage: 'reading' }, state: 'normal' },
  'learn.readingFrame': { lesson: { id: LESSON_SAMPLE, stage: 'reading' }, state: 'normal' },
  'learn.tryIt': { lesson: { id: LESSON_SAMPLE, stage: 'reading' }, state: 'idle' },
  'secondary.guide': { lesson: { id: LESSON_SAMPLE, stage: 'exercise' }, state: 'a stage' },
  'learn.exercise': { lesson: { id: LESSON_SAMPLE, stage: 'exercise' }, state: 'a stage' },
};
/**
 * The state each surface really shows with the fixture (Blinky open, one output, the assembler scene, nothing run, a fresh profile),
 * where it is not the first state screens.md lists. A capture is named by the state on screen; the others are not produced.
 */
const SHOWN: Record<string, string> = {
  'activity.tests': 'normal',
  'editor.config.tasks': 'normal',
  'editor.config.io': 'normal',
  'editor.config.plantMap': 'normal',
  'secondary.inspector': 'no element',
  'results.watch': 'offline',
  'results.output': 'normal',
  'editor.plant': 'waiting for Run',
};
/**
 * The surfaces that are a page taller than the window, pictured in parts (takeParts), and the element inside their scroller. The try-it
 * is a block of the page of learn.reading: its own picture shows the block, and the parts of the page are the ones of the reading.
 */
const PAGE_OF: Record<string, string> = {
  'learn.reading': '[data-reading-page]',
  'learn.readingFrame': '[data-reading-page]',
};
/**
 * A route script, which can wait longer than the 30 s one CDP call allows (a build, a run, a session starting): started in the page,
 * then its answer read every `every` ms until it comes or `bound` ms have gone. It answers what the script answers.
 */
export async function runRoute(
  evaluate: (expression: string) => Promise<unknown>,
  script: string,
  { bound = 300_000, every = 500 } = {},
): Promise<string> {
  await evaluate(
    `(() => { const id = window.__uxvRouteId = (window.__uxvRouteId ?? 0) + 1; window.__uxvRoute = undefined; ` +
      `Promise.resolve(${script}).then((v) => { if (window.__uxvRouteId === id) window.__uxvRoute = String(v); }, ` +
      `(e) => { if (window.__uxvRouteId === id) window.__uxvRoute = 'threw ' + (e?.message ?? e); }); return true; })()`,
  );
  for (const end = Date.now() + bound; Date.now() < end; await Bun.sleep(every)) {
    const answer = await evaluate('window.__uxvRoute ?? null');
    if (typeof answer === 'string') return answer;
  }
  return `still running after ${bound / 1000} s`;
}

/**
 * A held state, a moment of the page: the script brings it on and can stop the page itself (a `debugger` statement), and `show`
 * takes it on the stopped page. It answers what the script answers; `show` runs only after 'ran'. The script is one evaluation,
 * not runRoute: a page it stops answers no question asked afterwards. Every way out lets the page run on.
 */
export async function holdRoute(
  app: Pick<App, 'eval'> & { cdp: Pick<App['cdp'], 'command'> },
  script: string,
  show: () => Promise<void>,
): Promise<string> {
  const evaluate = app.eval;
  await app.cdp.command('Debugger.enable');
  try {
    const done = await app.eval<string>(script);
    if (done !== 'ran') return done;
    // (a page its script already stopped stays stopped: the pause is for one that was not)
    await Bun.sleep(2000);
    await app.cdp.command('Debugger.pause');
    // on a page still running, the pause takes the next script that runs: give it one to stop in, not awaited (it answers on
    // resume), or it stops inside the first question of `show`, which then never answers
    void app.cdp.command('Runtime.evaluate', { expression: '0' }).catch(() => undefined);
    // the paused page still answers an evaluation, but never one that waits for its result (`awaitPromise`), so those are plain
    app.eval = async <T>(expression: string): Promise<T> => {
      const answer = (await app.cdp.command('Runtime.evaluate', { expression, returnByValue: true })) as {
        result?: { value?: T };
        exceptionDetails?: { text?: string };
      };
      if (answer.exceptionDetails) throw new Error(answer.exceptionDetails.text ?? 'Page evaluation failed');
      return answer.result?.value as T;
    };
    await show();
    return done;
  } finally {
    app.eval = evaluate;
    await app.cdp.command('Debugger.resume').catch(() => undefined);
    await app.cdp.command('Debugger.disable').catch(() => undefined);
  }
}

/** The most pictures of one page; a page that needs more is reported in the notes of the run. */
export const PART_CAP = 16;
/** How many pictures a page of this height takes in a window of that height (part 1 included), and how many it would need. */
export function partsOf(height: number, client: number): { count: number; needed: number } {
  const needed = Math.max(1, Math.ceil(height / client));
  return { count: Math.min(PART_CAP, needed), needed };
}
export const pagedSurfaces = (): string[] => Object.keys(PAGE_OF);
/** Surfaces whose element can lie below the fold of its panel: it is scrolled into view before the marker is read. */
const SCROLL_TO: Record<string, string> = {
  'activity.plant.group': '[data-navigator-group="plant"]',
  'plant.operate': '[data-plant-operate]',
  'learn.tryIt': '[data-reading-block="ld-try"]',
  'learn.exercise': '[data-guide-stage]',
  'learn.result': '[data-learn-grade]',
  'shell.boundaryBadge': '[data-boundary-badge]',
  'learn.lab': '[data-plant-replay]',
};
/** The surfaces with a 3D canvas: they are captured in a launch with software GL (WebGL 2 without a GPU), the others without it. */
const GL_SURFACES = new Set(['editor.plant', 'plant.operate', 'plant.chooser', 'plant.editor']);
/** The message of a failed capture when a 3D surface has no 3D view or shows an error; null when the view is there and no error shows. */
export function glFailure(
  surface: string,
  screen: { hasCanvas: boolean; alerts: string[]; text: string },
  /** True where the picture must show the 3D view: a GL surface, or a lesson page that shows the plant document. */
  expected = GL_SURFACES.has(surface),
): string | null {
  if (!expected) return null;
  const failed =
    screen.text.match(/.*(?:failed to fetch|failed to load|could not (?:start|load)).*/i)?.[0] ?? screen.alerts.filter(Boolean).join(' | ');
  if (screen.hasCanvas && !failed) return null;
  const says = failed || screen.text.replace(/\s+/g, ' ').trim().slice(0, 200) || 'nothing';
  return `the 3D canvas of ${surface} is ${screen.hasCanvas ? 'next to an error' : 'missing'}; the screen says: ${says.slice(0, 300)}`;
}
/** A lesson whose exercise opens the 3D view (it ships a scene): it is captured in the launch with software GL. */
export const lessonNeedsGl = (lesson: { scene?: unknown }): boolean => lesson.scene !== undefined && lesson.scene !== null;
/** The mouse event that leaves the pointer in an empty corner of the window. */
export const parkedPointer = (height: number) => ({ type: 'mouseMoved', x: 1, y: height - 1 });
/** Surfaces that are shown in a dialog of their own, so that a dialog on screen is expected. */
const IN_DIALOG = new Set(['shell.statusDetails', 'editor.fbInstance', 'shell.recovery']);
/** Why a surface has no way in yet; what a fixture cannot show without a real failure or a hook in the product code. */
const REASONS: Record<string, string> = {
  'shell.notifications': 'shown only after the app raises one; no command or fixture raises one without a real event (needs a test hook)',
  'shell.toast': 'shown only after an action reports; no safe command reports one and the surface has no marker the tool can wait for',
  'shell.regionError': 'an error boundary that shows only on a render failure; a capture must not cause one (needs a test hook)',
  'shell.updateNotice': 'shown only when the update service reports a newer release; offline captures never get one (needs a test hook)',
  'shell.recovery': 'offered only after a crash left modified files; the fixture profile is fresh (needs a test hook)',
  'shell.boundaryBadge': 'shown with a running hardware or replay session, which a capture must not start',
  'editor.fbInstance': 'no command opens it: it opens from a function block instance in a diagram, which the fixture project has none of',
  'editor.controller': 'no command opens it and the fixture project has no controller to open',
  'learn.lab': 'opens beside a lesson with a plant, which needs a plant lesson with a recorded replay; the panel has no marker to wait for',
  'learn.boardTrack': 'opens from the hardware track, which asks for a board; a capture touches no board',
  'plant.live':
    'the live plant shows when the lesson plant map binds to the compiled program (the I/O map of a debug map), which needs a build; ' +
    'a capture runs no build',
  'plant.faceplate': 'shown only while a program runs, which a capture never starts',
  'learn.result': 'shown only after learn.check grades a lesson, which runs the program',
  'dialog.modal': 'a generic modal with no command of its own: each dialog above is one of them',
};
/**
 * True when there is no 3D canvas, or when the last frame of each holds more than one colour. It reads the frame inside a frame
 * callback queued after the renderer's, because a WebGL canvas that keeps no buffer is blank outside one.
 */
export const DRAWN =
  `new Promise((resolve) => requestAnimationFrame(() => resolve([...document.querySelectorAll('[data-plant-canvas]')]` +
  `.every((canvas) => { ` +
  `const copy = document.createElement('canvas'); copy.width = 32; copy.height = 32; const context = copy.getContext('2d'); ` +
  `context.drawImage(canvas, 0, 0, 32, 32); const data = context.getImageData(0, 0, 32, 32).data; ` +
  `for (let i = 4; i < data.length; i += 4) if (data[i] !== data[0] || data[i + 1] !== data[1] || data[i + 2] !== data[2]) return true; ` +
  `return false; }))))`;
/** A page expression: true when each 3D canvas of the page shows more than a few colours in this picture (a PNG, base64). */
const canvasShows = (png: string): string =>
  `(async () => { const canvases = [...document.querySelectorAll('[data-plant-canvas]')]; if (canvases.length === 0) return true; ` +
  `const bytes = Uint8Array.from(atob('${png}'), (c) => c.charCodeAt(0)); ` +
  `const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' })); ` +
  `const copy = document.createElement('canvas'); copy.width = bitmap.width; copy.height = bitmap.height; ` +
  `const context = copy.getContext('2d'); context.drawImage(bitmap, 0, 0); const scale = bitmap.width / innerWidth; ` +
  `return canvases.every((canvas) => { const box = canvas.getBoundingClientRect(); ` +
  `const left = Math.max(0, box.left), top = Math.max(0, box.top); ` +
  `const right = Math.min(innerWidth, box.right), bottom = Math.min(innerHeight, box.bottom); ` +
  `if (right - left < 2 || bottom - top < 2) return true; ` +
  `const data = context.getImageData(Math.round(left * scale), Math.round(top * scale), ` +
  `Math.max(1, Math.round((right - left) * scale)), Math.max(1, Math.round((bottom - top) * scale))).data; const seen = new Set(); ` +
  `for (let i = 0; i < data.length; i += 16) seen.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]); return seen.size > 8; }); })()`;
/** Motion, the caret and the scrollbars of Monaco (its scrollbar and overview ruler fade on a timer) stand still. */
export const STILL =
  '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; } ' +
  '.monaco-scrollable-element > .scrollbar, .monaco-editor .decorationsOverviewRuler ' +
  '{ opacity: 0 !important; visibility: hidden !important; }';
/**
 * What moves with time while a program runs (UXV-003): the hidden-line count of Output, the scans of the plant, numeric live values
 * (a badge, or a port value of a function block).
 */
export const VOLATILE =
  ' [data-output-hidden], [data-plant-scans], [data-signal="value"] text, text[data-signal="value"] { visibility: hidden !important; }';
/** The simulation and lesson launches run a program, so their pictures hide what moves with time. */
export const volatileStyleFor = (kind: Launch): string => (kind === 'simulation' || kind === 'lesson' ? VOLATILE : '');
/** The clock of the page, fixed: the Output panel prints the time of each line, so two runs would differ by it (never product code). */
export const CLOCK =
  '(() => { const Real = Date; const T = Real.UTC(2026, 10, 28, 10, 0, 0); ' +
  'function Fixed(...args) { if (!new.target) return new Real(T).toString(); return args.length > 0 ? new Real(...args) : new Real(T); } ' +
  'Fixed.prototype = Real.prototype; Fixed.now = () => T; Fixed.UTC = Real.UTC; Fixed.parse = Real.parse; globalThis.Date = Fixed; })()';

/** The environment of a launch: the stubbed update feed is a dev-only hook, which only the development host reads. */
export const launchEnvironment = (feed: string, packaged: boolean): Record<string, string> =>
  packaged ? {} : { ZPLC_SMOKE_UPDATE_ANSWER_FILE: feed };

/**
 * The condition of a packaged app, set as a person's earlier choices leave it: the stored preferences and theme (utils/appSettings.ts,
 * store/useIDEStore.ts), read when the window loads again. No module of the development server.
 */
export const packagedSettings = (settings: Record<string, string>, theme: string): string =>
  `(() => { const stored = JSON.parse(localStorage.getItem('zplc-ide-settings') || '{}'); ` +
  `localStorage.setItem('zplc-ide-settings', JSON.stringify({ ...stored, ...${JSON.stringify(settings)} })); ` +
  `localStorage.setItem('zplc-ide-theme', ${JSON.stringify(theme)}); return true; })()`;

interface Plan {
  surface: Surface;
  state: string;
  command: string | null;
  /** A file of the fixture project to open instead of a command. */
  open?: string;
  /** A control to click once the command ran. */
  click?: string;
  /** A page expression that shows the surface where its command shows something else. */
  script?: string;
  /** A lesson to start, as the Learn home does, and the stage of it to show. */
  lesson?: { id: string; stage: LessonKind };
  /** The launch it is taken in (routes.ts); the shared workbench when absent. */
  launch?: Launch;
  beforeOpen?: boolean;
  answer?: Route['answer'];
  marker?: string;
  stateOf?: string;
  wait?: number;
  /** A GL surface taken in the launch without software GL (its view without WebGL 2, VIS-006). */
  noGl?: boolean;
  /** Another surface taken in the launch with software GL. */
  gl?: boolean;
  /** A state that lasts a moment only: once its script has brought it on, the page's scripts are paused for its picture. */
  hold?: boolean;
  after?: string;
}

/** The page expression that is true when the surface shows; null for a surface the tool has no marker for. */
export function markerOf(surface: string, locale: 'en' | 'es'): string | null {
  // the element is there, in the window and in every box that clips it: at least 40 px of each side (or all of a smaller side) shows
  const sel = (selector: string) => shownAt(`document.querySelector(${JSON.stringify(selector)})`, false);
  const tab = (view: string) => sel(`[id="editor-tab-${view}"][aria-selected="true"]`);
  const activity = (view: string) => sel(`[data-activity="${view}"][aria-current="true"]`);
  const secondary = (key: 'shell.secondary.inspector' | 'shell.secondary.assistant' | 'shell.secondary.lesson') =>
    `[...document.querySelectorAll('[data-sidebar-kind] h2')]` +
    `.some((heading) => heading.textContent.trim() === ${JSON.stringify(translate(locale, key))})`;
  const editor = EDITORS[surface];
  if (editor)
    return (
      `[...document.querySelectorAll('[id^="editor-tab-"][aria-selected="true"]')]` +
      `.some((tab) => tab.textContent.includes(${JSON.stringify(editor.tab)})) && ${sel(editor.body)}`
    );
  const [area, rest] = [surface.slice(0, surface.indexOf('.')), surface.slice(surface.indexOf('.') + 1)];
  if (area === 'results') return sel(`[role="tabpanel"][aria-labelledby="console-tab-${rest}"]`);
  if (surface.startsWith('editor.config.')) return tab(`config:${surface.slice('editor.config.'.length)}`);
  const markers: Record<string, string> = {
    'shell.welcome': sel('[data-welcome-preferences]'),
    'shell.commandBar': sel('[data-command-bar]'),
    'shell.activityRail': sel('[data-activity-rail]'),
    'shell.status': sel('[data-status-line]'),
    'shell.statusDetails': sel(
      '[data-command="view.statusDetails"][aria-expanded="true"], [data-command="view.statusDetails"][data-state="open"]',
    ),
    'activity.project': activity('project'),
    'activity.search': activity('search'),
    'activity.tests': activity('tests'),
    'activity.tests.interlocks': sel('[data-interlocks-view]'),
    'activity.plant': activity('plant'),
    'activity.learn': activity('learn'),
    'secondary.inspector': secondary('shell.secondary.inspector'),
    'secondary.assistant': secondary('shell.secondary.assistant'),
    'secondary.guide': secondary('shell.secondary.lesson'),
    'editor.settings': tab('settings'),
    'editor.preferences': `${tab('preferences')} && ${sel('[data-preferences-document]')}`,
    'editor.learn': sel('[data-learn-home]'),
    'learn.reading': sel('[data-reading-page]'),
    'learn.readingFrame': sel('[data-learn-reading]'),
    'learn.tryIt': sel('[data-reading-block="ld-try"]'),
    'learn.exercise': `${secondary('shell.secondary.lesson')} && ${sel('[data-guide-stage]')}`,
    'plant.operate': sel('[data-plant-operate]'),
    'plant.chooser':
      `[...document.querySelectorAll('[data-plant-document] label')].some((label) => ` +
      `label.textContent.trim() === ${JSON.stringify(translate(locale, 'plant.panel.scene'))})`,
    'plant.live': sel('[data-plant-panel]'),
    'activity.plant.group': sel('[data-navigator-group="plant"]'),
    'editor.changes': tab('review:changes'),
    'editor.plant': `${tab('plant')} && ${sel('[data-plant-document]')}`,
    'plant.editor': sel('[data-plant-editor]'),
    'dialog.palette': sel('[role="dialog"] [role="combobox"]'),
    'dialog.shortcuts': sel('[data-shortcut-group]'),
    'dialog.newProject': sel('[data-new-project]'),
    'dialog.explorer': sel('[data-entry-dialog], [data-new-object-dialog]'),
    'dialog.generatedCode': sel('[role="dialog"]'),
  };
  return markers[surface] ?? null;
}

/** How the shared workbench reaches a surface in its first state, or why it cannot. */
function defaultPlan(surface: Surface): Plan | { reason: string } {
  const special = SPECIAL[surface.id];
  if (special && 'unreached' in special) return { reason: special.unreached };
  if (special && 'script' in special) return { surface, state: special.state, command: null, script: special.script };
  if (special && 'lesson' in special) return { surface, state: special.state, command: special.command ?? null, lesson: special.lesson };
  if (special) return { surface, state: special.state, command: special.command, ...(special.click ? { click: special.click } : {}) };
  if (surface.id === 'shell.welcome') return { surface, state: 'normal', command: null };
  const open = ON_OPEN.find(([id]) => id === surface.id);
  if (open) return { surface, state: open[1], command: null };
  const editor = EDITORS[surface.id];
  if (editor) return { surface, state: 'normal', command: null, open: editor.file };
  if (surface.area === 'Outside Studio') return { reason: 'outside Studio: an installer window or the documentation site' };
  const commands = surface.reachedBy.filter((command) => !isNever(command));
  if (REASONS[surface.id] && commands.length === 0) return { reason: REASONS[surface.id]! };
  // a command that shows the surface over one that toggles it, which could hide it
  const command = commands.find((candidate) => !candidate.startsWith('view.toggle')) ?? commands[0];
  if (!command)
    return {
      reason:
        surface.reachedBy.length > 0 ? `only by commands a capture must not run: ${surface.reachedBy.join(', ')}` : 'no command opens it',
    };
  if (markerOf(surface.id, 'en') === null) return { reason: `${command} opens it, but the tool has no marker to tell that it shows` };
  return { surface, state: surface.states[0]!, command };
}

/**
 * Which surfaces this tool reaches, how, and in which state (one plan per state, routes.ts adds the states pass 1 did not produce);
 * the others with the reason; the ones shown by others (a note, not unreached). The documentation site is planned by site.ts.
 */
export function plan(surfaces: Surface[]): {
  reached: Plan[];
  unreached: Array<{ surface: string; reason: string }>;
  covered: Array<{ surface: string; note: string }>;
} {
  const reached: Plan[] = [];
  const unreached: Array<{ surface: string; reason: string }> = [];
  const covered: Array<{ surface: string; note: string }> = [];
  for (const surface of surfaces) {
    if (UNREACHED[surface.id]) {
      unreached.push({ surface: surface.id, reason: UNREACHED[surface.id]! });
      continue;
    }
    if (COVERED[surface.id]) {
      covered.push({ surface: surface.id, note: COVERED[surface.id]! });
      continue;
    }
    if (sitePlan([surface]).length > 0) continue;
    const routes = ROUTES.filter((route) => route.surface === surface.id);
    const first = defaultPlan(surface);
    if ('surface' in first) reached.push({ ...first, state: SHOWN[surface.id] ?? first.state });
    else if (routes.length === 0) unreached.push({ surface: surface.id, reason: first.reason });
    for (const route of routes) {
      // a state screens.md does not list yet cannot name a capture: noted, not taken
      if (!surface.states.includes(route.state)) {
        covered.push({ surface: surface.id, note: `${surface.id}: the route to "${route.state}" waits for that state in screens.md` });
        continue;
      }
      reached.push({ ...route, surface, command: route.command ?? null });
    }
  }
  return { reached, unreached, covered };
}

export const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export function sheet(area: string, captures: CaptureRecord[]): string {
  const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  const escape = (text: string) => text.replace(/[&<>"]/g, (character) => entities[character]!);
  const list = (capture: CaptureRecord) =>
    capture.defects.length === 0
      ? ''
      : `<ul>${capture.defects.map((defect) => `<li>${escape(`${defect.kind}: ${defect.where}: ${defect.detail}`)}</li>`).join('')}</ul>`;
  const figures = captures
    .map(
      (capture) =>
        `<figure><img src="${escape(capture.file)}" alt="${escape(capture.name)}" loading="lazy">` +
        `<figcaption><b>${escape(capture.name)}</b>${list(capture)}</figcaption></figure>`,
    )
    .join('\n');
  return (
    `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>UXV: ${escape(area)}</title><style>` +
    'body{font:14px system-ui;margin:24px;background:#f4f4f4}figure{display:inline-block;vertical-align:top;margin:0 16px 24px 0;' +
    'width:480px;background:#fff;padding:8px}img{width:100%;border:1px solid #ccc}li{color:#a00}</style></head><body>' +
    `<h1>${escape(area)}</h1>\n${figures}\n</body></html>\n`
  );
}

/**
 * The editor tabs, the layout, the results panel and the watch list of the open workbench, to go back to before each surface: a
 * picture must not depend on the routes before it (UXV-003; the Instance monitor of editor.fbInstance adds its ports to the watch).
 */
export const BASELINE = `(async () => {
  const { useShellLayout } = await import('/src/store/useShellLayout.ts');
  const { useIDEStore } = await import('/src/store/useIDEStore.ts');
  const plain = (state) => Object.fromEntries(Object.entries(state).filter(([, value]) => typeof value !== 'function'));
  const ide = useIDEStore.getState();
  return {
    tabs: [...document.querySelectorAll('[id^="editor-tab-"]')].map((tab) => tab.id),
    layout: JSON.parse(JSON.stringify(plain(useShellLayout.getState()))),
    console: { activeConsoleTab: ide.activeConsoleTab, isConsoleCollapsed: ide.isConsoleCollapsed },
    watch: [...ide.debug.watchVariables],
  };
})()`;
export const RESET = (baseline: unknown) => `(async (baseline) => {
  const { useShellLayout } = await import('/src/store/useShellLayout.ts');
  const { useIDEStore } = await import('/src/store/useIDEStore.ts');
  // close every editor tab the open workbench did not have, with the close button beside it
  for (let round = 0; round < 10; round++) {
    const extra = [...document.querySelectorAll('[id^="editor-tab-"]')].filter((tab) => !baseline.tabs.includes(tab.id));
    if (extra.length === 0) break;
    for (const tab of extra) tab.parentElement?.querySelector('button:not([role="tab"])')?.click();
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  document.getElementById(baseline.tabs[0] ?? '')?.click();
  const { useSecondaryView } = await import('/src/shell/useSelection.ts');
  useSecondaryView.setState({ choice: null });
  useShellLayout.setState(baseline.layout);
  useIDEStore.setState(baseline.console);
  useIDEStore.getState().clearWatchVariables();
  for (const path of baseline.watch) useIDEStore.getState().addWatchVariable(path);
  await new Promise((resolve) => requestAnimationFrame(() => resolve(true)));
  for (const element of document.querySelectorAll('*'))
    if (element.scrollTop !== 0 || element.scrollLeft !== 0) element.scrollTo(0, 0);
  return true;
})(${JSON.stringify(baseline)})`;

/** The data of a run, under the output folder: Blinky, a version 1 project, an archive of Blinky, a file that is no archive, a feed. */
export interface Fixtures {
  project: string;
  legacy: string;
  archive: string;
  notArchive: string;
  feed: string;
}

/** A profile as a crash leaves it: the fixture and a project that is gone among the recent ones, and a kept change of main.st. */
async function seedRecovery(profile: string, project: string): Promise<void> {
  const { createRecentProjects } = await import('../../electron/recentProjects');
  const { createRecoveryStore } = await import('../../electron/recoveryStore');
  const real = realpathSync(project);
  const recent = createRecentProjects(profile);
  await recent.record(real);
  const text = readFileSync(join(real, 'src', 'main.st'), 'utf8');
  await createRecoveryStore(profile).write(real, 'src/main.st', `${text}\n(* changed before the crash *)\n`);
}

async function captureCondition(
  condition: Condition,
  plans: Plan[],
  surfaces: Surface[],
  fixtures: Fixtures,
  out: string,
  shared: { harness: Harness; scratch: string },
  lessons: Array<{ id: string; kinds: LessonKind[] }> = [],
  launch: { kind: Launch; gl?: 'software' } = { kind: 'main' },
): Promise<ConditionRun> {
  const { launchApp, button, css } = await import('../journeyApp');
  const ui = (key: Parameters<typeof translate>[1]) => translate(condition.locale, key);
  const { harness, scratch } = shared;
  const { gl } = launch;
  const root = mkdtempSync(join(scratch, 'uxv-'));
  if (launch.kind === 'recovery') await seedRecovery(join(root, 'profile'), fixtures.project);
  const project =
    launch.kind === 'migration' ? fixtures.legacy : launch.kind === 'simulation' ? statesProject(fixtures.project) : fixtures.project;
  const packaged = harness.executable !== undefined;
  const launched = await launchApp(harness, root, launchEnvironment(fixtures.feed, packaged), { stable: true, ...(gl ? { gl } : {}) });
  const app = launched.app;
  const captures: CaptureRecord[] = [];
  const failed: Array<{ surface: string; reason: string }> = [];
  const notes: string[] = [];
  /** The pictures of each page taken in parts, by capture name. */
  const parts: Record<string, number> = {};
  const strips = [`[role="tablist"][aria-label=${JSON.stringify(ui('workbench.editor.views'))}]`, '[data-ld-rung-id] .overflow-x-auto'];
  const collect = (focus: boolean) =>
    app.eval<Omit<Measurement, 'textOutOfBox'>>(
      `(${collectMeasurement.toString()})(${JSON.stringify({ locale: condition.locale, focus })}, ${clippersOf.toString()})`,
    );

  const still = async () => {
    await app.eval(
      `(() => { let s = document.getElementById('uxv-still'); if (!s) { s = document.createElement('style'); s.id = 'uxv-still'; ` +
        `document.head.append(s); } s.textContent = ${JSON.stringify(STILL + volatileStyleFor(launch.kind))}; })()`,
    );
  };
  /**
   * The region-error screen, or the workbench's own failure screen, shown when a module request was dropped (Chromium's
   * net::ERR_NETWORK_CHANGED reaches localhost too): its Retry is clicked once. True when it clicked.
   */
  let retried = false;
  const recoverOnce = async (where: string): Promise<boolean> => {
    if (retried) return false;
    const clicked = await app.eval<boolean>(
      `(() => { const failure = document.querySelector('[data-region-error]') ?? ` +
        `(document.body.innerText.includes(${JSON.stringify(ui('app.workbenchFailedTitle'))}) ? document.body : null); ` +
        `if (!failure) return false; const retry = [...failure.querySelectorAll('button')]` +
        `.find((button) => button.textContent.trim() === ${JSON.stringify(ui('common.retry'))}); ` +
        `if (!retry) return false; retry.click(); return true; })()`,
    );
    if (clicked) {
      retried = true;
      const note = `${conditionName(condition)}: a failure screen showed at ${where}; Retry was clicked once`;
      notes.push(note);
      console.log(note);
    }
    return clicked;
  };
  /** Polls a page expression until it is true, clicking a failure screen's Retry once on the way; false when time runs out. */
  const showing = async (expression: string, where: string, timeoutMs = 30_000): Promise<boolean> => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await app.eval<boolean>(`(() => { try { return Boolean(${expression}); } catch { return false; } })()`)) return true;
      await recoverOnce(where);
      await Bun.sleep(200);
    }
    return false;
  };
  const take = async (plan: Plan) => {
    const state = plan.stateOf ? await app.eval<string>(plan.stateOf) : plan.state;
    const name = captureName(surfaces, plan.surface.id, state, condition);
    await takeAs(name, plan.surface.id, state, GL_SURFACES.has(plan.surface.id) && !plan.noGl, plan.noGl === true);
    // once per page: a quiz answered or a try-it running shows its own block, and the rest of the page is the one already pictured
    if (PAGE_OF[plan.surface.id] && state === 'normal') await takeParts(name, PAGE_OF[plan.surface.id]!);
  };
  /**
   * The rest of a page taller than the window: its scroller is moved one window at a time and each view is pictured as
   * `<name>--part-N` (part 1 is the capture itself, measured once for the whole page). Only the scroll position changes: no click,
   * no focus; it goes back to where it was.
   */
  const takeParts = async (name: string, selector: string): Promise<void> => {
    const scroller =
      `(() => { let e = document.querySelector(${JSON.stringify(selector)}); while (e && !(e.scrollHeight > e.clientHeight + 1 && ` +
      `/(auto|scroll)/.test(getComputedStyle(e).overflowY))) e = e.parentElement; return e; })()`;
    const size = await app.eval<{ height: number; client: number; top: number } | null>(
      `(() => { const s = ${scroller}; return s ? { height: s.scrollHeight, client: s.clientHeight, top: s.scrollTop } : null; })()`,
    );
    if (!size || size.client <= 0) return;
    const { count, needed } = partsOf(size.height, size.client);
    if (needed > PART_CAP) notes.push(`${name}: the page needs ${needed} pictures; only the first ${PART_CAP} are taken`);
    for (let part = 2; part <= count; part++) {
      await app.eval(`(() => { ${scroller}.scrollTo({ top: ${(part - 1) * size.client}, behavior: 'instant' }); return true; })()`);
      let previous = '';
      let data = '';
      for (let attempt = 0; attempt < 20; attempt++) {
        await Bun.sleep(attempt === 0 ? 300 : 250);
        data = ((await app.cdp.command('Page.captureScreenshot', { format: 'png' })) as { data: string }).data;
        if (data === previous) break;
        previous = data;
      }
      writeFileSync(join(out, `${name}--part-${part}.png`), Buffer.from(data, 'base64'));
    }
    await app.eval(`(() => { ${scroller}.scrollTo({ top: ${size.top}, behavior: 'instant' }); return true; })()`);
    if (count > 1) parts[name] = count;
  };
  /**
   * `gl`: the picture must show the 3D view; `withoutGl`: it shows the plant where WebGL 2 is missing (VIS-006), whose canvas never draws,
   * so the waits and the check for a drawn scene are skipped.
   */
  /** True while the page's scripts are paused for a held state: nothing that waits for a promise or a frame of the page can run. */
  let held = false;
  const takeAs = async (name: string, surface: string, state: string, gl = GL_SURFACES.has(surface), withoutGl = false) => {
    const canvas = withoutGl ? 'false' : `Boolean(document.querySelector('[data-plant-canvas]'))`;
    if (!held) await app.eval('document.fonts.ready.then(() => true)');
    // lazy chunks load on demand from the dev server: nothing is waiting for one when no loading text shows and no request is new
    const loadingTexts = (['workbench.editor.loading', 'app.workbenchLoading', 'explorer.loading', 'plant.panel.loading'] as const).map(ui);
    let quiet = 0;
    for (let attempt = 0; attempt < 75 && quiet < 3; attempt++) {
      const before = await app.eval<number>(`performance.getEntriesByType('resource').length`);
      await Bun.sleep(400);
      const busy = await app.eval<boolean>(
        `performance.getEntriesByType('resource').length !== ${before} || ` +
          `[...document.querySelectorAll('body *')].some((e) => e.children.length === 0 && ` +
          `${JSON.stringify(loadingTexts)}.includes(e.textContent.trim()))`,
      );
      quiet = busy ? 0 : quiet + 1;
    }
    // the scene's parts reach a new renderer with the first state the plant gives it: Reset plant, as a person would press it, gives
    // one at once (and puts nothing on a board); without it the first picture can be the empty floor
    await app.eval(
      `(() => { const reset = document.querySelector('[data-plant-reset]'); if (reset && !reset.disabled) reset.click(); return true; })()`,
    );
    // a 3D view is only the picture once its canvas has drawn something other than the background (it loads the scene after it shows)
    for (let attempt = 0; attempt < 40 && !withoutGl && !held && !(await app.eval<boolean>(DRAWN)); attempt++) await Bun.sleep(500);
    // a surface that must show the 3D view fails when it does not (an error page is not the picture of it)
    if (gl) {
      for (let attempt = 0; attempt < 20 && !(await app.eval<boolean>(`Boolean(document.querySelector('[data-plant-canvas]'))`)); attempt++)
        await Bun.sleep(500);
      const failure = glFailure(
        surface,
        {
          hasCanvas: await app.eval<boolean>(`Boolean(document.querySelector('[data-plant-canvas]'))`),
          alerts: await app.eval<string[]>(`[...document.querySelectorAll('[role="alert"]')].map((e) => e.textContent.trim())`),
          text: await app.eval<string>('document.body.innerText'),
        },
        true,
      );
      if (failure) throw new Error(failure);
    }
    // the camera's framing follows the load timing; the command that fits the scene (it only moves the camera) puts it in one place
    if (await app.eval<boolean>(canvas)) {
      await fit();
      await Bun.sleep(500);
    }
    await Bun.sleep(400);
    if (await app.eval<boolean>('document.activeElement instanceof HTMLElement')) await app.eval('document.activeElement.blur()');
    // a full repaint: where a region was painted over itself (after a hover, a value or a scroll), the antialiased corners of a control
    // are one level darker than where it was painted once, so two runs differ by repaint history unless every picture starts from one
    if (!held)
      await app.eval(
        `new Promise((resolve) => { document.documentElement.style.visibility = 'hidden'; void document.documentElement.offsetHeight; ` +
          `requestAnimationFrame(() => { document.documentElement.style.visibility = ''; ` +
          `requestAnimationFrame(() => resolve(true)); }); })`,
      );
    // the picture once two in a row are the same, and a 3D canvas in it shows the scene: a layout that follows a command can still
    // be settling, and a canvas can be blank in the picture after it has drawn
    // a 3D scene loads its textures and lights one after the other, so its picture has to hold still for longer
    const hasCanvas = await app.eval<boolean>(canvas);
    // the renderer can be made at the default 300 by 150 and never told the size of its box (a second picture of one build is then
    // a blurred one): the size is nudged until the drawing buffer has the size of the box
    if (hasCanvas) {
      const sized =
        `[...document.querySelectorAll('[data-plant-canvas]')].every((c) => ` +
        `Math.abs(c.width - Math.round(c.clientWidth * devicePixelRatio)) <= 1 && ` +
        `Math.abs(c.height - Math.round(c.clientHeight * devicePixelRatio)) <= 1)`;
      for (let attempt = 0; attempt < 20 && !(await app.eval<boolean>(sized)); attempt++) {
        await app.eval(`document.querySelectorAll('[data-plant-canvas]').forEach((c) => { c.style.width = 'calc(100% - 1px)'; })`);
        await Bun.sleep(300);
        await app.eval(`document.querySelectorAll('[data-plant-canvas]').forEach((c) => { c.style.width = ''; })`);
        await Bun.sleep(300);
      }
    }
    const holds = hasCanvas ? 4 : 1;
    let previous = '';
    let data = '';
    let same = 0;
    for (let attempt = 0; attempt < 60; attempt++) {
      // fitted again before each picture: a resize or a late load can have moved the camera after the first fit
      if (hasCanvas) await fit();
      data = ((await app.cdp.command('Page.captureScreenshot', { format: 'png' })) as { data: string }).data;
      same = data === previous ? same + 1 : 0;
      if (same >= holds && (withoutGl || held || (await app.eval<boolean>(canvasShows(data))))) break;
      previous = data;
      await Bun.sleep(hasCanvas ? 700 : attempt < 10 ? 250 : 500);
    }
    if (!withoutGl && !held && !(await app.eval<boolean>(canvasShows(data)))) {
      const facts = await app.eval<string>(
        `JSON.stringify([...document.querySelectorAll('[data-plant-canvas]')].map((c) => [c.tagName, c.width, c.height, ` +
          `JSON.stringify(c.getBoundingClientRect())]))`,
      );
      const logged = app.errors.slice(-3).join(' | ').slice(0, 600);
      throw new Error(`the 3D canvas never showed the scene in the picture of ${name}: ${facts} ${logged}`);
    }
    writeFileSync(join(out, `${name}.png`), Buffer.from(data, 'base64'));
    // where the camera of the picture draws the whole scene, for the framing detector (sceneBounds.ts)
    if (hasCanvas) for (const why of await app.eval<string[]>(SCENE_BOUNDS)) notes.push(`${name}: the 3D scene is not measured: ${why}`);
    const page = await collect(false);
    const textOutOfBox = await app.eval<string[]>(`(${findTextOutOfBox.toString()})(${JSON.stringify(strips)})`);
    // the focus pass last, after the picture: focusing can open a tooltip. A key first (Shift, which closes nothing), so that
    // programmatic focus counts as keyboard focus for :focus-visible.
    // (a paused page takes no key: its focus rings are measured without one)
    if (!held)
      for (const type of ['keyDown', 'keyUp'])
        await app.cdp.command('Input.dispatchKeyEvent', { type, key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
    const focused = await collect(true);
    const rings = new Map(focused.elements.map((element) => [`${element.name}@${element.rect.x},${element.rect.y}`, element.focusRing]));
    for (const element of page.elements) element.focusRing = rings.get(`${element.name}@${element.rect.x},${element.rect.y}`) ?? null;
    const scale = condition.scale ?? 1;
    const canvases = (
      await app.eval<Rect[]>(
        `[...document.querySelectorAll('[data-plant-canvas]')].map((c) => { const b = c.getBoundingClientRect(); ` +
          `return { x: b.x, y: b.y, width: b.width, height: b.height }; })`,
      )
    ).map((box) => ({ x: box.x * scale, y: box.y * scale, width: box.width * scale, height: box.height * scale }));
    captures.push(captureRecord(name, surface, state, condition, { ...page, textOutOfBox }, canvases));
  };
  /** Measures the surface only once its marker shows; otherwise records that the wrong surface was on screen. */
  const takeIfShowing = async (plan: Plan) => {
    const scroll = SCROLL_TO[plan.surface.id];
    if (scroll && (await showing(`document.querySelector(${JSON.stringify(scroll)})`, plan.surface.id)))
      await app.eval(page(reveal(`document.querySelector(${JSON.stringify(scroll)})`)));
    // a dialog left open over a surface is not that surface's picture; only the dialogs themselves are taken with one open (the
    // full-screen reading of a lesson is a modal region too, and it is the surface of learn.reading)
    if (
      plan.surface.area !== 'Dialogs' &&
      !IN_DIALOG.has(plan.surface.id) &&
      (await app.eval<boolean>(
        `Boolean(document.querySelector('[aria-modal="true"]:not([data-learn-reading]), ` +
          `[role="dialog"]:not([data-learn-reading]), [role="alertdialog"]'))`,
      ))
    ) {
      failed.push({ surface: plan.surface.id, reason: 'not reached: a dialog is open over it' });
      return;
    }
    if (await showing(plan.marker ?? markerOf(plan.surface.id, condition.locale)!, plan.surface.id, plan.wait)) await take(plan);
    else failed.push({ surface: plan.surface.id, reason: 'not reached: wrong surface (its marker never showed)' });
  };
  /** Starts a lesson with the function the Learn home's lesson button calls: its workspace opens, and its reading when it has one. */
  const startLesson = (id: string): Promise<boolean> =>
    app.eval<boolean>(`import('/src/learn/learnUi.ts').then(({ useLearnUi }) => useLearnUi.getState().startLesson(${JSON.stringify(id)}))`);
  /** From the reading to the exercise, with the control a person presses (Go to the practice), or by closing the reading. */
  const toExercise = () =>
    app.eval<boolean>(
      `(() => { const practice = document.querySelector('[data-learn-reading-practice]'); ` +
        `if (practice) { practice.click(); return true; } ` +
        `return import('/src/learn/learnUi.ts').then(({ useLearnUi }) => { useLearnUi.getState().closeReading(); return true; }); })()`,
    );
  /** Where the secondary sidebar has no room (the compact shell) the Guide takes the place of the primary sidebar, as the commands do. */
  const showGuide = () =>
    app.eval<boolean>(
      `(async () => { const { shellDensity } = await import('/src/shell/shellDensity.ts'); ` +
        `if (shellDensity(window.innerWidth) !== 'compact') return true; ` +
        `const { useSecondaryView } = await import('/src/shell/useSelection.ts'); ` +
        `const { useShellLayout } = await import('/src/store/useShellLayout.ts'); ` +
        `useSecondaryView.getState().show('lesson'); useShellLayout.getState().setSecondaryInPrimary(true); ` +
        `useShellLayout.getState().setPrimaryVisible(true); return true; })()`,
    );
  /** The Fit scene button of the plant view, pressed as a person does; the command is refused when the view does not hold focus. */
  const fit = () =>
    app.eval<boolean>(
      `(() => { const b = document.querySelector('[data-command="view.fitPlantScene"]'); ` +
        `if (b && !b.disabled) b.click(); return true; })()`,
    );
  const run = async (command: string): Promise<string> =>
    isNever(command) ? 'refused' : app.eval<string>(page(`return run(${JSON.stringify(command)});`));
  const openFile = async (path: string): Promise<string> =>
    app.eval<string>(
      `(async () => { const { useIDEStore } = await import('/src/store/useIDEStore.ts'); const state = useIDEStore.getState(); ` +
        `const find = (node) => node.path === ${JSON.stringify(path)} ? node : (node.children ?? []).map(find).find(Boolean); ` +
        `const node = state.fileTree && find(state.fileTree); if (!node) return 'missing'; ` +
        `await state.openFile(node.id); return 'ran'; })()`,
    );

  const settings = { language: condition.locale, density: condition.density, plantQuality: 'medium' };
  try {
    await app.cdp.command('Emulation.setDeviceMetricsOverride', {
      width: condition.width,
      height: condition.height,
      deviceScaleFactor: condition.scale ?? 1,
      mobile: false,
    });
    await app.cdp.command('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
    await app.cdp.command('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
    await app.eval(CLOCK);
    await app.cdp.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    if (packaged) {
      await app.eval(packagedSettings(settings, condition.theme));
      await app.reload();
    } else
      await app.eval(
        `(async () => { const { useAppSettings } = await import('/src/store/useAppSettings.ts'); ` +
          `const { useIDEStore } = await import('/src/store/useIDEStore.ts'); ` +
          // the plant quality is fixed: 'auto' lowers it when the frames are slow, which software rendering always is
          `useAppSettings.getState().update(${JSON.stringify(settings)}); ` +
          `useIDEStore.getState().setTheme(${JSON.stringify(condition.theme)}); return true; })()`,
      );
    await app.until(
      'the window and the language to apply',
      async () =>
        (await app.eval<boolean>(
          `window.innerWidth === ${condition.width} && document.documentElement.lang.startsWith(${JSON.stringify(condition.locale)})`,
        )) || undefined,
    );
    // A click leaves the pointer over whatever opens under it, and the X display starts with it over the Welcome screen; Chromium's hover
    // then changes a control between two runs: park it in an empty corner before the first picture and after every click.
    const parkPointer = () => app.cdp.command('Input.dispatchMouseEvent', parkedPointer(condition.height));
    await parkPointer();
    await still();
    await app.until('the Welcome screen', async () => (await app.visible(button(ui('welcome.open.title'), 'contains'))) || undefined);
    const inCondition = (plan: Plan) => conditionsFor(plan.surface).some((c) => conditionName(c) === conditionName(condition));
    const onWelcome = (plan: Plan) => plan.beforeOpen === true || (plan.surface.id === 'shell.welcome' && !plan.launch);
    for (const plan of plans.filter((candidate) => onWelcome(candidate) && inCondition(candidate))) {
      try {
        if (plan.answer) app.answer(plan.answer === 'archive' ? fixtures.archive : fixtures.notArchive);
        if (plan.click) {
          await app.click(css(plan.click), plan.click);
          await parkPointer();
        }
        await still();
        await takeIfShowing(plan);
      } catch (error) {
        failed.push({
          surface: plan.surface.id,
          reason: `on the Welcome screen: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
        });
      } finally {
        if (plan.after) await app.eval(plan.after).catch(() => undefined);
      }
    }

    app.answer(project);
    await app.click(button(ui('welcome.open.title'), 'contains'), 'the Open project button');
    await parkPointer();
    const opened = `document.querySelector('[role="toolbar"]') || document.querySelector('[data-migration-preview]')`;
    if (!(await showing(opened, 'the opening of the project', 60_000))) throw new Error('Timed out waiting for the project workbench');
    if (launch.kind === 'lesson') {
      if (!(await startLesson(PLANT_LESSON))) throw new Error(`lesson ${PLANT_LESSON} did not open`);
      await toExercise();
      await showGuide();
    }
    await still();
    // the baseline and its reset read the stores through the development server; a packaged app only gets the two Escapes
    const baseline = packaged ? undefined : await app.eval<unknown>(BASELINE);
    if (packaged)
      notes.push(`${conditionName(condition)}: on the packaged app the workbench is not set back to its baseline between surfaces`);
    const reset = async () => {
      for (let i = 0; i < 2; i++) await app.press('Escape');
      if (!packaged) await app.eval(RESET(baseline));
    };

    // the plans that start a lesson replace the project, so they come after every other surface
    const ordered = plans.filter((candidate) => !onWelcome(candidate));
    ordered.sort((a, b) => Number(Boolean(a.lesson)) - Number(Boolean(b.lesson)));
    // a launch of routes.ts builds each state on the one before: its routes run in the order routes.ts lists them
    const step = (entry: Plan) => ROUTES.findIndex((route) => route.surface === entry.surface.id && route.state === entry.state);
    if (SEQUENTIAL.has(launch.kind)) ordered.sort((a, b) => step(a) - step(b));
    const triedAgain = new Set<Plan>();
    let lessonOpened = false;
    for (let index = 0; index < ordered.length; index++) {
      const plan = ordered[index]!;
      if (!inCondition(plan)) continue;
      try {
        if (plan.lesson) {
          // nothing left open from the surface before it (a dialog, the layout); once a lesson is open the project is no longer the fixture
          if (lessonOpened) for (let i = 0; i < 2; i++) await app.press('Escape');
          else await reset();
          lessonOpened = true;
          if (!(await startLesson(plan.lesson.id))) {
            failed.push({ surface: plan.surface.id, reason: `lesson ${plan.lesson.id} did not open` });
            continue;
          }
          if (plan.lesson.stage === 'exercise') {
            await toExercise();
            await showGuide();
          }
          if (plan.command && (await run(plan.command)) !== 'ran') {
            failed.push({ surface: plan.surface.id, reason: `${plan.command} did not run after the lesson` });
            continue;
          }
          const show = async () => {
            await still();
            await takeIfShowing(plan);
          };
          let done = 'ran';
          if (plan.hold)
            done = await holdRoute(app, plan.script!, async () => {
              held = true;
              try {
                await show();
              } finally {
                held = false;
              }
            });
          else if (plan.script) done = await runRoute(app.eval, plan.script);
          if (done !== 'ran') failed.push({ surface: plan.surface.id, reason: `its script is ${done} after lesson ${plan.lesson.id}` });
          else if (!plan.hold) await show();
          continue;
        }
        // the launches of routes.ts build one state on the one before; the shared workbench goes back to how it opened
        if (!SEQUENTIAL.has(launch.kind)) await reset();
        const how = plan.command ?? (plan.open ? `open ${plan.open}` : plan.script ? 'its script' : null);
        // a route opens its file, runs its command, then its script; the plans of the shared workbench do one of them
        let outcome = 'ran';
        if (plan.open) outcome = await openFile(plan.open);
        if (outcome === 'ran' && plan.command) outcome = await run(plan.command);
        if (outcome === 'ran' && plan.script) outcome = await runRoute(app.eval, plan.script);
        if (outcome !== 'ran') {
          failed.push({ surface: plan.surface.id, reason: `${how} is ${outcome} with the fixture project open` });
          continue;
        }
        if (plan.click) {
          const ready = await showing(
            `(() => { const b = document.querySelector(${JSON.stringify(plan.click)}); return b && !b.disabled; })()`,
            plan.click,
          );
          if (!ready) {
            failed.push({ surface: plan.surface.id, reason: `${plan.click} is not there or not enabled after ${how}` });
            continue;
          }
          await app.click(css(plan.click), plan.click);
          await parkPointer();
        }
        await still();
        await takeIfShowing(plan);
      } catch (error) {
        const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
        // the 3D renderer sometimes never starts on the first mount; a person would reopen the view, so the surface is tried once more
        if (message.startsWith('the 3D canvas') && !triedAgain.has(plan)) {
          triedAgain.add(plan);
          const note = `${conditionName(condition)}: the 3D view of ${plan.surface.id} did not start; it was opened again once`;
          notes.push(note);
          console.log(note);
          index--;
          continue;
        }
        failed.push({ surface: plan.surface.id, reason: `${plan.command ?? plan.open ?? 'the open workbench'}: ${message}` });
      } finally {
        if (plan.after) await app.eval(plan.after).catch(() => undefined);
      }
    }
    // the simulator is stopped before the window closes
    if (launch.kind === 'simulation' || launch.kind === 'lesson') await app.eval(simulatorCommand('debug.stop')).catch(() => undefined);
    for (const lesson of lessons) {
      const kinds = lesson.kinds.filter((kind) => lessonConditions(kind).some((c) => conditionName(c) === conditionName(condition)));
      if (kinds.length === 0) continue;
      try {
        for (let i = 0; i < 2; i++) await app.press('Escape');
        if (!(await startLesson(lesson.id))) {
          failed.push({ surface: `lesson.${lesson.id}`, reason: 'the lesson did not open' });
          continue;
        }
        await still();
        if (lesson.kinds.includes('reading')) {
          if (kinds.includes('reading')) {
            if (await showing(`document.querySelector('[data-reading-page=${JSON.stringify(lesson.id)}]')`, `reading of ${lesson.id}`)) {
              await takeAs(lessonCaptureName(lesson.id, 'reading', condition), `lesson.${lesson.id}`, 'reading');
              await takeParts(lessonCaptureName(lesson.id, 'reading', condition), '[data-reading-page]');
            } else failed.push({ surface: `lesson.${lesson.id}.reading`, reason: 'its reading never showed' });
          }
          if (kinds.includes('exercise')) await toExercise();
        }
        if (kinds.includes('exercise')) {
          await showGuide();
          if (
            await showing(
              `${markerOf('secondary.guide', condition.locale)!} && !document.querySelector('[data-reading-page]')`,
              `exercise of ${lesson.id}`,
            )
          ) {
            // in the launch with software GL a lesson page that shows the plant document must show its 3D view drawn
            const plant = gl === 'software' && (await app.eval<boolean>(`Boolean(document.querySelector('[data-plant-document]'))`));
            await takeAs(lessonCaptureName(lesson.id, 'exercise', condition), `lesson.${lesson.id}`, 'exercise', plant);
            await takeParts(lessonCaptureName(lesson.id, 'exercise', condition), '[data-guide-stage]');
          } else failed.push({ surface: `lesson.${lesson.id}.exercise`, reason: 'its Guide never showed' });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
        failed.push({ surface: `lesson.${lesson.id}`, reason: message });
      }
    }
  } catch (error) {
    // what the window showed and what the app logged when the condition stopped, so the failure can be read afterwards
    const shot = `${conditionName(condition)}--failure.png`;
    try {
      // a hung renderer never answers: five seconds, then the log alone
      const picture = (await Promise.race([
        app.cdp.command('Page.captureScreenshot', { format: 'png' }),
        Bun.sleep(5_000).then(() => null),
      ])) as { data: string } | null;
      if (picture) writeFileSync(join(out, shot), Buffer.from(picture.data, 'base64'));
    } catch {
      /* the window is gone: the log has to say it */
    }
    const message = error instanceof Error ? error.message : String(error);
    const errors = app.errors.length > 0 ? `\nrenderer errors:\n${app.errors.slice(-10).join('\n')}` : '';
    throw new Error(`${message}\npicture: ${shot}${errors}\napplication log (last 4000 characters):\n${app.log().slice(-4_000)}`);
  } finally {
    await launched.stop();
  }
  return { captures, failed, notes, parts };
}

export interface ConditionRun {
  captures: CaptureRecord[];
  failed: Array<{ surface: string; reason: string }>;
  /** What the run had to do that a person would not, such as clicking Retry on a failure screen. */
  notes?: string[];
  /** The pages pictured in parts: capture name and number of pictures (part 1 included). */
  parts?: Record<string, number>;
}

const firstLine = (error: unknown) => (error instanceof Error ? error.message : String(error)).split('\n')[0];

/**
 * One launch group other than the shared workbench (F-063): a launch that fails is started once more, on a fresh profile (each
 * captureCondition makes its own), before its surfaces and lessons are marked failed; the notes say it was relaunched and why.
 */
export async function captureGroup(what: string, planned: string[], launch: () => Promise<ConditionRun>): Promise<ConditionRun> {
  let note: string;
  try {
    return await launch();
  } catch (error) {
    note = `${what} was relaunched once with a fresh profile: ${firstLine(error)}`;
  }
  try {
    const run = await launch();
    return { ...run, notes: [note, ...(run.notes ?? [])] };
  } catch (error) {
    const reason = `${what} failed: ${firstLine(error)}`;
    return { captures: [], failed: planned.map((surface) => ({ surface, reason })), notes: [note], parts: {} };
  }
}

export interface RunResult {
  captures: CaptureRecord[];
  /** The pages pictured in parts, by capture name. */
  parts: Record<string, number>;
  /** Surfaces a command did not open, each with the condition it failed in. */
  failed: Array<{ surface: string; reason: string }>;
  /** Conditions that stopped before their last capture, with the error. */
  failedConditions: Array<{ condition: string; error: string }>;
  notes: string[];
}

/** Every condition in turn; one that throws is recorded with its error and the run goes on to the next. */
export async function runConditions(
  conditions: Condition[],
  captureOne: (condition: Condition) => Promise<ConditionRun>,
  log: (line: string) => void = console.log,
): Promise<RunResult> {
  const result: RunResult = { captures: [], failed: [], failedConditions: [], notes: [], parts: {} };
  for (const condition of conditions) {
    const started = Date.now();
    let run: ConditionRun;
    try {
      run = await captureOne(condition);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result.failedConditions.push({ condition: conditionName(condition), error: message });
      log(`${conditionName(condition)}: failed: ${message.split('\n')[0]}`);
      continue;
    }
    result.captures.push(...run.captures);
    result.notes.push(...(run.notes ?? []));
    Object.assign(result.parts, run.parts ?? {});
    for (const { surface, reason } of run.failed) result.failed.push({ surface, reason: `${conditionName(condition)}: ${reason}` });
    log(`${conditionName(condition)}: ${run.captures.length} captures in ${Math.round((Date.now() - started) / 1000)} s`);
  }
  return result;
}

/**
 * The conditions of a run: every Studio surface has the same covering set, and one launch per condition holds every surface in it.
 * Without a Studio surface (`studio` false), the conditions a lesson is captured in, and those of the documentation site's pages
 * chosen, so that a run of the site alone still takes its dark and high-contrast conditions.
 */
export function runConditionsOf(chosen: Surface[], studio: boolean): Condition[] {
  const wanted = new Map<string, Condition>();
  const surfaces = studio ? chosen : chosen.filter((surface) => sitePlan([surface]).length > 0);
  const lessons = studio ? [] : [...lessonConditions('reading'), ...lessonConditions('exercise')];
  for (const condition of [...lessons, ...surfaces.flatMap((surface) => conditionsFor(surface))])
    if (!wanted.has(conditionName(condition))) wanted.set(conditionName(condition), condition);
  return [...wanted.values()];
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      out: { type: 'string' },
      surface: { type: 'string', multiple: true },
      condition: { type: 'string', multiple: true },
      lesson: { type: 'string', multiple: true },
      'no-lessons': { type: 'boolean' },
      // the documentation site: its build (bun run docs:build) and the port of the static server on 127.0.0.1 (0: any free one)
      'site-build': { type: 'string' },
      'site-port': { type: 'string' },
    },
  });
  const out = resolve(values.out ?? join(REPOSITORY, '.cache', 'claude-ux-review', 'uxv'));
  assertSafeOut(out);
  const surfaces = parseScreens(readFileSync(SCREENS, 'utf8'));
  for (const id of values.surface ?? [])
    if (!surfaces.some((surface) => surface.id === id)) throw new Error(`${id} is not a surface of screens.md`);
  // no filter: every surface and every lesson; only --surface: no lesson; only --lesson: those lessons and no surface
  const index = JSON.parse(readFileSync(join(import.meta.dir, '..', '..', 'src', 'generated', 'lessonIndex.json'), 'utf8')) as {
    lessons: Array<{ id: string; module: number; order: number; reading?: unknown; scene?: unknown }>;
  };
  for (const id of values.lesson ?? []) if (!index.lessons.some((lesson) => lesson.id === id)) throw new Error(`${id} is not a lesson`);
  const allLessons = lessonPlan(index.lessons.map((lesson) => ({ ...lesson, reading: Boolean(lesson.reading) })));
  const lessons = values.lesson
    ? allLessons.filter((lesson) => values.lesson!.includes(lesson.id))
    : values.surface || values['no-lessons']
      ? []
      : allLessons;
  const chosen = values.surface ? surfaces.filter((surface) => values.surface!.includes(surface.id)) : values.lesson ? [] : surfaces;
  const { reached, unreached, covered } = plan(chosen);
  const sites = sitePlan(chosen);

  // the data: one fixed copy of Blinky at one path, with the I/O point and the scene interfaceBudget.ts gives it
  const { packageRoot } = await import('../run-desktop-smoke');
  prepareOut(out);
  const project = join(out, 'fixture', 'blinky');
  cpSync(join(packageRoot, 'projects', 'blinky'), project, { recursive: true });
  const config = JSON.parse(readFileSync(join(project, 'zplc.json'), 'utf8')) as Record<string, unknown>;
  config.io = { inputs: [], outputs: [{ name: 'LED_Output', address: '%Q0.0', type: 'BOOL' }] };
  writeFileSync(join(project, 'zplc.json'), `${JSON.stringify(config, null, 2)}\n`);
  mkdirSync(join(project, 'scenes'));
  cpSync(join(packageRoot, 'projects', 'plant_assembler', 'scene.json'), join(project, 'scenes', 'station.scene.json'));
  // a file of each other language, so that every language editor opens on the same program Blinky shows in Ladder
  for (const [example, file] of [
    ['blinky_st', 'main.st'],
    ['blinky_il', 'main.il'],
    ['blinky_fbd', 'main.fbd.json'],
    ['blinky_sfc', 'main.sfc.json'],
  ])
    cpSync(join(packageRoot, 'projects', example, 'src', file), join(project, 'src', file));
  writeStatesFixture(project);

  // a version 1 project (journey 31), an archive of Blinky (journey 30), a file that is no archive, and the answer of a stubbed feed
  const legacy = join(out, 'fixture', 'legacy');
  mkdirSync(join(legacy, 'src'), { recursive: true });
  writeFileSync(
    join(legacy, 'zplc.json'),
    `${JSON.stringify(
      { name: 'Legacy', version: '1.0.0', tasks: [{ name: 'Main', type: 'CYCLIC', interval: 20, priority: 2, file: 'main.st' }] },
      null,
      2,
    )}\n`,
  );
  writeFileSync(join(legacy, 'src', 'main.st'), 'PROGRAM Main\nEND_PROGRAM\n');
  const { writeZip } = await import('../../electron/projectArchiveZip');
  const entries = readdirSync(project, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort()
    .map((file) => ({
      path: relative(project, file).split(sep).join('/'),
      kind: 'file' as const,
      bytes: new Uint8Array(readFileSync(file)),
    }));
  const fixtures: Fixtures = {
    project,
    legacy,
    archive: join(out, 'fixture', 'blinky.zplc.zip'),
    notArchive: join(out, 'fixture', 'notes.zplc.zip'),
    feed: join(out, 'fixture', 'update-feed.json'),
  };
  writeFileSync(fixtures.archive, writeZip(entries));
  writeFileSync(fixtures.notArchive, 'this file is not a project archive\n');
  writeFileSync(fixtures.feed, JSON.stringify(STUB_RELEASE));

  let conditions = runConditionsOf(chosen, reached.length > 0);
  if (values.condition) conditions = conditions.filter((condition) => values.condition!.includes(conditionName(condition)));
  // one Vite server for the whole run, as run-journeys.ts has; every condition launches its own Electron against it
  const { startHarness } = await import('../journeyApp');
  const { harness, scratch, stop } = await startHarness();
  let run: RunResult;
  try {
    // the 3D view needs software GL, which also moves a pixel here and there elsewhere: it has a launch of its own; so does each
    // launch of routes.ts (a seeded profile, another project, the simulator), and the documentation site has a browser of its own
    const groups: Array<{ kind: Launch; gl?: 'software' }> = [
      { kind: 'main' },
      { kind: 'main', gl: 'software' },
      ...(['recovery', 'migration', 'unsaved', 'simulation', 'lesson'] as const).map((kind) => ({ kind })),
    ];
    const ofGroup = (group: { kind: Launch; gl?: 'software' }) =>
      reached.filter(
        (entry) =>
          (entry.launch ?? 'main') === group.kind &&
          ((GL_SURFACES.has(entry.surface.id) && !entry.noGl) || entry.gl === true) === (group.gl === 'software'),
      );
    // the lessons whose exercise opens the 3D view go to the launch with software GL, the others to the shared workbench
    const withScene = new Set(index.lessons.filter(lessonNeedsGl).map((lesson) => lesson.id));
    const lessonsOf = (group: { kind: Launch; gl?: 'software' }) =>
      group.kind !== 'main' ? [] : lessons.filter((lesson) => withScene.has(lesson.id) === (group.gl === 'software'));
    const site =
      sites.length > 0 ? serveSite(values['site-build'] ?? join(REPOSITORY, 'docs', 'build'), Number(values['site-port'] ?? 0)) : null;
    try {
      run = await runConditions(conditions, async (condition) => {
        const inCondition = (entry: Plan) => conditionsFor(entry.surface).some((c) => conditionName(c) === conditionName(condition));
        const all: ConditionRun = { captures: [], failed: [], notes: [], parts: {} };
        for (const group of groups) {
          const mine = ofGroup(group).filter(inCondition);
          const first = group.kind === 'main' && !group.gl;
          if (mine.length === 0 && lessonsOf(group).length === 0) continue;
          const launch = () => captureCondition(condition, mine, surfaces, fixtures, out, { harness, scratch }, lessonsOf(group), group);
          // the shared workbench failing is the condition failing; another launch failing fails only its own surfaces
          const what = group.gl ? 'the launch with software GL' : `the ${group.kind} launch`;
          const planned = [...mine.map((entry) => entry.surface.id), ...lessonsOf(group).map((lesson) => `lesson.${lesson.id}`)];
          const one = first ? await launch() : await captureGroup(what, planned, launch);
          all.captures.push(...one.captures);
          all.failed.push(...one.failed);
          all.notes!.push(...(one.notes ?? []));
          Object.assign(all.parts!, one.parts ?? {});
        }
        if (site) {
          const pages = await captureSite(sites, surfaces, condition, site.url, out, scratch);
          all.captures.push(...pages.captures);
          all.failed.push(...pages.failed);
        }
        return all;
      });
    } finally {
      site?.stop();
    }
  } finally {
    await stop();
  }
  const { captures, failed, failedConditions, notes, parts } = run;
  failed.push(...duplicatePictures(out));
  const notReached = [...unreached, ...failed];
  notes.push(...covered.map((entry) => entry.note));
  const notProduced = statesNotProduced(chosen, captures);
  // why each state no capture shows is not produced
  const stateReasons = Object.fromEntries(
    Object.entries(notProduced).map(([surface, states]) => [
      surface,
      Object.fromEntries(states.map((state) => [state, stateReason(surface, state)])),
    ]),
  );
  writeFileSync(
    join(out, 'manifest.json'),
    manifestText(captures, notReached, failedConditions, notes, notProduced, { build: buildSha(), stateReasons, parts }),
  );
  const planned = [
    ...reached.map((entry) => entry.surface),
    ...sites.map((entry) => chosen.find((surface) => surface.id === entry.surface)!),
  ];
  const areas = [...new Set(planned.map((surface) => surface.area))];
  for (const area of areas) {
    const ids = new Set(planned.filter((surface) => surface.area === area).map((surface) => surface.id));
    writeFileSync(
      join(out, `sheet-${slug(area)}.html`),
      sheet(
        area,
        captures.filter((capture) => ids.has(capture.surface)),
      ),
    );
  }
  const lessonCaptures = captures.filter((capture) => capture.surface.startsWith('lesson.'));
  if (lessonCaptures.length > 0) writeFileSync(join(out, 'sheet-lessons.html'), sheet('Lessons', lessonCaptures));
  for (const condition of conditions) {
    const name = conditionName(condition);
    const count =
      reached.filter((entry) => conditionsFor(entry.surface).some((c) => conditionName(c) === name)).length +
      sites.filter((entry) => conditionName(entry.condition) === name).length +
      lessons.flatMap((lesson) => lesson.kinds).filter((kind) => lessonConditions(kind).some((c) => conditionName(c) === name)).length;
    const got = captures.filter((capture) => capture.condition === name).length;
    const missed = failed.filter((entry) => entry.reason.startsWith(`${name}: `));
    console.log(`  ${name}: ${got} of ${count} planned captured, ${missed.length} failed`);
    for (const entry of missed) console.log(`    failed: ${entry.surface}: ${entry.reason.slice(name.length + 2)}`);
  }
  const defects = captures.reduce((total, capture) => total + capture.defects.length, 0);
  const summary = defectSummary(captures);
  const extra = Object.values(parts).reduce((total, count) => total + count - 1, 0);
  if (extra > 0) console.log(`uxv: ${extra} more pictures of ${Object.keys(parts).length} pages taken in parts (--part-N)`);
  console.log(`uxv: ${captures.length} captures, ${defects} measured defects, ${notReached.length} surfaces not reached; ${out}`);
  console.log(`  one per condition, selector and kind: ${summary.defects}`);
  for (const [kind, count] of Object.entries(summary.byKind)) console.log(`    ${kind}: ${count}`);
  for (const note of notes) console.log(`  note: ${note}`);
  for (const { condition, error } of failedConditions) console.log(`  condition ${condition} failed: ${error.split('\n')[0]}`);
  process.exit(runExitCode({ defects, failedConditions: failedConditions.length, failed: failed.length }));
}

/**
 * The exit code of a run (F-073): 0 when the run completed, whatever defects it measured (they are data in manifest.json); 1 when
 * it failed: a condition that crashed, or a planned surface that did not show.
 */
export function runExitCode(run: { defects: number; failedConditions: number; failed: number }): number {
  return run.failedConditions === 0 && run.failed === 0 ? 0 : 1;
}

if (import.meta.main) await main();
