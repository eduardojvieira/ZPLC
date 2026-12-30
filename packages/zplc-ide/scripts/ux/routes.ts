/**
 * The routes of the capture (UXV-003, D-36) to the surfaces and states pass 1 left unreached: each one a page script, a click or a
 * launch of its own (a profile seeded before start, another fixture project, the native simulator). None of them flashes, deploys,
 * forces, connects or opens a serial port (AGENTS.md rule 8): the deploy question is asked and cancelled, a run is the native POSIX
 * simulator only, after a check that the run target is the simulation, and the close guards only ask and are cancelled.
 */

import { clippersOf } from '../textFit';

/**
 * The launch a route needs. `main` is the open fixture workbench, reset between surfaces; the others are one Electron each, whose
 * routes run in order on one workbench (each builds on the one before): `recovery` starts on a profile that holds recent projects
 * and a kept modified file, `migration` opens the version 1 fixture, `unsaved` edits files and asks the close guards, `simulation`
 * runs the fixture in the native simulator, `lesson` runs a plant lesson in it.
 */
export type Launch = 'main' | 'recovery' | 'migration' | 'unsaved' | 'simulation' | 'lesson';
export const SEQUENTIAL: ReadonlySet<Launch> = new Set(['recovery', 'migration', 'unsaved', 'simulation', 'lesson']);

export interface Route {
  surface: string;
  state: string;
  launch?: Launch;
  /** Taken on the Welcome screen, before the fixture project opens. */
  beforeOpen?: boolean;
  /** A file of the fixture project to open first. */
  open?: string;
  /** A page expression that shows the surface; it answers 'ran' or why it could not. */
  script?: string;
  /** The file of the fixture folder that answers the next native file dialog (the harness hook), before the click. */
  answer?: 'archive' | 'not-an-archive';
  /** A control to click after the script. */
  click?: string;
  /** A command of the allowed set (see capture.ts) to run first. */
  command?: string;
  /** The page expression that is true when the surface shows in this state; markerOf when absent. */
  marker?: string;
  /** A page expression that names the state on screen (one of the surface's states), where the run decides it. */
  stateOf?: string;
  /** A GL surface taken in the launch without software GL (its view without WebGL 2). */
  noGl?: boolean;
  /** How long the marker may take to show, in ms (30 s when absent). */
  wait?: number;
  /** Leaves the workbench as it was before the route: run after the picture. */
  after?: string;
}

/** The plant lesson of journey 52: its starter runs in closed loop with the motor plant. */
export const PLANT_LESSON = 'motor-plant-feedback';
/** The release a stubbed update feed names (never a real one). */
export const STUB_RELEASE = { tag_name: 'v9.9.9', html_url: 'https://github.com/eduardojvieira/ZPLC/releases/tag/v9.9.9' };

const js = JSON.stringify;

/**
 * Every command a capture may run (AGENTS.md rule 8), in one list the guard checks before each run. `views` show a view, open a
 * configuration editor or a dialog, or move through a lesson. `simulate` compile for a run, run, pause and stop, and only while the
 * run target is the native simulation. `asksOnly` closes the project only to make its guard ask, so it runs only with two modified
 * files, when the guard asks instead of closing. Anything else (save, delete, rename, deploy, connect, force, assistant connections)
 * is refused.
 */
export const COMMANDS = {
  views:
    '^(view\\.|help\\.|project\\.(settings|tasks|io|network|communication|target|plantMap|newProgram)$|file\\.(new|preferences)$|' +
    'build\\.generateSt$|learn\\.guide\\.(next|back)$)',
  simulate: ['build.compile', 'debug.run', 'debug.pause', 'debug.stop'],
  asksOnly: ['file.closeProject'],
};
type CommandList = { views: string; simulate: readonly string[]; asksOnly: readonly string[] };

/** Why the guard refuses `command`, or null when it may run. Self-contained: the page runs its source. */
export function refusal(command: string, state: { mode: string; modified: number }, list: CommandList): string | null {
  if (list.simulate.includes(command)) return state.mode === 'simulate' ? null : `refused: ${command} runs only in the native simulation`;
  if (list.asksOnly.includes(command))
    return state.modified >= 2 ? null : `refused: ${command} runs only with two modified files, when its guard asks`;
  return new RegExp(list.views).test(command) ? null : `refused: ${command} is not in the allow-list`;
}

