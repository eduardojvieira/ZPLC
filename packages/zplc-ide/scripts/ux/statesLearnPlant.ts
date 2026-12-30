/**
 * The learn and plant states of XR-02 (owner, 2026-12-06) and the corrections of XR-03: the Guide graded, a reading with its quiz
 * answered and its try-it running, the plant document running and in schematic, the Plant activity with a scene and running, the
 * scene editor with its parts, a part selected and unbound signals, the faceplate live and with an input set, and the board track in
 * the window. Each route reaches its state as a person does, under the safety rules of routes.ts: a program runs only in the native
 * POSIX simulator (SESSION), a board is chosen as a preference and Web Serial is never used, nothing is deployed or forced.
 *
 * Also the check that two captures of different names are never the same picture (duplicatePictures), unless the group is listed in
 * SAME_PICTURE with its reason.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { LESSON_SAMPLE } from './lessonSample';
import type { LessonKind } from './manifest';
import { translate } from '../../src/i18n/translate';
import { COMPACT_MAX_WIDTH } from '../../src/shell/shellDensity';
import {
  PLANT_LESSON,
  ROUTES as BASE,
  SESSION,
  page,
  reveal,
  shownAt,
  simulatorCommand,
  stateReason as baseReason,
  type Route,
} from './routes';

/** A route that starts a lesson first, as the Learn home's lesson button does (capture.ts runs those after every other surface). */
export type LearnPlantRoute = Route & {
  lesson?: { id: string; stage: LessonKind };
  /** A surface without a 3D canvas of its own taken in the launch with software GL, where a bound scene runs. */
  gl?: boolean;
  /** The state lasts a moment only: the harness pauses the page's scripts once the script has brought it on (capture.ts). */
  hold?: boolean;
};

const js = JSON.stringify;
/**
 * True when the element shows in the window: at least 40 px of each side (or all of a smaller side), inside every clipping ancestor
 * and not under another element, as markerOf asks. The one visibility rule of the capture (shownAt of routes.ts).
 */
const inView = (selector: string) => shownAt(`document.querySelector(${js(selector)})`, true);
const present = (selector: string) => `Boolean(document.querySelector(${js(selector)}))`;
/** The element scrolled into its own scrolling box, never the window (reveal of routes.ts). */
const scrollTo = (selector: string, block = 'center', inline = 'nearest') =>
  reveal(`document.querySelector(${js(selector)})`, block, inline);
const locale =
  `const { translate } = await import('/src/i18n/translate.ts'); ` +
  `const locale = document.documentElement.lang.startsWith('es') ? 'es' : 'en';`;

/** The lesson of the reading states: an LD lesson whose reading has a try-it and a quiz (the sample of capture.ts). */
const READING_LESSON = LESSON_SAMPLE;
/** The first lesson with a 3D scene (journey 1, steps 14 to 17): its starter runs in the native simulator with the scene bound. */
const SCENE_LESSON = 'plant-belt-to-sensor';
/** The values that move while a program runs, hidden in the main launch as volatileStyleFor hides them in the simulation launches. */
const MOVING =
  '[data-output-hidden], [data-plant-scans], [data-plant-slowdown], [data-signal="value"] text, text[data-signal="value"] ' +
  '{ visibility: hidden !important; }';
const hideMoving =
  `let s = document.getElementById('uxv-moving'); ` +
  `if (!s) { s = document.createElement('style'); s.id = 'uxv-moving'; document.head.append(s); } s.textContent = ${js(MOVING)};`;
/**
 * A scene bound to the program runs it in step with the plant (the session reads paused between steps), so a run is seen by the
 * command bar's Pause and the native connection, not by SIMULATE's running state. Build and Run, each through the guard.
 */
const SCENE_RUNS = `${present('[data-command="debug.pause"]:not([disabled])')} && ${present('[data-connection="simulation-native"]')}`;
const RUN_SCENE = page(
  `const built = await run('build.compile'); if (built !== 'ran') return built; ` +
    `const { getCommandState } = await import('/src/commands/bus.ts'); ` +
    `if (!(await until(() => getCommandState().compiled, 12000))) return 'the build did not finish'; ` +
    `const ran = await run('debug.run'); if (ran !== 'ran') return ran; ` +
    `if (!(await until(() => ${SCENE_RUNS}, 12000))) { await run('debug.stop'); return 'the run is not the native simulation'; } ` +
    `${hideMoving} return 'ran';`,
);
const STOP_SCENE = page(`await run('debug.stop'); document.getElementById('uxv-moving')?.remove();`);

