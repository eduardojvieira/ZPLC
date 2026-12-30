/**
 * XR-02, the editor share of the states the owner named on 2026-12-06: Problems with errors, the test results passed and failed, the
 * Tests activity with a failure, the Watch with live and forced values, the status line with a force, Structured Text with an error
 * while typing and with online values, FBD with online values, a breakpoint in ST and one in Ladder, Search with results and with
 * none, the Assistant with no provider and with an error, and the deploy question confirming and failed.
 *
 * The rules of routes.ts hold (AGENTS.md rule 8): a program runs only in the native POSIX simulator, a force is set only after the
 * status line says the run is that simulation and is released after the picture, the tests run with the buttons of the Tests view
 * (the native simulator of the workspace tests), the deploy question is asked for a made-up device through the dialog host of
 * journey 44 and answered No, and the Assistant points at a closed port of 127.0.0.1 with no key: no model is asked.
 */
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { translate } from '../../src/i18n/translate';
import { page, reveal, SESSION, shownAt, simulatorCommand, STEADY_PAUSE, type Route } from './routes';

const js = JSON.stringify;
const FIXTURE = join(import.meta.dir, 'fixtures', 'editor-states');

/** The project the simulation launch opens: a sibling of the shared fixture. */
export const statesProject = (project: string): string => join(dirname(project), 'blinky-states');

/**
 * The project of the simulation launch: the shared Blinky fixture (its Ladder task, its scene, its test that passes) with a Structured
 * Text task and an FBD task whose values are fixed after the first scan (fixtures/editor-states), and a test that fails.
 */
export function writeStatesFixture(project: string): string {
  const states = statesProject(project);
  cpSync(project, states, { recursive: true });
  cpSync(FIXTURE, states, { recursive: true });
  const config = JSON.parse(readFileSync(join(states, 'zplc.json'), 'utf8')) as { tasks: Array<Record<string, unknown>> };
  config.tasks.push(
    { name: 'TankTask', trigger: 'cyclic', interval_ms: 50, priority: 2, programs: ['tank.st'] },
    { name: 'MixerTask', trigger: 'cyclic', interval_ms: 50, priority: 3, programs: ['mixer.fbd'] },
  );
  writeFileSync(join(states, 'zplc.json'), `${JSON.stringify(config, null, 2)}\n`);
  return states;
}

/** A text of the catalogue in both languages, picked in the page by the language of the capture (a marker is one expression). */
const word = (key: string, values?: Record<string, string>) =>
  `(document.documentElement.lang.startsWith('es') ? ${js(translate('es', key, values))} : ${js(translate('en', key, values))})`;
/** The start of a text of the catalogue, up to its first placeholder. */
const opening = (key: string) => {
  const cut = (locale: 'en' | 'es') => translate(locale, key).split('{')[0]!.trim();
  return `(document.documentElement.lang.startsWith('es') ? ${js(cut('es'))} : ${js(cut('en'))})`;
};
/** The element is there and can be seen (shownAt of routes.ts). */
const shown = (selector: string, onTop = true) => shownAt(`document.querySelector(${js(selector)})`, onTop);

/** The session of the simulation launch, started by the route (F-066) and running: a pause before it is resumed. */
const RUNNING = page(
  `const { getCommandState } = await import('/src/commands/bus.ts'); const started = await (${SESSION}); ` +
    `if (started !== 'ran') return started; ` +
    `if (getCommandState().vmState === 'paused') { const resumed = await run('debug.run'); if (resumed !== 'ran') return resumed; } ` +
    `return (await until(() => getCommandState().vmState === 'running', 10000)) ? 'ran' : 'the simulation is not running';`,
);
const withRunning = (rest: string) => page(`const running = await (${RUNNING}); if (running !== 'ran') return running; ${rest}`);
/** No session: the workspace tests take the native simulator for themselves. */
const STOPPED =
  `const { getCommandState } = await import('/src/commands/bus.ts'); ` +
  `if (['running', 'paused'].includes(getCommandState().vmState)) { await (${simulatorCommand('debug.stop')}); ` +
  `if (!(await until(() => !['running', 'paused'].includes(getCommandState().vmState), 10000))) return 'the simulation did not stop'; } `;
