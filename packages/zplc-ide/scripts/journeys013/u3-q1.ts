import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { assert, MONACO_MODULE, packageRoot } from '../run-desktop-smoke';
import type { App } from '../journeyApp';
import { pressMod } from '../journeyKeys';
import type { Journey } from '../journeys';

const LESSON = LESSON_INDEX.course.paths!.find(({ id }) => id === 'plant-st')!.lessons[0]!;
const ENTRY = LESSON_INDEX.lessons.find(({ id }) => id === LESSON)!;
const GUIDE = '[data-sidebar-kind="secondary"]';
const ACTIVITY = `[...document.querySelectorAll('[role="region"]')].find((r) => r.querySelector('[data-plant-signal-list]'))`;
const INSPECTOR = 'aside.ledger-inspector';

/** What has the focus, in words a finding can quote: element, role, name, data markers and the region around it. */
const FOCUS =
  `(() => { const el = document.activeElement; if (!el || el === document.body) return 'the page body'; ` +
  `const data = [...el.getAttributeNames()].filter((n) => n.startsWith('data-')).join(' '); ` +
  `const name = (el.getAttribute('aria-label') ?? el.labels?.[0]?.textContent ?? el.textContent ?? '').trim().slice(0, 40); ` +
  `const region = el.closest('[role="region"], [role="toolbar"], aside, main, nav, [role="dialog"]'); ` +
  `return [el.tagName.toLowerCase(), el.getAttribute('role') ?? '', JSON.stringify(name), data, ` +
  `region ? 'in ' + (region.getAttribute('aria-label') ?? region.tagName.toLowerCase()) : ''].filter(Boolean).join(' '); })()`;
/** One stop of a Tab walk, short: the element and its name. */
const STOP =
  `(() => { const el = document.activeElement; if (!el || el === document.body) return 'body'; ` +
  `if (el.closest('.monaco-editor')) return 'code editor'; ` +
  `return el.tagName.toLowerCase() + '"' + (el.getAttribute('aria-label') ?? el.labels?.[0]?.textContent ?? el.textContent ?? ` +
  `'').trim().slice(0, 24) + '"'; })()`;
const IN_EDITOR = `Boolean(document.activeElement?.closest('.monaco-editor'))`;

/** Counts every pointer event the page receives; a keyboard activation fires click but never pointerdown or mousedown. */
const POINTER_COUNTER =
  `(() => { if (window.__q1Pointer) return; window.__q1Pointer = { count: 0, kinds: [] }; ` +
  `for (const kind of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'contextmenu', 'wheel', 'dblclick']) ` +
  `window.addEventListener(kind, () => { window.__q1Pointer.count += 1; window.__q1Pointer.kinds.push(kind); }, true); })()`;

/** A step the keyboard could not reach: a product defect, recorded with the key tried and what had the focus. */
class KeyboardGap extends Error {}

const focusIs = (app: App, test: string) =>
  app.eval<boolean>(`(() => { const el = document.activeElement; return Boolean(el && (${test})); })()`);
const exists = (app: App, expression: string) => app.eval<boolean>(`Boolean(${expression})`);

/**
 * Presses Tab (or Shift+Tab) until the focused element passes `test`, at most `limit` presses. Tab inside the code editor would type
 * an indent there, so reaching the editor on the way stops the walk as a gap (Ctrl+M is not used: the plan forbids it).
 */
async function tabTo(app: App, what: string, test: string, options: { back?: boolean; limit?: number; through?: boolean } = {}) {
  const key = options.back ? 'Shift+Tab' : 'Tab';
  const limit = options.limit ?? 120;
  const path: string[] = [];
  for (let presses = 0; presses <= limit; presses++) {
    if (await focusIs(app, test)) return presses;
    path.push(await app.eval<string>(STOP));
    if (presses > 0 && !options.through && (await app.eval<boolean>(IN_EDITOR)))
      throw new KeyboardGap(`${what}: ${key} entered the code editor after ${presses} presses; stops: ${path.join(' > ')}`);
    await app.press(key);
  }
  throw new KeyboardGap(`${what}: not reached with ${limit} presses of ${key}; last stops: ${path.slice(-12).join(' > ')}`);
}