/** Web Serial is counted from here on (journey 62): the board track never uses it. */
const countSerial =
  `if (window.__serialUses === undefined) { window.__serialUses = 0; const serial = navigator.serial; ` +
  `if (serial) for (const name of ['requestPort', 'getPorts']) { const original = serial[name]?.bind(serial); ` +
  `serial[name] = (...args) => { window.__serialUses += 1; return original ? original(...args) : Promise.resolve([]); }; } }`;
const boardTrack = (rest: string) =>
  page(
    `${countSerial} const strip = await until(() => document.querySelector('[data-learn-hardware] [role="group"] button')); ` +
      `if (!strip) return 'no board track on the Learn home'; ${rest} ${scrollTo('[data-learn-hardware]')} return 'ran';`,
  );
const boardShown = (pressed: boolean) =>
  `${inView('[data-learn-hardware]')} && window.__serialUses === 0 && ` +
  `${pressed ? '' : '!'}document.querySelector('[data-learn-hardware] [role="group"] [aria-pressed="true"]')`;

/** The scene of the fixture in edit, as a person starts it: Edit scene in the plant document, then the Plant activity of the rail. */
const editScene = (rest: string) =>
  page(
    `${locale} const opened = await run('view.plant'); if (opened !== 'ran') return opened; ` +
      `const edit = await until(() => { const b = document.querySelector('[data-plant-edit-scene]'); ` +
      `return b && !b.disabled ? b : null; }, 60000); ` +
      `if (!edit) return 'Edit scene is not enabled'; edit.click(); ` +
      `if (!(await until(() => document.querySelector('[data-plant-editor]')))) return 'the scene editor did not open'; ` +
      `const shown = await run('view.showPlant'); if (shown !== 'ran') return shown; ` +
      `const activity = () => document.querySelector(\`[role="region"][aria-label="\${translate(locale, 'plant.activity.region')}"]\`); ` +
      `if (!(await until(() => activity()?.querySelector('[data-part] button')))) return 'the Plant activity shows no parts'; ` +
      `${rest} return 'ran';`,
  );
const PART_LIST = '[role="region"] [data-part]';
const BINDING = '[role="region"] [data-plant-signal-list] tbody tr td:last-child';
const endEdit = page(`document.querySelector('[data-plant-edit-done]')?.click(); await new Promise((r) => setTimeout(r, 200));`);

/** The faceplate of the plant lesson in the Watch tab, with `focus` scrolled into the panel. */
const WATCH = '[role="tabpanel"][aria-labelledby="console-tab-watch"] [data-faceplate]';
const faceplate = (focus: string, rest = '', block = 'center') =>
  page(
    `const started = await (${SESSION}); if (started !== 'ran') return started; ` +
      `const { useIDEStore } = await import('/src/store/useIDEStore.ts'); const ide = useIDEStore.getState(); ` +
      `if (ide.isConsoleCollapsed) ide.toggleConsole(); ide.setActiveConsoleTab('watch'); ` +
      `const value = () => document.querySelector(${js(`${WATCH} [data-input] [data-input-value]`)})?.textContent ?? ''; ` +
      `if (!(await until(() => /TRUE|FALSE/.test(value()), ` +
      `20000))) return 'the faceplate reads no input'; ${rest} ${scrollTo(focus, block)} return 'ran';`,
  );
const START = `${WATCH} [data-input="MotorPlant.Start"] [role="switch"]`;
/** Live: the last input and the first output, the first output scrolled to the bottom of the panel. */
const LAST_INPUT = `${WATCH} tr[data-input]:last-of-type`;
const FIRST_OUTPUT = `${WATCH} tr[data-output]`;