/** A tab of the results panel, opened. */
const panel = (tab: string) =>
  `const { useIDEStore } = await import('/src/store/useIDEStore.ts'); { const ide = useIDEStore.getState(); ` +
  `if (ide.isConsoleCollapsed) ide.toggleConsole(); ide.setActiveConsoleTab(${js(tab)}); } `;

/**
 * The variables of the Tank program in the Watch table (named as the debug map names them), each with its first value (a new row shows
 * "..." until then), scrolled into view below the Live I/O of the tab.
 */
const WATCHED = ['Setpoint', 'Level', 'HighAlarm'];
const WATCH =
  `${panel('watch')} for (const path of ${js(WATCHED)}) ` +
  `if (![...useIDEStore.getState().debug.watchVariables].includes(path)) useIDEStore.getState().addWatchVariable(path); ` +
  `const row = (name) => [...document.querySelectorAll('tbody tr')].find((r) => r.firstElementChild?.textContent === name); ` +
  `if (!(await until(() => ${js(WATCHED)}.every((name) => { const v = row(name)?.children[1]?.innerText.trim(); ` +
  `return v && v !== '...'; }), 15000))) return 'the watched variables never showed a value'; ` +
  `${reveal(`row('HighAlarm')`, 'end')} `;
/** The Force box of Setpoint, by its name in the language of the capture ("Force Setpoint", "Forzar Setpoint"). */
const FORCE_INPUT = `('input[aria-label="' + ${word('workbench.watch.forcePath', { path: 'Setpoint' })} + '"]')`;
const FORCE_BOX = `document.querySelector(${FORCE_INPUT})`;
/** The Force box of the Watch row, as journey 68 ticks it: only while the status line names the native simulation. */
const FORCE =
  `if (!document.querySelector('[data-connection="simulation-native"]')) return 'refused: a force only in the native simulation'; ` +
  `const box = await until(() => ${FORCE_BOX}, 10000); if (!box) return 'no Force box for Setpoint'; if (!box.checked) box.click(); ` +
  `return (await until(() => ${FORCE_BOX}?.checked, 10000)) ? 'ran' : 'the force was not set';`;
const RELEASE = page(
  `const box = ${FORCE_BOX}; if (box?.checked) box.click(); await until(() => !${FORCE_BOX}?.checked, 10000); ` +
    `const { useIDEStore } = await import('/src/store/useIDEStore.ts'); ` +
    `for (const path of ${js(WATCHED)}) useIDEStore.getState().removeWatchVariable(path);`,
);

/**
 * The pause of routes.ts in the off phase of the blinker: the Live I/O of the Watch tab is then the same picture each run; the rows of
 * the Watch table are scrolled into view below it.
 */
const STEADY =
  `const steady = await (${STEADY_PAUSE}); if (steady !== 'ran') return steady; ` +
  `${reveal(`[...document.querySelectorAll('tbody tr')].find((r) => r.firstElementChild?.textContent === 'HighAlarm')`, 'end')} ` +
  `return 'ran';`;
/** The Force box ticked, then the steady pause. */
const FORCED = `const forced = await (async () => { ${FORCE} })(); if (forced !== 'ran') return forced; ${STEADY}`;
/**
 * A breakpoint as the native runtime takes one: only for a program of one task, and only before the session starts (journey 69). Any
 * session is stopped, the project built, the breakpoint set, and Run pressed through the guard: the status line must then name the
 * native simulation (or the run is stopped), and execution stops at the breakpoint on the first scan, so its values are the first ones.
 */
const fromBreakpoint = (arm: string) =>
  page(
    `${STOPPED} const compiled = await run('build.compile'); if (compiled !== 'ran') return compiled; ` +
      `if (!(await until(() => getCommandState().compiled, 15000))) return 'the build did not finish'; ${arm} ` +
      `await new Promise((r) => setTimeout(r, 300)); const ran = await run('debug.run'); if (ran !== 'ran') return ran; ` +
      `if (!(await until(() => document.querySelector('[data-connection="simulation-native"]'), 12000))) { ` +
      `await run('debug.stop'); return 'the run is not the native simulation'; } ` +
      `return (await until(() => getCommandState().vmState === 'paused', 10000)) ? 'ran' : 'execution did not stop at the breakpoint';`,
  );