/**
 * A page script: an async body with `until(expression)` (polls for 30 s), `click(selector)`, `button(text)` and `run(command)`, the
 * only way a capture runs a command: through the guard. It answers 'ran' or a reason. `until` reads performance.now(): the capture
 * holds Date still (CLOCK), and a wait on Date.now() would never give up.
 */
export const page = (body: string): string =>
  `(async () => { const until = async (test, ms = 30000) => { const end = performance.now() + ms; while (performance.now() < end) { ` +
  `try { const v = await test(); if (v) return v; } catch {} await new Promise((r) => setTimeout(r, 200)); } return null; }; ` +
  `const click = (selector) => { const e = document.querySelector(selector); if (!e || e.disabled) return false; e.click(); return true; ` +
  `}; ` +
  `const button = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === text && !b.disabled); ` +
  `const run = async (command) => { const { runCommand, getCommandState } = await import('/src/commands/bus.ts'); ` +
  `const { useIDEStore } = await import('/src/store/useIDEStore.ts'); ` +
  `const modified = [...useIDEStore.getState().loadedFiles.values()].filter((file) => file.isModified).length; ` +
  `const why = (${refusal.toString()})(command, { mode: getCommandState().mode, modified }, ${js(COMMANDS)}); ` +
  `return why ?? runCommand(command, { respectEnabled: true }); }; ` +
  `${body} })()`;
const present = (selector: string) => `Boolean(document.querySelector(${js(selector)}))`;

/**
 * A statement of a page script: scrolls `element` (an expression) into view inside each scrolling box above it (overflow auto or
 * scroll), innermost first, then waits a frame. scrollIntoView would scroll the window and the shell's overflow-hidden boxes too, and
 * the command bar would slide out of the picture; those are never moved here.
 */
export const reveal = (element: string, block = 'center', inline = 'nearest'): string =>
  `await (async (e, block, inline) => { if (!e) return; ` +
  `for (let box = e.parentElement; box && box !== document.body && box !== document.documentElement; box = box.parentElement) { ` +
  `const style = getComputedStyle(box); for (const [y, where] of [[true, block], [false, inline]]) { ` +
  `if (!/auto|scroll|overlay/.test(style[y ? 'overflowY' : 'overflowX'])) continue; ` +
  `if (!(y ? box.scrollHeight > box.clientHeight : box.scrollWidth > box.clientWidth)) continue; ` +
  `const b = e.getBoundingClientRect(), c = box.getBoundingClientRect(); ` +
  `const [from, to, top, end] = y ? [b.top, b.bottom, c.top, c.top + box.clientHeight] : ` +
  `[b.left, b.right, c.left, c.left + box.clientWidth]; ` +
  `const d = where === 'start' ? from - top : where === 'end' ? to - end : where === 'center' ? (from + to - top - end) / 2 : ` +
  `from < top || to - from > end - top ? from - top : to > end ? to - end : 0; ` +
  `if (y) box.scrollTop += d; else box.scrollLeft += d; } } ` +
  `await new Promise((r) => requestAnimationFrame(() => r(true))); })(${element}, ${js(block)}, ${js(inline)});`;

/**
 * True when at least 40 px of each side (or all of a smaller side) of the element can be seen: inside the window and inside every
 * box that clips it, as `textFit.clippersOf` finds them: body included, without the ancestors an absolute or fixed box escapes. With
 * `onTop`, the element at the centre of that visible part is the element itself or its descendant; false for an element that is painted
 * under another layer or takes no pointer events.
 */
export const shownAt = (element: string, onTop = true): string =>
  `(() => { const e = ${element}; if (!e) return false; const b = e.getBoundingClientRect(); ` +
  `let left = Math.max(b.left, 0), top = Math.max(b.top, 0), right = Math.min(b.right, innerWidth), bottom = Math.min(b.bottom, ` +
  `innerHeight); ` +
  `for (const box of (${clippersOf.toString()})(e)) { if (box === e) continue; ` +
  `const c = box.getBoundingClientRect(); left = Math.max(left, c.left); top = Math.max(top, c.top); ` +
  `right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom); } ` +
  `if (!(b.width > 0 && b.height > 0 && right - left >= Math.min(b.width, 40) && bottom - top >= Math.min(b.height, 40))) return false; ` +
  `${
    onTop
      ? `const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2); return Boolean(hit) && (e === hit || ` +
        `e.contains(hit));`
      : 'return true;'
  } })()`;