/** The Guide of the plant lesson after Check: the program stopped first, then Check pressed as a person presses it. */
const check = (wanted: 'passed' | 'failed', before = '') =>
  page(
    `await (${simulatorCommand('debug.stop')}); ${before} ` +
      `const grade = () => document.querySelector('[data-learn-grade]')?.getAttribute('data-learn-grade'); ` +
      `if (grade() !== ${js(wanted)}) { ` +
      `const button = await until(() => { const b = document.querySelector('[data-learn-check]'); ` +
      `return b && !b.disabled ? b : null; }, 30000); ` +
      `if (!button) return 'Check is not enabled'; button.click(); ` +
      `const busy = () => document.querySelector('[data-learn-check][aria-disabled="true"]'); ` +
      `if (!(await until(() => grade() === ${js(wanted)} && !busy(), 120000))) ` +
      `return 'the grade is ' + grade(); } ${scrollTo('[data-learn-grade]', 'start')} return 'ran';`,
  );
/** The solution of the plant lesson typed over its starter, as a person who selects all and types does (journey 1, step 15). */
const typeSolution =
  `const { getFileContent } = await import('/src/utils/projectLoader.ts'); ` +
  `const solution = await getFileContent('motor_plant', 'MotorPlant.st'); ` +
  `if (!solution) return 'no solution of the plant lesson'; ` +
  `const tab = await until(() => [...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.includes('MotorPlant.st'))); ` +
  `if (!tab) return 'no MotorPlant.st tab'; tab.click(); ` +
  `const { monacoEditor } = await import('/src/components/monacoRuntime.ts'); ` +
  `const model = await until(() => monacoEditor.getEditors().find((e) => e.getDomNode()?.offsetParent && ` +
  `e.getModel()?.uri.path.endsWith('MotorPlant.st'))?.getModel(), 10000); ` +
  `if (!model) return 'no editor of MotorPlant.st'; model.setValue(solution);`;
const guideGraded = (grade: string) =>
  `${inView(`[data-learn-grade="${grade}"]`)} && !document.querySelector('[data-learn-check][aria-disabled="true"]')`;

const GUIDE = { id: PLANT_LESSON, stage: 'exercise' as const };