const inCommandBar = `el.closest('[data-command-bar]')`;
/** The presses of Ctrl+Alt+C that left the focus where it was, for the journey's findings. */
const barMisses: string[] = [];

/** From the command bar (Ctrl+Alt+C), backward and then forward, to the control `test` names. */
async function fromCommandBar(app: App, what: string, test: string, limit = 120): Promise<number> {
  const toBar = async () => {
    const from = await app.eval<string>(FOCUS);
    // Read after `from`: Run (F5) moves the focus to Pause a moment later, and a press from the bar goes back by design (G5).
    if (await focusIs(app, inCommandBar)) return;
    await app.press('Ctrl+Alt+C');
    const reached = await app
      .until('the focus in the command bar', async () => (await focusIs(app, inCommandBar)) || undefined, 3_000)
      .catch(() => false);
    if (reached === true) return;
    // recorded, then pressed once more: a second press that works tells a lost key from a jump that never works from there
    barMisses.push(`Ctrl+Alt+C from ${from} left the focus on ${await app.eval<string>(FOCUS)}; pressed again`);
    await app.press('Ctrl+Alt+C');
    await app.until('the focus in the command bar after a second Ctrl+Alt+C', async () => (await focusIs(app, inCommandBar)) || undefined);
  };
  await toBar();
  try {
    return await tabTo(app, what, test, { back: true, limit });
  } catch (error) {
    if (!(error instanceof KeyboardGap)) throw error;
    await toBar();
    try {
      return await tabTo(app, what, test, { limit });
    } catch (second) {
      throw new KeyboardGap(`backward: ${error.message}; forward: ${(second as Error).message}`);
    }
  }
}

/** Runs a command from the palette (Ctrl+Shift+P), the keyboard route to every command of the menus. */
async function palette(app: App, command: string, filter: string): Promise<void> {
  const open = () => exists(app, `document.querySelector('[role="dialog"] [role="combobox"]')`);
  await app.press('Ctrl+Shift+P');
  await app.until('the command palette to open', async () => (await open()) || undefined);
  await app.type(filter);
  await app.until(
    `the palette to list ${command}`,
    async () => (await exists(app, `document.querySelector('[role="option"][data-command="${command}"]')`)) || undefined,
  );
  for (let guard = 0; guard < 20; guard++) {
    const chosen = await app.eval<string | null>(
      `document.querySelector('[role="option"][aria-selected="true"]')?.getAttribute('data-command') ?? null`,
    );
    if (chosen === command) break;
    await app.press('ArrowDown');
  }
  await app.press('Enter');
  await app.until('the palette to close', async () => !(await open()) || undefined);
}

const running = async (app: App) =>
  (await app.eval<string>(`document.querySelector('[aria-label="Operational status"]')?.innerText ?? ''`)).includes('Running');
const editorText = (app: App) =>
  app.eval<string>(`(async () => { const m = await ${MONACO_MODULE}; return m.editor.getEditors()[0]?.getModel()?.getValue() ?? ''; })()`);
const squash = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * Journey of task Q1 of plan-u3.md (spec 013 section 8.2 item 5): the main path, from the Welcome screen through a plant lesson and the
 * plant document, with the keyboard alone. No pointer event reaches the page; the region jump is Ctrl+Alt+C (view.focusCommandBar);
 * Monaco's Tab focus mode (Ctrl+M) is never used. A step the keyboard cannot reach fails the journey with the key tried and the focus,
 * and the steps after it still run where they can.
 */