const STOP = simulatorCommand('debug.stop');
/**
 * The line of the breakpoint in the lesson's program: its first assignment at the left margin, a statement of the program body that
 * runs on every scan. An indented one sits in a branch (IF Stop THEN) that the first scan never takes, so execution never stopped.
 */
export const breakpointLine = (content: string): number => content.split('\n').findIndex((l) => /^[A-Za-z_]\w*\s*:=/.test(l)) + 1;
/** The open file of the lesson's program, from the store. */
const LESSON_FILE =
  `const { useIDEStore } = await import('/src/store/useIDEStore.ts'); ` +
  `const file = [...useIDEStore.getState().loadedFiles.values()].find((f) => f.path === 'src/MotorPlant.st'); ` +
  `if (!file) return 'MotorPlant.st is not open'; `;

/** The tests of the fixture, run with a button of the Tests view; the marker waits for the verdict (a page script has 30 s). */
const runTests = (button: string) =>
  page(
    `${STOPPED} const opened = await run('view.tests'); if (opened !== 'ran') return opened; ` +
      `const go = await until(() => { const b = document.querySelector(${js(button)}); return b && !b.disabled ? b : null; }, 20000); ` +
      `if (!go) return 'the Run button of the Tests view is not enabled'; go.click(); return 'ran';`,
  );
const RUN_ONE = (['en', 'es'] as const)
  .map((locale) => `[data-tests-view] button[aria-label=${js(translate(locale, 'u2Tests.runOne', { id: 'BlinkyVisual' }))}]`)
  .join(', ');
const RUN_ALL = '[data-tests-view] [data-command="build.runAllTests"]';
/** The row of the failing scenario in the Tests view, with its failed verdict, on screen. */
const FAILED_ROW =
  `[...document.querySelectorAll('[data-tests-view] [data-test-row]')].some((row) => ` +
  `row.getAttribute('data-test-row').endsWith('blinky-stays-off.scenario.json') && ` +
  `row.textContent.includes(${word('u2Tests.status.failed')}) && row.getBoundingClientRect().height > 0)`;

/** An undeclared variable typed in main.st, below its last statement (on screen), not saved: the live check of the editor reports it. */
const TYPE_ERROR = page(
  `const { monacoEditor } = await import('/src/components/monacoRuntime.ts'); ` +
    `const editor = await until(() => monacoEditor.getEditors().find((e) => e.getModel()?.uri.path.endsWith('main.st')), 10000); ` +
    `if (!editor) return 'no editor of main.st'; const model = editor.getModel(); ` +
    `if (!model.getValue().includes('UndeclaredValve')) { const lines = model.getLinesContent(); ` +
    `const at = lines.findIndex((line) => line.trim() === 'LED_Output := LedState;'); ` +
    `if (at < 0) return 'main.st has no LED_Output line'; ` +
    `model.pushEditOperations([], [{ range: { startLineNumber: at + 2, startColumn: 1, endLineNumber: at + 2, endColumn: 1 }, ` +
    `text: 'UndeclaredValve := TRUE;\\n' }], () => null); editor.revealLineInCenter(at + 2); } ` +
    `return (await until(() => monacoEditor.getModelMarkers({ resource: model.uri }).length > 0, 20000)) ? 'ran' : ` +
    `'the live check reported nothing';`,
);

/** The deploy question of journey 44 for a made-up device; nothing is sent, and Escape answers it No (the after of each route). */
const facts = (draft: number) =>
  `{ project: { name: 'Blinky', board: 'STM32F746G Discovery', boardProfile: 'stm32f746g_disco/stm32f746xx', ` +
  `abi: { major: 1, minor: 0, draft: ${draft} }, sha256: 'a1b2c3d4e5f6a7b8c9d0', byteLength: 512, taskCount: 1 }, ` +
  `device: { board: 'stm32f746g_disco', boardProfile: 'stm32f746g_disco/stm32f746xx', zplcVersion: '1.0.0', zephyrVersion: '4.0.0', ` +
  `abi: { major: 1, minor: 0 }, draft: 6, maxArtifactBytes: 4096, maxTasks: 4 }, held: null, declaredSafe: [], transfer: 'framed' }`;