/** The routes of this share; a surface and state that routes.ts has too is replaced by the one here. */
export const LEARN_PLANT_ROUTES: LearnPlantRoute[] = [
  // XR-03: the board track sits below the fold of the Learn home; it is scrolled into the window. Choosing a board is the keyboard
  // way of journey 62 (the first board focused, the arrow to the second, then pressed): a preference, no board, no Web Serial
  {
    surface: 'learn.boardTrack',
    state: 'no board',
    command: 'help.learn',
    script: boardTrack(''),
    marker: boardShown(false),
  },
  {
    surface: 'learn.boardTrack',
    state: 'a board',
    command: 'help.learn',
    script: boardTrack(
      `strip.focus(); strip.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); ` +
        `await new Promise((r) => setTimeout(r, 100)); document.activeElement?.click(); ` +
        `if (!(await until(() => document.querySelector('[data-learn-hardware] [role="group"] [aria-pressed="true"]'), 5000))) ` +
        `return 'no board was chosen';`,
    ),
    marker: boardShown(true),
    after: page(
      `const { useLearnBoard } = await import('/src/learn/learnBoard.ts'); useLearnBoard.setState({ board: null }); ` +
        `localStorage.removeItem('zplc-learn-board');`,
    ),
  },

  // the scene editor of the fixture's scene (3D, software GL): XR-03 its parts catalogue in the Plant activity, then a part selected
  // (its form in the Inspector) and the signals of the scene, none bound (the fixture has no plant map)
  {
    surface: 'plant.editor',
    state: 'parts',
    script: editScene(''),
    marker: `${inView('[data-plant-editor]')} && ${inView(PART_LIST)}`,
    after: endEdit,
  },
  {
    surface: 'plant.editor',
    state: 'a part selected',
    script: editScene(
      `activity().querySelector('[data-part] button').click(); ` +
        `const { useSecondaryView } = await import('/src/shell/useSelection.ts'); useSecondaryView.getState().show('inspector'); ` +
        `const { useShellLayout } = await import('/src/store/useShellLayout.ts'); useShellLayout.getState().setSecondaryVisible(true);`,
    ),
    marker: `${inView('#inspector-part')} && ${present('[data-part] button[aria-pressed="true"]')}`,
    after: endEdit,
  },
  {
    surface: 'plant.editor',
    state: 'unbound signals',
    // the binding column, the last of the table, is scrolled into the sidebar: the marks of the unbound signals show
    script: editScene(scrollTo(BINDING, 'center', 'end')),
    marker: `${inView('[data-plant-editor]')} && ${inView(BINDING)} && document.querySelector(${js(BINDING)}).textContent.includes('○')`,
    after: endEdit,
  },

  // the plant document in schematic, chosen with its View switch (the launch without software GL: no 3D view to wait for)
  {
    surface: 'editor.plant',
    state: 'schematic',
    command: 'view.plant',
    noGl: true,
    script: page(
      `${locale} const label = translate(locale, 'plant.panel.viewSchematic'); ` +
        `const option = await until(() => [...document.querySelectorAll('[data-plant-panel] [role="toolbar"] [role="group"] button')]` +
        `.find((b) => b.textContent.trim() === label), 30000); if (!option) return 'no Schematic switch'; option.click(); return 'ran';`,
    ),
    marker:
      `${inView('[data-plant-document] [data-plant-schematic]')} && ` +
      `!document.querySelector('[data-plant-document] [data-plant-failure]')`,
  },
  // the plant document of a scene lesson bound to its starter running in the native simulator (3D, software GL); nothing is
  // pressed, so no box is emitted and the scene holds still for the picture
  {
    surface: 'editor.plant',
    state: 'running',
    lesson: { id: SCENE_LESSON, stage: 'exercise' },
    command: 'view.plant',
    script: RUN_SCENE,
    marker: `${inView('[data-plant-document] [data-plant-canvas]')} && ${SCENE_RUNS}`,
    after: STOP_SCENE,
  },
  // the Plant activity of that scene lesson while it runs: its scene and signals, bound (3D launch: the plant runs only there)
  {
    surface: 'activity.plant',
    state: 'running',
    lesson: { id: SCENE_LESSON, stage: 'exercise' },
    gl: true,
    command: 'view.plant',
    // in the compact layout (1024x768) the sidebar shows the lesson first: its switch is set to the activity, as a person clicks it
    script: page(
      `${locale} const ran = await (${RUN_SCENE}); if (ran !== 'ran') return ran; const shown = await run('view.showPlant'); ` +
        `if (shown !== 'ran') return shown; ` +
        `document.querySelector(\`[role="group"][aria-label="\${translate(locale, 'shell.primary.secondaryView')}"] button\`)` +
        `?.click(); await until(() => document.querySelector(${js(BINDING)})); ` +
        `${scrollTo(BINDING, 'nearest', 'end')} return 'ran';`,
    ),
    marker: `${inView('[data-activity="plant"][aria-current="true"]')} && ${inView(BINDING)} && ${SCENE_RUNS}`,
    after: STOP_SCENE,
  },
  // the Plant activity with the fixture's scene open in the plant document
  {
    surface: 'activity.plant',
    state: 'normal',
    noGl: true,
    script: page(
      `const opened = await run('view.plant'); if (opened !== 'ran') return opened; ` +
        `if (!(await until(() => document.querySelector('[data-plant-document]')))) return 'no plant document'; ` +
        `return run('view.showPlant');`,
    ),
    marker: `${inView('[data-activity="plant"][aria-current="true"]')} && ${inView('[role="region"] [data-plant-signal-list]')}`,
  },

  // the plant lesson (journey 52), opened again from the Learn home: its Guide graded by Check on the starter (failed), then on the
  // solution typed over it (passed); then the faceplate of the program in the native simulator
  // the check of the plant lesson runs a 60 ms scenario and is over in about 300 ms (a CPU throttled 20 times stretched it to 700 ms
  // only; the longest scenario of a lesson, 95 s, is checked in under 4 s): Check is pressed, and the page is held once Checking shows
  {
    surface: 'secondary.guide',
    state: 'checking',
    launch: 'lesson',
    lesson: GUIDE,
    hold: true,
    script: page(
      `await (${simulatorCommand('debug.stop')}); ` +
        // the held page loads nothing more: what is still loading (the Plant tab's editor) is waited for first
        `const loading = ${js((['en', 'es'] as const).map((locale) => translate(locale, 'workbench.editor.loading')))}; ` +
        `await until(() => ![...document.querySelectorAll('body *')].some((e) => e.children.length === 0 && ` +
        `loading.includes(e.textContent.trim())), 30000); ` +
        `const press = await until(() => { const b = document.querySelector('[data-learn-check]'); ` +
        `return b && !b.disabled ? b : null; }, 30000); ` +
        // the page stops itself the moment Checking has been painted (the harness listens as a debugger): the round trip of a
        // question from the harness can be longer than the check
        `const watch = new MutationObserver(() => { if (!document.querySelector('[data-learn-check][aria-disabled="true"]')) return; ` +
        `watch.disconnect(); requestAnimationFrame(() => setTimeout(() => { debugger; })); }); ` +
        `watch.observe(document.body, { subtree: true, attributes: true, childList: true }); ` +
        `if (!press) return 'Check is not enabled'; press.click(); return 'ran';`,
    ),
    marker: inView('[data-learn-check][aria-disabled="true"]'),
  },
  { surface: 'secondary.guide', state: 'failed', launch: 'lesson', lesson: GUIDE, script: check('failed'), marker: guideGraded('failed') },
  {
    surface: 'secondary.guide',
    state: 'passed',
    launch: 'lesson',
    lesson: GUIDE,
    script: check('passed', typeSolution),
    marker: guideGraded('passed'),
  },
  // XR-03: the faceplate of a program with inputs and outputs, both in the window
  {
    surface: 'plant.faceplate',
    state: 'live',
    launch: 'lesson',
    script: faceplate(FIRST_OUTPUT, '', 'end'),
    // in the compact shell the panel has room for the outputs alone
    marker: `${inView(FIRST_OUTPUT)} && (innerWidth <= ${COMPACT_MAX_WIDTH} || ${inView(LAST_INPUT)})`,
  },
  // an input set from the faceplate: Start turned on and read back by the program (the pending and applied marks have gone)
  {
    surface: 'plant.faceplate',
    state: 'an input set',
    launch: 'lesson',
    script: faceplate(
      START,
      `const start = await until(() => document.querySelector(${js(START)})); if (!start) return 'no Start switch'; ` +
        `if (start.getAttribute('aria-checked') !== 'true') start.click(); ` +
        `if (!(await until(() => document.querySelector(${js(START)})?.getAttribute('aria-checked') === 'true' && ` +
        `!document.querySelector(${js(`${WATCH} [data-input-phase]`)}), 15000))) return 'Start was not applied';`,
    ),
    marker: `${inView(START)} && document.querySelector(${js(START)})?.getAttribute('aria-checked') === 'true'`,
    after: page(`const start = document.querySelector(${js(START)}); if (start?.getAttribute('aria-checked') === 'true') start.click();`),
  },

  // a reading of the Learn path: its first quiz answered, then its try-it running
  {
    surface: 'learn.reading',
    state: 'quiz answered',
    lesson: { id: READING_LESSON, stage: 'reading' },
    script: page(
      `const quiz = await until(() => document.querySelector('[data-reading-block="quiz"]')); if (!quiz) return 'no quiz'; ` +
        `quiz.querySelector('[role="radio"]').click(); await new Promise((r) => setTimeout(r, 100)); ` +
        `const answer = [...quiz.querySelectorAll('button')].find((b) => b.getAttribute('role') !== 'radio'); ` +
        `if (!answer || answer.disabled) return 'no Check of the quiz'; answer.click(); ` +
        `const result = () => quiz.querySelector('[data-quiz-result]')?.getAttribute('data-quiz-result'); ` +
        `if (!(await until(result))) return 'the quiz did not answer'; ` +
        `${scrollTo('[data-reading-block="quiz"]')} return 'ran';`,
    ),
    marker:
      `${inView('[data-reading-block="quiz"] [data-quiz-result]')} && ` +
      present('[data-quiz-result="correct"], [data-quiz-result="incorrect"]'),
  },
  {
    surface: 'learn.reading',
    state: 'try-it running',
    lesson: { id: READING_LESSON, stage: 'reading' },
    script: page(
      `const runs = await until(() => { const b = document.querySelector('[data-reading-block="ld-try"] [data-lab-control="run"]'); ` +
        `return b && !b.disabled ? b : null; }); if (!runs) return 'no Run in the try-it'; runs.click(); ` +
        `if (!(await until(() => document.querySelector('[data-lab-status="running"]')))) return 'the try-it did not run'; ` +
        `${scrollTo('[data-reading-block="ld-try"]')} return 'ran';`,
    ),
    marker: `${inView('[data-reading-block="ld-try"] [data-lab-status="running"]')}`,
  },
];