/**
 * Runs in the native simulator only: compile and Run, each refused unless the run target is the simulation; the connection the
 * status line shows afterwards must be the native simulation, or the run is stopped and the route fails.
 */
export const SIMULATE = page(
  `const { getCommandState } = await import('/src/commands/bus.ts'); ` +
    `const compiled = await run('build.compile'); if (compiled !== 'ran') return compiled; ` +
    `if (!(await until(() => getCommandState().compiled, 12000))) return 'the build did not finish'; ` +
    `const ran = await run('debug.run'); if (ran !== 'ran') return ran; ` +
    `const native = await until(() => document.querySelector('[data-connection="simulation-native"]') && ` +
    `getCommandState().vmState === 'running', 12000); ` +
    `if (!native) { await run('debug.stop'); return 'the run is not the native simulation'; } ` +
    `return 'ran';`,
);
/**
 * The session a route needs, started by the route itself (F-066) so that it does not depend on a route before it: SIMULATE when no
 * session runs or is paused, nothing otherwise. A paused session is left paused: the routes after the pause picture it so.
 */
export const SESSION = page(
  `const { getCommandState } = await import('/src/commands/bus.ts'); ` +
    `if (['running', 'paused'].includes(getCommandState().vmState)) return 'ran'; return await (${SIMULATE});`,
);
const withSession = (rest: string) => page(`const started = await (${SESSION}); if (started !== 'ran') return started; ${rest}`);
/**
 * Pause where the picture is the same each run (UXV-003): the fixture is a blinker, so the pause lands in its off phase (LED_Output
 * and OffTimer.Q false), or Run resumes and it tries again. The elapsed time of the timer still differs; the capture hides it.
 */
export const STEADY_PAUSE = page(
  `const { getCommandState } = await import('/src/commands/bus.ts'); const { useIDEStore } = await import('/src/store/useIDEStore.ts'); ` +
    `if (getCommandState().vmState === 'paused') return 'ran'; ` +
    `const read = (name) => { for (const [path, v] of useIDEStore.getState().debug.liveValues) ` +
    `if (path.toUpperCase().endsWith(name)) return v === true || v === 1 || v === 'TRUE' || v === '1'; return null; }; ` +
    `const off = () => read('LED_OUTPUT') === false && read('OFFTIMER.Q') !== true; ` +
    `for (let i = 0; i < 10; i++) { ` +
    `if (!(await until(off, 5000))) return 'the blinker never showed its off phase'; ` +
    `const paused = await run('debug.pause'); if (paused !== 'ran') return paused; ` +
    `if (!(await until(() => getCommandState().vmState === 'paused', 5000))) return 'the simulation did not pause'; ` +
    `await new Promise((r) => setTimeout(r, 600)); if (off()) return 'ran'; ` +
    `const resumed = await run('debug.run'); if (resumed !== 'ran') return resumed; ` +
    `await until(() => getCommandState().vmState === 'running', 5000); } ` +
    `return 'the pause never landed in the off phase';`,
);
/** Pause, Stop: the session commands of the simulator, run only while the run target is the simulation. */
export const simulatorCommand = (command: 'debug.pause' | 'debug.stop'): string => page(`return run(${js(command)});`);

/** Replaces the text of the open Monaco editor without saving it, as typing does: its tab shows it modified. */
const typeInEditor = (text: string) =>
  `const { monacoEditor } = await import('/src/components/monacoRuntime.ts'); ` +
  `const model = await until(() => monacoEditor.getEditors().find((e) => e.hasWidgetFocus() || ` +
  `e.getDomNode()?.offsetParent)?.getModel(), 10000); ` +
  `if (!model) return 'no editor'; ` +
  `model.setValue(model.getValue() + ${js(text)});`;
/**
 * Raises notifications as the app does: each title is the catalogue key of a real notification (Toolbar.tsx, deployFlow.ts,
 * useProjectTests.ts), translated in the page into the language of the capture.
 */
const notify = (items: Array<{ kind: string; status: string; key: string; details: string }>) =>
  page(
    `const { useNotifications } = await import('/src/store/notifications.ts'); useNotifications.getState().clear(); ` +
      `const { translate } = await import('/src/i18n/translate.ts'); ` +
      `const locale = document.documentElement.lang.startsWith('es') ? 'es' : 'en'; ` +
      `for (const item of ${js(items)}) useNotifications.getState().report({ kind: item.kind, status: item.status, ` +
      `details: item.details, title: translate(locale, item.key) }); ` +
      `return 'ran';`,
  );