const ESCAPE_DIALOG = page(
  `for (let i = 0; i < 3 && document.querySelector('[role="dialog"], [role="alertdialog"]'); i++) { ` +
    `document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); ` +
    `await new Promise((r) => setTimeout(r, 200)); } ` +
    `if (window.__uxvDeployAnswer !== undefined && window.__uxvDeployAnswer !== false) throw new Error('the deploy question was not ` +
    `answered No');`,
);

/** Types the query of the Search view as a person does: the value of its field and the input event React listens to. */
const search = (query: string) =>
  page(
    `const opened = await run('view.showSearch'); if (opened !== 'ran') return opened; ` +
      `const field = await until(() => document.querySelector('#project-search'), 10000); if (!field) return 'no search field'; ` +
      `Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, ${js(query)}); ` +
      `field.dispatchEvent(new Event('input', { bubbles: true })); return 'ran';`,
  );

/** A closed port of 127.0.0.1: a loopback endpoint needs no key, and a request to it fails at once (no model, no network). */
const LOOPBACK = { enabled: true, endpoint: 'http://127.0.0.1:9/v1', model: 'scripted-local' };
const ASSISTANT = (['en', 'es'] as const).map((locale) => `[role="region"][aria-label=${js(translate(locale, 'assistant.region'))}]`);
/** The answer of a request in the Assistant (AgentTab.tsx): the section under its status line. */
const ANSWER = ASSISTANT.map((region) => `${region} section section[class*="border-t"]`).join(', ');
const SHOW_ASSISTANT =
  `const { useSecondaryView, useAssistantProvider } = await import('/src/shell/useSelection.ts'); ` +
  `const { useShellLayout } = await import('/src/store/useShellLayout.ts'); ` +
  `const { shellDensity } = await import('/src/shell/shellDensity.ts'); ` +
  `const compact = shellDensity(window.innerWidth) === 'compact'; useSecondaryView.getState().show('assistant'); ` +
  `useShellLayout.getState().setSecondaryInPrimary(compact); ` +
  `if (compact) useShellLayout.getState().setPrimaryVisible(true); else useShellLayout.getState().setSecondaryVisible(true); `;