const mine = (route: Route) => LEARN_PLANT_ROUTES.some((own) => own.surface === route.surface && own.state === route.state);
/** The routes of the capture: those of routes.ts, with this share's replacing the same surface and state, then the rest of this share. */
export const ROUTES: LearnPlantRoute[] = [...BASE.filter((route) => !mine(route)), ...LEARN_PLANT_ROUTES];

/** Every state of this share is produced; routes.ts says why the others are not. */
export const stateReason = baseReason;

/**
 * Captures that are one picture by design, each group with its reason: one screen that shows several surfaces at once. Names are
 * `<surface>--<state slug>`, without the condition.
 */
export const SAME_PICTURE: Array<{ names: string[]; reason: string }> = [
  {
    names: [
      'activity.project--normal',
      'shell.commandBar--idle',
      'shell.status--idle',
      'shell.activityRail--normal',
      'results.output--normal',
      'editor.ld--normal',
      'activity.plant.group--scenes',
    ],
    reason: 'the open workbench shows these surfaces at once with no command (the project view, the bar, the rail and Output)',
  },
  {
    names: ['editor.plant--waiting-for-run', 'plant.chooser--normal', 'plant.operate--idle'],
    reason: 'the plant document shows its scene chooser and its operate panel beside the 3D view: one screen is the three',
  },
  {
    names: ['learn.reading--normal', 'learn.readingFrame--normal'],
    reason: 'the frame of a reading (Back and Go to the practice) is drawn around the reading: one screen is both',
  },
  {
    names: ['shell.commandBar--running', 'shell.status--running'],
    reason: 'one running workbench shows the command bar and the status line in the running state',
  },
  { names: ['site.docs--english', 'site.docs--light'], reason: 'the English page in the light theme is the picture of both conditions' },
  { names: ['site.home--english', 'site.home--light'], reason: 'the English page in the light theme is the picture of both conditions' },
];