const clearNotifications = page(
  `const { useNotifications } = await import('/src/store/notifications.ts'); useNotifications.getState().clear();`,
);
/** The deploy question of journey 44, asked through the host the deploy handler uses, for a made-up device; Escape answers it No. */
const askDeploy = (board: string, profile: string) =>
  page(
    `const { confirmDeploy } = await import('/src/components/deployConfirm.tsx'); ` +
      `const facts = { project: { name: 'Blinky', board: 'STM32F746G Discovery', boardProfile: 'stm32f746g_disco/stm32f746xx', ` +
      `abi: { major: 1, minor: 0, draft: 6 }, sha256: 'a1b2c3d4e5f6a7b8c9d0', byteLength: 512, taskCount: 1 }, ` +
      `device: { board: ${js(board)}, boardProfile: ${js(profile)}, zplcVersion: '1.0.0', zephyrVersion: '4.0.0', ` +
      `abi: { major: 1, minor: 0 }, draft: 6, maxArtifactBytes: 4096, maxTasks: 4 }, held: null, declaredSafe: [], transfer: 'framed' }; ` +
      `window.__uxvDeployAnswer = 'asking'; confirmDeploy({ facts }, false).then((answer) => { window.__uxvDeployAnswer = answer; }); ` +
      `return 'ran';`,
  );
/** Escape until the open dialog is gone; a deploy question must have answered No. */
const escapeDialog = page(
  `for (let i = 0; i < 3 && document.querySelector('[role="dialog"], [role="alertdialog"]'); i++) { ` +
    `document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); ` +
    `await new Promise((r) => setTimeout(r, 200)); } ` +
    `if (window.__uxvDeployAnswer !== undefined && window.__uxvDeployAnswer !== false) throw new Error('the deploy question was not ` +
    `answered No');`,
);