/** The routes of this share, in the order they run in their launch; each starts what it needs itself. */
export const EDITOR_ROUTES: Route[] = [
  // the Watch table of journey 68 with the values of the Tank program, which stand still after the first scan
  {
    surface: 'results.watch',
    state: 'live values',
    launch: 'simulation',
    script: withRunning(`${WATCH} ${STEADY}`),
    // the smallest window has room for one row under the sticky head: the last one, HighAlarm. It is judged by its Force box, as the
    // forced state is: the row itself passes the edge of the window by a part of a pixel
    marker:
      `${shown('[role="tabpanel"][aria-labelledby="console-tab-watch"]')} && [...document.querySelectorAll('tbody tr')]` +
      `.some((r) => ['Level 84', 'HighAlarm TRUE'].includes(r.firstElementChild?.textContent + ' ' + r.children[1]?.innerText.trim()) && ` +
      `${shownAt("r.querySelector('input')")})`,
    after: RELEASE,
  },
  {
    surface: 'results.watch',
    state: 'forced',
    launch: 'simulation',
    // the marker judges the box of the first row, which the scroll to the last one can leave under the sticky head: reveal its row
    script: withRunning(
      `const forced = await (async () => { ${WATCH} ${FORCED} })(); if (forced !== 'ran') return forced; ` +
        // in the smallest window the middle of the list is under its sticky head
        `${reveal(`${FORCE_BOX}?.closest('tr')`, 'center')} ` +
        `if (!${shownAt(FORCE_BOX)}) { ${reveal(`${FORCE_BOX}?.closest('tr')`, 'end')} } return 'ran';`,
    ),
    marker: `${FORCE_BOX}?.checked === true && ${shownAt(FORCE_BOX)}`,
    after: RELEASE,
  },
  // the force of the Watch row, in the status line
  {
    surface: 'shell.status',
    state: 'forced values',
    launch: 'simulation',
    script: withRunning(`${WATCH} ${FORCED}`),
    marker:
      `(() => { const banner = document.querySelector('[data-status-line]')?.closest('section')?.querySelector('.border-l-2'); ` +
      `return Boolean(${FORCE_BOX}?.checked && banner && banner.getBoundingClientRect().height > 0); })()`,
    after: RELEASE,
  },
  // the value of each line at its end, while the Tank program runs
  {
    surface: 'editor.st',
    state: 'online values',
    launch: 'simulation',
    open: 'src/tank.st',
    script: withRunning(STEADY),
    marker:
      `[...document.querySelectorAll('.inline-debug-value, .inline-debug-value-true, .inline-debug-value-false')]` +
      `.some((e) => e.textContent.includes('Level=84') && e.getBoundingClientRect().height > 0)`,
  },
  // the program of the plant lesson (one task): a dot on its first statement, as a click in the gutter sets it; execution stops there
  {
    surface: 'editor.st',
    state: 'breakpoint',
    launch: 'lesson',
    open: 'src/MotorPlant.st',
    // the run brings the plant tab forward where the editor area has one group (1024x768): the program's tab is chosen again
    script: page(
      `const stopped = await (${fromBreakpoint(
        `${LESSON_FILE} const line = (${breakpointLine.toString()})(file.content); ` +
          `if (line < 1) return 'MotorPlant.st has no statement'; useIDEStore.getState().clearBreakpoints(file.id); ` +
          `useIDEStore.getState().toggleBreakpoint(file.id, line);`,
      )}); if (stopped !== 'ran') return stopped; ` +
        `[...document.querySelectorAll('[role="tab"]')].find((t) => t.textContent.includes('MotorPlant.st'))?.click(); ` +
        `return (await until(() => ${shown('.monaco-editor .current-line-highlight', false)}, 10000)) ? 'ran' : 'the paused line is not ` +
        `shown';`,
    ),
    marker: `${shown('.monaco-editor .current-line-highlight', false)} && ${shown('.monaco-editor [class*="breakpoint-glyph"]')}`,
    after: page(`await (${STOP}); ${LESSON_FILE} useIDEStore.getState().clearBreakpoints(file.id);`),
  },
  // Blinky (one task) on the shared workbench: the breakpoint button of its first rung; execution stops at the rung
  {
    surface: 'editor.ld',
    state: 'breakpoint',
    open: 'src/main.ld.json',
    script: fromBreakpoint(
      `const dot = await until(() => { const b = document.querySelector('[data-breakpoint-rung]'); return b && !b.disabled ? b : null; ` +
        `}, 10000); if (!dot) return 'no breakpoint button on the first rung'; ` +
        `if (dot.getAttribute('aria-pressed') !== 'true') dot.click();`,
    ),
    marker: `${shown('[data-breakpoint-rung][aria-pressed="true"]')} && Boolean(document.querySelector('[data-ld-rung-id].ring-2'))`,
    after: page(`await (${STOP}); for (const b of document.querySelectorAll('[data-breakpoint-rung][aria-pressed="true"]')) b.click();`),
  },
  // the values on the wires of the Mixer program: they stand still, so they show where the capture hides moving values
  {
    surface: 'editor.fbd',
    state: 'online values',
    launch: 'simulation',
    open: 'src/mixer.fbd.json',
    script: withRunning(
      `let s = document.getElementById('uxv-fixed-values'); if (!s) { s = document.createElement('style'); s.id = 'uxv-fixed-values'; ` +
        `document.head.append(s); } s.textContent = '.react-flow [data-signal="value"] text, .react-flow text[data-signal="value"] ' + ` +
        `'{ visibility: visible !important; }'; ` +
        `if (!(await until(() => document.querySelector('.react-flow [data-signal]'), 15000))) return 'no value on the diagram'; ${STEADY}`,
    ),
    marker: shown('.react-flow [data-signal]', false),
    after: page(`document.getElementById('uxv-fixed-values')?.remove();`),
  },
  // the test that passes, run alone from its row; then every test, one of which fails
  {
    surface: 'results.tests',
    state: 'passed',
    launch: 'simulation',
    script: page(`const ran = await (${runTests(RUN_ONE)}); if (ran !== 'ran') return ran; ${panel('tests')} return 'ran';`),
    marker: shown('[role="tabpanel"][aria-labelledby="console-tab-tests"] [data-test-verdict][data-verdict="passed"]'),
    wait: 120_000,
  },
  {
    surface: 'results.tests',
    state: 'failed',
    launch: 'simulation',
    script: page(
      `if (!document.querySelector('[data-test-verdict][data-verdict="failed"]')) { ` +
        `const ran = await (${runTests(RUN_ALL)}); if (ran !== 'ran') return ran; } ${panel('tests')} return 'ran';`,
    ),
    marker: shown('[role="tabpanel"][aria-labelledby="console-tab-tests"] [data-test-verdict][data-verdict="failed"]'),
    wait: 120_000,
  },
  {
    surface: 'activity.tests',
    state: 'failed',
    launch: 'simulation',
    // after the failed Test results (the run opens that tab): the verdicts are there, so the Tests activity is shown with the results
    // panel closed, which would otherwise hold the same picture (XR-03)
    script: page(
      `if (!${FAILED_ROW}) { const ran = await (${runTests(RUN_ALL)}); if (ran !== 'ran') return ran; } ` +
        `const opened = await run('view.tests'); if (opened !== 'ran') return opened; ` +
        `const { useIDEStore } = await import('/src/store/useIDEStore.ts'); const ide = useIDEStore.getState(); ` +
        `if (!ide.isConsoleCollapsed) ide.toggleConsole(); return 'ran';`,
    ),
    marker: `${FAILED_ROW} && !document.querySelector('[role="tabpanel"][aria-labelledby="console-tab-tests"]')`,
    wait: 120_000,
  },
  // a request to the scripted local provider, a closed loopback port: the Assistant says the provider could not be reached
  {
    surface: 'secondary.assistant',
    state: 'error',
    launch: 'simulation',
    script: page(
      `const ai = window.electronAPI?.aiProvider; if (!ai) return 'no provider bridge'; await ai.saveConfig(${js(LOOPBACK)}); ` +
        `${SHOW_ASSISTANT} await useAssistantProvider.getState().refresh(); ` +
        `const prompt = await until(() => ` +
        `document.querySelector(${js(ASSISTANT.map((region) => `${region} textarea`).join(', '))}), 15000); ` +
        `if (!prompt) return 'the Assistant has no prompt field'; ` +
        `Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(prompt, 'Why is HighAlarm on?'); ` +
        `prompt.dispatchEvent(new Event('input', { bubbles: true })); ` +
        `const send = await until(() => [...document.querySelectorAll('button')].find((b) => ` +
        `b.textContent.trim() === ${word('console.sendRequest')} && !b.disabled), 15000); ` +
        `if (!send) return 'Send is not enabled'; send.click(); ` +
        `const answer = await until(() => document.querySelector(${js(ANSWER)}), 20000); ` +
        `if (!answer) return 'the request got no answer'; ` +
        `${reveal('answer')} return 'ran';`,
    ),
    // the answer of the request, which says the provider could not be reached, in the window
    marker:
      `(() => { const answer = document.querySelector(${js(ANSWER)}); if (!answer) return false; ` +
      `const b = answer.getBoundingClientRect(); ` +
      `return b.height > 0 && b.top >= 0 && b.bottom <= innerHeight; })()`,
    after: page(
      `await window.electronAPI?.aiProvider?.saveConfig({ ...${js(LOOPBACK)}, enabled: false }); ` +
        `const { useAssistantProvider } = await import('/src/shell/useSelection.ts'); await useAssistantProvider.getState().refresh();`,
    ),
  },

  // an undeclared variable typed in main.st: its squiggle, then the live diagnostics of Problems (no build, no save)
  {
    surface: 'editor.st',
    state: 'errors while typing',
    launch: 'unsaved',
    open: 'src/main.st',
    script: TYPE_ERROR,
    marker: shown('.monaco-editor .squiggly-error', false),
  },
  {
    surface: 'results.problems',
    state: 'errors',
    launch: 'unsaved',
    open: 'src/main.st',
    script: page(`const typed = await (${TYPE_ERROR}); if (typed !== 'ran') return typed; ${panel('problems')} return 'ran';`),
    marker:
      `[...document.querySelectorAll('[role="tabpanel"][aria-labelledby="console-tab-problems"] section')].some((s) => ` +
      `s.getAttribute('aria-label') === ${word('console.liveStructuredTextDiagnostics')} && s.textContent.includes('UndeclaredValve') && ` +
      `s.getBoundingClientRect().height > 0)`,
  },

  // a word of the fixture, then one that is nowhere
  { surface: 'activity.search', state: 'results', script: search('LED_Output'), marker: shown('[data-search-view] [data-search-summary]') },
  {
    surface: 'activity.search',
    state: 'no result',
    script: search('NoSuchSignal'),
    marker:
      `[...document.querySelectorAll('[data-search-view] p')].some((p) => ` +
      `p.textContent.startsWith(${opening('search.noneSearched')}) && p.getBoundingClientRect().height > 0)`,
  },
  // no provider is configured: the command opens Preferences at the section where one is (SHL-011)
  {
    surface: 'secondary.assistant',
    state: 'no provider',
    script: page(
      `const status = await window.electronAPI?.aiProvider?.getStatus(); ` +
        `if (status && status.configured === true && status.enabled === true) return 'a provider is configured'; ` +
        // the picture of the "normal" state before it said one is; the store is told the truth again
        `const { useAssistantProvider } = await import('/src/shell/useSelection.ts'); ` +
        `useAssistantProvider.setState({ available: false }); ` +
        `return run('view.agent');`,
    ),
    marker: shown('[data-preferences-document] #assistant'),
  },
  // the board runs: the question offers Stop program and deploy; a device that refuses the program: the dialog says why
  {
    surface: 'dialog.deploy',
    state: 'confirming',
    script: page(
      `const { confirmDeploy } = await import('/src/components/deployConfirm.tsx'); window.__uxvDeployAnswer = 'asking'; ` +
        `confirmDeploy({ facts: ${facts(6)} }, true).then((answer) => { window.__uxvDeployAnswer = answer; }); return 'ran';`,
    ),
    marker:
      `${shown('[role="alertdialog"] [data-deploy-dialog]')} && [...document.querySelectorAll('[role="alertdialog"] button')]` +
      `.some((b) => b.textContent.trim() === ${word('deploy.action.stopAndDeploy')})`,
    after: ESCAPE_DIALOG,
  },
  {
    surface: 'dialog.deploy',
    state: 'failed',
    script: page(
      `const { showDeployRefusal } = await import('/src/components/deployConfirm.tsx'); ` +
        `const { draftMismatchMessage } = await import('/src/runtime/draftCounter.ts'); ` +
        `const { t } = await import('/src/i18n/index.ts'); ` +
        `const { DeviceAdmissionError } = await import('/src/runtime/deviceHandshake.ts'); window.__uxvDeployAnswer = 'asking'; ` +
        `const { deployRefusalText } = await import('/src/runtime/refusalText.ts'); ` +
        `const refusal = new DeviceAdmissionError('ZPLC_DEVICE_BYTECODE_ABI_MISMATCH', draftMismatchMessage(5, 6)); ` +
        `showDeployRefusal(${facts(5)}, deployRefusalText(refusal, t)).then((answer) => { window.__uxvDeployAnswer = answer; }); ` +
        `return 'ran';`,
    ),
    marker: shown('[role="alertdialog"] [data-deploy-dialog] > [role="alert"]'),
    after: ESCAPE_DIALOG,
  },
];