export const journeysU3Q1: Journey[] = [
  {
    name: 'U3-Q1 The main path with the split and the plant document by keyboard alone',
    example: 'none',
    proves: [],
    partly: [],
    gl: 'software',
    run: async (app, { root }) => {
      const gaps: string[] = [];
      const routes: string[] = [];
      barMisses.length = 0;
      const reached: string[] = [];
      const step = async (name: string, perform: () => Promise<void>) => {
        try {
          await perform();
          reached.push(name);
        } catch (error) {
          const focus = await app.eval<string>(FOCUS).catch(() => 'unreadable');
          gaps.push(`${name}: ${error instanceof KeyboardGap ? '' : 'FAILED '}${(error as Error).message} (focus: ${focus})`);
        }
      };
      await app.cdp.command('Page.addScriptToEvaluateOnNewDocument', { source: POINTER_COUNTER });
      await app.eval(POINTER_COUNTER);
      await app.cdp.command('Emulation.setFocusEmulationEnabled', { enabled: true });
      const solution = readFileSync(join(packageRoot, 'projects', ENTRY.solution!.project, ENTRY.solution!.program), 'utf8');
      const folder = join(root, 'q1-lesson');
      const next = join(root, 'q1-next');
      mkdirSync(folder);
      mkdirSync(next);
      const started = Date.now();
      const laps: string[] = [];
      const lap = (name: string) => laps.push(`${name} ${((Date.now() - started) / 1000).toFixed(1)} s`);

      await step('Welcome: Learn', async () => {
        await tabTo(app, 'the Learn button of the Welcome screen', `el.matches('button') && /^Learn/.test(el.textContent.trim())`);
        await app.press('Enter');
        await app.until('the Learn home', async () => (await exists(app, `document.querySelector('[data-learn-home]')`)) || undefined);
      });
      await step('Learn home: unlock all lessons', async () => {
        await tabTo(app, 'the Unlock all lessons switch', `el.hasAttribute('data-learn-unlock-all')`);
        const on = `el.getAttribute('aria-checked') === 'true' || el.checked === true`;
        if (!(await focusIs(app, on))) await app.press('Space');
        await app.until('the switch to be on', async () => (await focusIs(app, on)) || undefined);
      });
      await step('Learn home: open the lesson', async () => {
        const start = `el.matches('[data-learn-start="${LESSON}"], [data-learn-path-start="${LESSON}"]')`;
        const closedPath = `el.matches('[data-learn-path="plant-st"] summary') && !el.closest('details').open`;
        await tabTo(app, `Start of ${LESSON} (or its closed path)`, `(${start}) || (${closedPath})`, { limit: 300 });
        if (!(await focusIs(app, start))) {
          await app.press('Enter');
          await tabTo(app, `Start of ${LESSON}`, start, { limit: 80 });
        }
        app.answer(folder);
        await app.press('Enter');
        lap('lesson opened');
      });
      await step('Reading page: Practice', async () => {
        if (!ENTRY.reading) return;
        const practice = `document.querySelector('[data-learn-reading-practice]')`;
        await app.until('the reading page', async () => (await exists(app, practice)) || undefined, 45_000);
        await tabTo(app, 'Practice on the reading page', `el.hasAttribute('data-learn-reading-practice')`, { limit: 80 });
        await app.press('Enter');
      });
      await step('Practice: the split with the plant document', async () => {
        await app.until(
          'the Guide',
          async () => (await exists(app, `document.querySelector('${GUIDE} [data-guide-actions]')`)) || undefined,
          45_000,
        );
        await app.until(
          'the program and the plant document side by side',
          async () =>
            (await exists(app, `document.querySelector('[data-plant-document]') && document.querySelector('.monaco-editor')`)) || undefined,
          45_000,
        );
        lap('practice');
      });
      await step('Edit the program', async () => {
        if (!(await app.eval<boolean>(IN_EDITOR))) {
          app.note(`after Practice the focus is on ${await app.eval<string>(FOCUS)}`);
          await fromCommandBar(app, 'the code editor', `el.closest('.monaco-editor')`).catch(async (error: Error) => {
            // the editor is a stop of the forward walk from the command bar: reaching it is the goal here
            if (!(await app.eval<boolean>(IN_EDITOR))) throw error;
          });
        }
        await pressMod(app, 'Ctrl+A');
        await app.type(solution);
        await app.until('the program in the editor', async () => squash(await editorText(app)) === squash(solution) || undefined);
        await pressMod(app, 'Ctrl+S');
        lap('program saved');
      });
      await step('Run (F5)', async () => {
        await app.press('F5');
        await app.until('the status rail to say Running', async () => (await running(app)) || undefined, 90_000);
        lap('running');
      });
      await step('Check from the Guide, pass', async () => {
        const presses = await fromCommandBar(app, 'Check in the Guide', `el.closest('${GUIDE}') && el.hasAttribute('data-learn-check')`);
        await app.until(
          'Check to be enabled',
          async () => (await focusIs(app, `!el.disabled && el.getAttribute('aria-disabled') !== 'true'`)) || undefined,
          45_000,
        );
        await app.press('Enter');
        await app.until(
          'the Guide to grade the program as passed',
          async () => (await exists(app, `document.querySelector('${GUIDE} [data-learn-grade="passed"]')`)) || undefined,
          120_000,
        );
        app.note(`Check reached from the command bar in ${presses} presses`);
        lap('passed');
      });
      await step('Next lesson', async () => {
        app.answer(next);
        const nextLesson = `el.hasAttribute('data-guide-next-lesson')`;
        await tabTo(app, 'Next lesson in the Guide', nextLesson, { limit: 40 }).catch(() =>
          fromCommandBar(app, 'Next lesson in the Guide', nextLesson),
        );
        const title = () => app.eval<string>(`document.querySelector('${GUIDE} #learn-title')?.textContent.trim() ?? ''`);
        const was = await title();
        await app.press('Enter');
        await app.until('the next lesson', async () => (await title()) !== was || undefined, 45_000);
        if (await exists(app, `document.querySelector('[data-learn-reading-practice]')`)) {
          await tabTo(app, 'Practice on the reading page of the next lesson', `el.hasAttribute('data-learn-reading-practice')`, {
            limit: 80,
          });
          await app.press('Enter');
        }
        lap('next lesson');
      });
      await step('Open the plant document', async () => {
        if (await running(app)) {
          await app.press('Shift+F5');
          await app.until('the program to stop', async () => !(await running(app)) || undefined, 30_000);
        }
        await palette(app, 'view.plant', 'show the plant');
        await app.until(
          'the plant document',
          async () => (await exists(app, `document.querySelector('[data-plant-document] [data-plant-panel]')`)) || undefined,
          45_000,
        );
      });
      /**
       * The region route first: Ctrl+Alt+C, then Tab or Shift+Tab. When the code editor stands in the way (Tab there types an indent,
       * and Ctrl+M is not used) the route is recorded as a finding and the step goes on through `fallback`, another keyboard route.
       */
      const reach = async (what: string, test: string, fallback: () => Promise<void>) => {
        try {
          await fromCommandBar(app, what, test);
        } catch (error) {
          if (!(error instanceof KeyboardGap)) throw error;
          routes.push(`${what}: ${error.message}`);
          await fallback();
          if (!(await focusIs(app, test))) await tabTo(app, what, test, { limit: 60 });
        }
      };
      await step('Edit scene', async () => {
        await reach('Edit scene on the plant toolbar', `el.hasAttribute('data-plant-edit-scene')`, () =>
          palette(app, 'view.focusOtherGroup', 'focus the other group'),
        );
        await app.press('Enter');
        await app.until('the scene editor', async () => (await exists(app, `document.querySelector('[data-plant-editor]')`)) || undefined);
      });
      const parts = () => app.eval<number>(`(${ACTIVITY})?.querySelectorAll('li[data-part]').length ?? -1`);
      await step('Add a part from the Plant activity', async () => {
        await reach('the Plant item of the activity rail', `el.matches('[data-activity="plant"]')`, () =>
          palette(app, 'view.showPlant', 'plant sidebar'),
        );
        await app.press('Enter');
        await app.until('the parts catalogue', async () => ((await parts()) >= 0 ? true : undefined));
        const before = await parts();
        await tabTo(app, 'Add part in the Plant activity', `el.matches('button') && el.textContent.trim() === 'Add part'`, { limit: 60 });
        await app.press('Enter');
        await app.until('one more part', async () => ((await parts()) === before + 1 ? true : undefined));
      });
      let typed = '';
      let fieldLabel = '';
      const fieldValue = () =>
        app.eval<string | null>(
          `[...document.querySelectorAll('${INSPECTOR} label')].find((l) => l.textContent ` +
            `=== ${JSON.stringify(fieldLabel)})?.control?.value ?? null`,
        );
      await step('Edit the part in the Inspector', async () => {
        const last = `[...(${ACTIVITY}).querySelectorAll('li[data-part]')].at(-1)`;
        const newPart = `el.matches('li[data-part] button') && el.closest('li') === ${last}`;
        await tabTo(app, 'the new part in the Plant activity', newPart, { limit: 60 }).catch(() =>
          tabTo(app, 'the new part in the Plant activity', newPart, { back: true, limit: 60 }),
        );
        await app.press('Enter');
        if (!(await exists(app, `document.querySelector('${INSPECTOR}')`))) await palette(app, 'view.showInspector', 'show the inspector');
        const form = `${INSPECTOR} section[aria-labelledby="inspector-plant-editor-form"]`;
        await app.until(
          'the part form in the Inspector',
          async () => (await exists(app, `document.querySelector('${form}')`)) || undefined,
        );
        const field = `el.closest('${form}') && el.matches('input:not([type="checkbox"]):not([type="radio"])')`;
        if (!(await focusIs(app, field))) await fromCommandBar(app, 'a field of the part form in the Inspector', field);
        const name = await app.eval<string>(FOCUS);
        const value = await app.eval<string>(`document.activeElement.value`);
        await pressMod(app, 'Ctrl+A');
        typed = /^\d/.test(value) ? '1' : `${value}x`;
        fieldLabel = await app.eval<string>(`document.activeElement.labels?.[0]?.textContent ?? ''`);
        await app.type(typed);
        await app.press('Enter');
        app.note(`Inspector field edited: ${name}`);
      });
      let boundSignal = '';
      let point = '';
      const rowOf = () => `document.querySelector('[data-plant-map-editor] tr[data-signal="${boundSignal}"]')`;
      const isBound = () =>
        app.eval<boolean>(`[...(${rowOf()}?.querySelectorAll('button') ?? [])].some((b) => /^Unbind /.test(b.textContent.trim()))`);
      await step('Bind a signal in the plant map', async () => {
        await palette(app, 'project.plantMap', 'plant map');
        const row = `document.querySelector('[data-plant-map-editor] tr[data-signal]')`;
        await app.until('a signal in the plant map editor', async () => (await exists(app, row)) || undefined, 30_000);
        boundSignal = await app.eval<string>(`${row}.getAttribute('data-signal')`);
        point = await app.eval<string>(`${rowOf()}.querySelector('input')?.value ?? ''`);
        const inRow = `el.closest('tr[data-signal]')?.getAttribute('data-signal') === ${JSON.stringify(boundSignal)}`;
        // unbind it first, so that binding it again is a change: Unbind, then its point typed back and Enter
        if (await isBound()) {
          await reach(`Unbind ${boundSignal}`, `${inRow} && el.matches('button') && /^Unbind /.test(el.textContent.trim())`, () =>
            palette(app, 'project.plantMap', 'plant map'),
          );
          await app.press('Enter');
          await app.until(`${boundSignal} to be unbound`, async () => !(await isBound()) || undefined);
        }
        const field = `${inRow} && el.matches('input')`;
        if (!(await focusIs(app, field)))
          await tabTo(app, `the point field of ${boundSignal}`, field, { back: true, limit: 20 }).catch(() =>
            reach(`the point field of ${boundSignal}`, field, () => palette(app, 'project.plantMap', 'plant map')),
          );
        await pressMod(app, 'Ctrl+A');
        await app.type(point);
        await app.press('Enter');
        await app.until(`${boundSignal} to be bound to ${point}`, async () => (await isBound()) || undefined);
      });
      await step('Undo from the Edit menu', async () => {
        const partsBefore = await parts();
        const undone = async () =>
          !(await isBound()) || (await parts()) !== partsBefore || (typed !== '' && (await fieldValue()) !== typed);
        // Ctrl+Z is the shortcut the Edit menu shows; the menu itself is native, out of the page's reach, and runs edit.undo
        await pressMod(app, 'Ctrl+Z');
        const byKey = await app.until('Ctrl+Z to undo something', async () => (await undone()) || undefined, 4_000).catch(() => false);
        if (!byKey) {
          routes.push(
            `Undo: Ctrl+Z with the focus on ${await app.eval<string>(FOCUS)} undid nothing (the binding, the part count and the ` +
              `Inspector field unchanged)`,
          );
          await palette(app, 'edit.undo', 'undo');
        }
        await app
          .until('Undo to undo something', async () => (await undone()) || undefined, 4_000)
          .catch(async () => {
            throw new KeyboardGap(
              `neither Ctrl+Z nor edit.undo from the palette undid the binding of ${boundSignal} or a part ` +
                `(bound: ${await isBound()}, parts ${partsBefore} before, ${await parts()} after, ` +
                `Inspector field ${JSON.stringify(fieldLabel)} still ${JSON.stringify(await fieldValue())})`,
            );
          });
        app.note(
          `Undo by ${
            byKey ? 'Ctrl+Z' : 'edit.undo from the palette'
          }: bound ${await isBound()}, parts ${partsBefore} > ${await parts()}, ` +
            `Inspector field ${JSON.stringify(fieldLabel)} ${JSON.stringify(typed)} > ${JSON.stringify(await fieldValue())}`,
        );
      });
      await step('Save', async () => {
        const unsaved = () =>
          app.eval<string[]>(
            `[...document.querySelectorAll('[role="tab"]')].map((t) => (t.textContent ?? '').trim()).filter((t) => t.includes('*'))`,
          );
        await pressMod(app, 'Ctrl+S');
        const left = await app
          .until('nothing unsaved after Ctrl+S', async () => ((await unsaved()).length === 0 ? [] : undefined), 5_000)
          .catch(() => unsaved());
        if (left.length > 0) {
          routes.push(
            `Save: Ctrl+S with the focus on ${await app.eval<string>(FOCUS)} left unsaved ${left.join(', ')}; Save all from the palette`,
          );
          await palette(app, 'file.saveAll', 'save all');
          await app.until('nothing unsaved', async () => ((await unsaved()).length === 0 ? true : undefined));
        }
      });
      await step('Run', async () => {
        const rail = () =>
          app.eval<string>(`document.querySelector('[aria-label="Operational status"]')?.innerText.replace(/\\s+/g, ' ') ?? ''`);
        const focus = await app.eval<string>(FOCUS);
        await app.press('F5');
        const byF5 = await app.until('F5 to run', async () => (await running(app)) || undefined, 15_000).catch(() => false);
        if (!byF5) {
          const editing = await exists(app, `document.querySelector('[data-plant-editor]')`);
          const run = await app.eval<string>(
            `(() => { const b = [...document.querySelectorAll('[data-command-bar] button')].find((x) => (x.getAttribute('aria-label') ?? ` +
              `'').startsWith('Run (')); ` +
              `return b ? (b.disabled || b.getAttribute('aria-disabled') === 'true' ? 'disabled' : 'enabled') : 'absent'; })()`,
          );
          routes.push(
            `Run: F5 with the focus on ${focus} did not run ` +
              `(scene editor open: ${editing}; Run of the command bar ${run}; rail ${await rail()})`,
          );
          if (editing) await palette(app, 'plant.endEdit', 'finish editing');
          await fromCommandBar(
            app,
            'Run (F5) of the command bar',
            `el.matches('button') && (el.getAttribute('aria-label') ?? '').startsWith('Run (')`,
          );
          await app.press('Enter');
        }
        await app
          .until('the status rail to say Running', async () => (await running(app)) || undefined, 90_000)
          .catch(async (error: Error) => {
            throw new Error(`${error.message}; the status rail says ${JSON.stringify((await rail()).slice(0, 200))}`);
          });
        lap('plant run');
      });

      const pointer = await app.eval<{ count: number; kinds: string[] } | null>(`window.__q1Pointer ?? null`);
      console.log(`  Q1 reached: ${reached.join(' | ')}`);
      console.log(`  Q1 timings: ${laps.join(', ')}`);
      console.log(`  Q1 pointer events: ${pointer ? `${pointer.count} ${pointer.kinds.join(',')}` : 'counter missing'}`);
      for (const gap of gaps) console.log(`  Q1 KEYBOARD GAP: ${gap}`);
      routes.push(...barMisses);
      for (const route of routes) console.log(`  Q1 KEYBOARD FINDING: ${route}`);
      for (const route of routes) app.note(`keyboard finding (done by another keyboard route): ${route.slice(0, 200)}`);
      assert(pointer !== null, 'The pointer counter is missing: the page was replaced and the count cannot be trusted.');
      assert(pointer.count === 0, `${pointer.count} pointer events reached the page: ${pointer.kinds.join(', ')}`);
      assert(gaps.length === 0, `Steps the keyboard could not reach: ${gaps.join(' || ')}`);
      assert(app.errors.length === 0, `Renderer errors: ${app.errors.join('; ')}`);
    },
  },
];