/** The routes, by surface; a surface may have one per state. */
export const ROUTES: Route[] = [
  // the function block instance monitor: the Block options menu of the first timer of the FBD Blinky, then Instance monitor
  {
    surface: 'editor.fbInstance',
    state: 'offline',
    open: 'src/main.fbd.json',
    script: page(
      `const { translate } = await import('/src/i18n/translate.ts'); const locale = document.documentElement.lang.startsWith('es') ? ` +
        `'es' : 'en'; ` +
        `const menu = await until(() => document.querySelector(\`[aria-label="\${translate(locale, 'a11y.fbd.blockMenu')}"]\`)); ` +
        `if (!menu) return 'no function block instance in the diagram'; menu.click(); ` +
        `const item = await until(() => button(translate(locale, 'editors.fbd.instanceMonitor'))); if (!item) return 'no Instance ` +
        `monitor item'; ` +
        `item.click(); return 'ran';`,
    ),
    marker: `[...document.querySelectorAll('[role="dialog"] .font-mono')].some((e) => /Timer/.test(e.textContent))`,
  },
  // a module of the Learn outline opened with a click on its row, as a person does: its lesson rows with their lock and progress
  {
    surface: 'activity.learn',
    state: 'a module expanded',
    command: 'view.showLearn',
    script: page(
      `const row = await until(() => document.querySelector('[role="treeitem"][data-row^="module:"][aria-expanded="false"]'), 20000); ` +
        `if (!row) return 'no closed module row'; row.click(); return 'ran';`,
    ),
    marker: present(
      '[role="treeitem"][data-row^="module:"][aria-expanded="true"] ~ [role="treeitem"][data-outline-module], [data-outline-module]',
    ),
  },
  // the plant document where WebGL 2 is not available (VIS-006): the launch without software GL shows its designed alert
  {
    surface: 'editor.plant',
    state: 'unavailable (no WebGL 2)',
    command: 'view.plant',
    noGl: true,
    marker: present('[data-plant-document] [data-plant-failure="unavailable"]'),
  },
  // the hardware track of the Learn home: the board is a preference; choosing one touches nothing
  { surface: 'learn.boardTrack', state: 'no board', command: 'help.learn', marker: present('[data-learn-hardware]') },
  {
    surface: 'learn.boardTrack',
    state: 'a board',
    command: 'help.learn',
    script: page(
      `const first = await until(() => document.querySelector('[data-learn-hardware] [role="group"] button')); if (!first) return 'no ` +
        `board button'; ` +
        `first.click(); return 'ran';`,
    ),
    marker: present('[data-learn-hardware] [role="group"] button[aria-pressed="true"]'),
    after: page(
      `const { useLearnBoard } = await import('/src/learn/learnBoard.ts'); useLearnBoard.setState({ board: null }); ` +
        `localStorage.removeItem('zplc-learn-board');`,
    ),
  },
  {
    surface: 'dialog.deploy',
    state: 'ready',
    script: askDeploy('stm32f746g_disco', 'stm32f746g_disco/stm32f746xx'),
    marker: present('[role="alertdialog"] [data-deploy-dialog]'),
    after: escapeDialog,
  },
  {
    surface: 'dialog.deploy',
    state: 'refused',
    script: askDeploy('rpi_pico', 'rpi_pico/rp2040'),
    marker: present('[role="alertdialog"] [data-deploy-dialog]'),
    after: escapeDialog,
  },
  // the Welcome screen's import: the native file dialog is answered by the harness (the folder-dialog hook of journeys 30 and 71)
  {
    surface: 'dialog.importArchive',
    state: 'normal',
    beforeOpen: true,
    answer: 'archive',
    click: '[data-import-archive-button]',
    marker: present('[data-import-archive-dialog]'),
    after: escapeDialog,
  },
  {
    surface: 'dialog.importArchive',
    state: 'error',
    beforeOpen: true,
    answer: 'not-an-archive',
    click: '[data-import-archive-button]',
    marker: present('[data-import-archive-error]'),
  },
  {
    surface: 'shell.notifications',
    state: 'one',
    script: notify([{ kind: 'deploy', status: 'warning', key: 'notices.deploy.refused', details: 'output' }]),
    marker: `document.querySelectorAll('[data-notification]').length === 1`,
    after: clearNotifications,
  },
  {
    surface: 'shell.notifications',
    state: 'many',
    script: notify([
      { kind: 'deploy', status: 'warning', key: 'notices.deploy.refused', details: 'output' },
      { kind: 'tests', status: 'cancelled', key: 'notices.tests.cancelled', details: 'tests' },
      { kind: 'connection', status: 'error', key: 'toolbarMsg.connectionFailed2', details: 'output' },
    ]),
    marker: `document.querySelectorAll('[data-notification]').length === 3`,
    after: clearNotifications,
  },
  {
    surface: 'shell.notifications',
    state: 'error',
    script: notify([{ kind: 'build', status: 'error', key: 'toolbarMsg.buildFailed', details: 'problems' }]),
    marker: present('[data-notification][data-status="error"]'),
    after: clearNotifications,
  },
  // the development hosts' render-fault probe (DevFaultProbe, import.meta.env.DEV only) fails the toolbar region; Retry mends it
  {
    surface: 'shell.regionError',
    state: 'error',
    script: page(`window.dispatchEvent(new CustomEvent('zplc:inject-render-fault', { detail: 'Toolbar' })); return 'ran';`),
    marker: present('[data-region-error]'),
    after: page(`document.querySelector('[data-region-error] button')?.click();`),
  },
  // the update check turned on, as Preferences does: the main process asks the feed the harness stubbed (devFolderDialogHook.ts)
  {
    surface: 'shell.updateNotice',
    state: 'update available',
    script: page(
      `const { useAppSettings } = await import('/src/store/useAppSettings.ts'); useAppSettings.getState().update({ checkForUpdates: true ` +
        `}); ` +
        `return 'ran';`,
    ),
    marker: present('[data-update-notice]'),
    after: page(
      `const { useAppSettings } = await import('/src/store/useAppSettings.ts'); useAppSettings.getState().update({ checkForUpdates: ` +
        `false }); ` +
        `const { useUpdateNotice } = await import('/src/store/updateNotice.ts'); useUpdateNotice.setState({ result: null });`,
    ),
  },

  // a profile with recent projects and a kept modified file of the fixture, as a crash leaves it
  {
    surface: 'shell.welcome',
    state: 'with recent projects',
    launch: 'recovery',
    beforeOpen: true,
    marker: present('[data-welcome-preferences]'),
  },
  { surface: 'shell.recovery', state: 'offered', launch: 'recovery', marker: present('[data-recovery-offer]') },
  // the explorer offers the preview of a version 1 project; its Review the difference opens it (journey 31)
  {
    surface: 'dialog.migration',
    state: 'normal',
    launch: 'migration',
    script: page(
      `const { useShellLayout } = await import('/src/store/useShellLayout.ts'); useShellLayout.getState().showActivity('project'); ` +
        `useShellLayout.getState().setPrimaryVisible(true); const { translate } = await import('/src/i18n/translate.ts'); ` +
        `const locale = document.documentElement.lang.startsWith('es') ? 'es' : 'en'; ` +
        // the notice is in the Files mode of the navigator (journey 31's showExplorer)
        `const files = await until(() => document.querySelector(\`[aria-label="\${translate(locale, 'navigator.mode.label')}"] ` +
        `button:nth-of-type(2)\`), 10000); ` +
        `if (!files) return 'no Files mode'; files.click(); ` +
        `const label = translate(locale, 'explorer.migration.review.other').split('(')[0].trim(); ` +
        `const review = await until(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(label)), ` +
        `15000); ` +
        `if (!review) return 'no Review the difference; the window says: ' + document.body.innerText.replace(/\\s+/g, ' ').slice(0, ` +
        `400); ` +
        `review.click(); return 'ran';`,
    ),
    marker: present('[data-migration-preview]'),
  },

  // the close guards only ask: Cancel (Escape) keeps every file as it is
  { surface: 'editor.st', state: 'modified', launch: 'unsaved', open: 'src/main.st', script: page(`${typeInEditor('\n')} return 'ran';`) },
  {
    surface: 'dialog.unsaved',
    state: 'one file',
    launch: 'unsaved',
    // main.st modified (by the route before, or here when that route is not in the run), then its tab's close button
    open: 'src/main.st',
    script: page(
      `const { useIDEStore } = await import('/src/store/useIDEStore.ts'); ` +
        `if (![...useIDEStore.getState().loadedFiles.values()].some((file) => file.isModified)) { ${typeInEditor('\n')} } ` +
        `const tab = [...document.querySelectorAll('[id^="editor-tab-"]')].find((t) => t.textContent.includes('main.st')); ` +
        `const close = tab?.parentElement?.querySelector('button:not([role="tab"])'); if (!close) return 'no close button'; ` +
        `close.click(); return 'ran';`,
    ),
    marker: present('[role="alertdialog"] [data-unsaved-changes-dialog]'),
    after: escapeDialog,
  },
  {
    surface: 'dialog.unsaved',
    state: 'many files',
    launch: 'unsaved',
    open: 'src/main.il',
    script: page(
      `${typeInEditor('\n')} const { useIDEStore } = await import('/src/store/useIDEStore.ts'); ` +
        `const dirty = await until(() => [...useIDEStore.getState().loadedFiles.values()].filter((file) => file.isModified).length >= ` +
        `2, 10000); ` +
        // the guard asks only while files are modified; with none it would close the project, so it is not asked then
        `if (!dirty) return 'fewer than two modified files: the guard would not ask'; ` +
        `return run('file.closeProject');`,
    ),
    marker: `document.querySelectorAll('[role="alertdialog"] [data-unsaved-changes-dialog] li').length >= 2`,
    after: escapeDialog,
  },

  // the fixture in the native simulator: running, then paused
  // the run pictured running shows the project settings, not an editor whose online values move
  {
    surface: 'shell.commandBar',
    state: 'running',
    launch: 'simulation',
    script: withSession(`return run('project.settings');`),
  },
  { surface: 'shell.status', state: 'running', launch: 'simulation', script: SESSION },
  // the settings tab of the running picture stays in front of an open file: its tab is clicked
  {
    surface: 'editor.ld',
    state: 'online values',
    launch: 'simulation',
    open: 'src/main.ld.json',
    script: withSession(
      `const tab = await until(() => [...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.trim() === 'main.ld'), ` +
        `5000); if (!tab) return 'the main.ld tab is missing'; tab.click(); return await (${STEADY_PAUSE});`,
    ),
  },
  {
    surface: 'plant.faceplate',
    state: 'live',
    launch: 'simulation',
    script: withSession(
      `const { useIDEStore } = await import('/src/store/useIDEStore.ts'); const ide = useIDEStore.getState(); ` +
        `if (ide.isConsoleCollapsed) ide.toggleConsole(); ide.setActiveConsoleTab('watch'); return 'ran';`,
    ),
    marker: present('[data-faceplate]'),
  },
  // with the Watch in front, which says that the simulation is paused; with Output it is the picture of the online values (XR-03)
  {
    surface: 'shell.commandBar',
    state: 'paused',
    launch: 'simulation',
    script: withSession(
      `const { useIDEStore } = await import('/src/store/useIDEStore.ts'); const ide = useIDEStore.getState(); ` +
        `if (ide.isConsoleCollapsed) ide.toggleConsole(); ide.setActiveConsoleTab('watch'); return await (${STEADY_PAUSE});`,
    ),
  },

  // the plant lesson of journey 52 in the native simulator, then its grade (learn.check runs the lesson's tests in it)
  {
    surface: 'plant.live',
    state: 'live',
    launch: 'lesson',
    script: page(`const s = await (${SIMULATE}); if (s !== 'ran') return s; return run('view.plant');`),
  },
  {
    surface: 'learn.result',
    state: 'failed',
    launch: 'lesson',
    script: page(
      `const s = await (${simulatorCommand('debug.stop')}); void s; ` +
        `const check = await until(() => { const b = document.querySelector('[data-learn-check]'); return b && !b.disabled ? b : null; ` +
        `}, 20000); ` +
        `if (!check) return 'Check is not enabled'; check.click(); return 'ran';`,
    ),
    // the grade shows 'not-run' until the check answers
    marker: present('[data-learn-grade]:not([data-learn-grade="not-run"])'),
    wait: 120_000,
    stateOf:
      `(() => { const g = document.querySelector('[data-learn-grade]')?.getAttribute('data-learn-grade'); ` +
      `return g === 'passed' || g === 'failed' ? g : 'grade unavailable'; })()`,
  },
  // the verdict of the check names where it ran: the simulation
  { surface: 'shell.boundaryBadge', state: 'simulation', launch: 'lesson', marker: present('[data-boundary-badge="simulation"]') },
  // the check leaves its recorded run (the lab of journey 52); the Replay side of the plant document's Live and Replay switch shows it
  {
    surface: 'learn.lab',
    state: 'replay',
    launch: 'lesson',
    script: page(
      `const { translate } = await import('/src/i18n/translate.ts'); ` +
        `const label = translate(document.documentElement.lang.startsWith('es') ? 'es' : 'en', 'studio.plant.replay'); ` +
        `if (document.querySelector('[data-plant-replay]')) return 'ran'; ` +
        `const replay = await until(() => [...document.querySelectorAll('[data-plant-document] button')]` +
        `.find((b) => b.textContent.trim() === label), 15000); if (!replay) return 'no Replay switch'; replay.click(); return 'ran';`,
    ),
    marker: present('[data-plant-replay]'),
  },
];