/**
 * XR-03: the pictures of a run folder, by SHA-256 of their bytes; two of different names in one condition are a failure of the run
 * unless SAME_PICTURE lists them together. A page and its parts (`--part-N`) are compared whole (owner, 2026-12-30): two pages are the
 * same only when every part is, so two lessons that share most of their reading are two pages. A state of a page has one picture: it is
 * the page itself when that picture is one of its parts, which is what a state that was never reached shows.
 */
export function duplicatePictures(folder: string): Array<{ surface: string; reason: string }> {
  const conditions = new Map<string, Map<string, Set<string>>>();
  for (const file of readdirSync(folder)
    .filter((entry) => entry.endsWith('.png'))
    .sort()) {
    const segments = file.slice(0, -'.png'.length).split('--');
    const at = segments.findIndex((segment) => /^\d+x\d+-/.test(segment));
    if (at < 0) continue;
    const condition = segments[at]!;
    const name = [...segments.slice(0, at), ...segments.slice(at + 1)].filter((segment) => !/^part-\d+$/.test(segment)).join('--');
    const pages = conditions.get(condition) ?? new Map<string, Set<string>>();
    conditions.set(condition, pages);
    const parts = pages.get(name) ?? new Set<string>();
    pages.set(name, parts);
    parts.add(
      createHash('sha256')
        .update(readFileSync(join(folder, file)))
        .digest('hex'),
    );
  }
  const within = (parts: Set<string>, page: Set<string>) => [...parts].every((part) => page.has(part));
  const found: Array<{ surface: string; reason: string }> = [];
  for (const [condition, pages] of conditions) {
    const told = new Set<string>();
    for (const [name, parts] of pages) {
      if (told.has(name)) continue;
      const others = [...pages.keys()].filter(
        (other) =>
          other !== name &&
          (within(parts, pages.get(other)!) || within(pages.get(other)!, parts)) &&
          !SAME_PICTURE.some((group) => group.names.includes(name) && group.names.includes(other)),
      );
      if (others.length === 0) continue;
      for (const each of [name, ...others]) told.add(each);
      found.push({
        surface: name.split('--')[0]!,
        reason: `${condition}: the picture of ${name} is the same as ${others.join(', ')} (XR-03: one name, one state on screen)`,
      });
    }
  }
  return found;
}