/** Surfaces left unreached on purpose, with the reason. */
export const UNREACHED: Record<string, string> = {
  'installer.dmg': 'taken on the installers in UXV-009 (Windows and macOS)',
  'installer.nsis': 'taken on the installers in UXV-009 (Windows and macOS)',
  'dialog.serialPort':
    'shown only when navigator.serial.requestPort asks the main process for the real serial ports of the host (journeys 42 and 72); ' +
    'there is no mock bridge, and the capture touches no serial device',
  'editor.controller':
    'no product path shows it: the inspector opens it only with a connection and controllerInfo, and setControllerInfo has no caller',
  'shell.toast': 'no product code shows a Toast (src/ui/Toast.tsx is drawn only by the component gallery)',
};
/** Surfaces shown by others: recorded in the notes of the run instead of the unreached list. */
export const COVERED: Record<string, string> = {
  'dialog.modal': 'dialog.modal is covered by its instances: the alert and confirm dialogs of dialog.deploy and dialog.unsaved use it',
};
/** Why a state of screens.md is not produced, for the states no route reaches. */
export function stateReason(surface: string, state: string): string {
  if (/hardware|\bboard\b|firmware/i.test(state)) return 'needs a board, which a capture never touches (AGENTS.md rule 8)';
  if (/forced|force/i.test(state)) return 'forcing a value is not routed yet (the native simulator would allow it)';
  if (/breakpoint|stopped at/i.test(state)) return 'a breakpoint in the native simulator is not routed yet';
  if (/^(hidden|empty)$/.test(state) && /notifications|updateNotice|recovery/.test(surface)) return 'draws nothing';
  if (surface === 'shell.updateNotice' && state === 'error') return 'an answer that could not be had shows nothing (REL-021)';
  return 'not routed yet';
}
