/**
 * The lesson that closes module 4 of the Ladder path (CRS-018, owner 2026-12-04), followed as a learner: pressure-scaling-ladder is
 * started in Learn, its seven rungs are drawn from the empty starter only through the editor (Add rung, the contact and coil keys,
 * the function boxes of the palette and their Element properties panel), the program is saved and Check in the Guide grades it as
 * passed. No file is written by the journey: the owner's rule is that a lesson whose starter is empty is not integrated until its
 * solution was built from the editor.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { assert } from '../run-desktop-smoke';
import { button, css, type App } from '../journeyApp';
import { answerSearchList, saveButton, type Journey } from '../journeys';
import { addRung, cursorAt } from './ldBlockPanel';

const GUIDE = '[data-sidebar-kind="secondary"]';
const ID = 'pressure-scaling-ladder';
const rungSelector = (rung: number) => `[...document.querySelectorAll('[data-ld-rung-id]')][${rung - 1}]`;
const elementsOn = (app: App, rung: number) => app.eval<number>(`${rungSelector(rung)}.querySelectorAll('[data-ld-element-id]').length`);
const PICKER = '[data-keyboard-picker]';
const pickerTitle = (app: App) => app.eval<string | null>(`document.querySelector('${PICKER}')?.innerText.split('\\n')[0].trim() ?? null`);

/** Starts the lesson from the Learn home with every lesson unlocked, goes past its reading page and waits for its Ladder editor. */
async function startLesson(app: App, root: string): Promise<void> {
  const folder = join(root, ID);
  mkdirSync(folder, { recursive: true });
  await app.eval(
    `(() => { const key = 'zplc-ide-settings'; const stored = JSON.parse(localStorage.getItem(key) || '{}'); const target = ` +
      `stored.settings ?? stored; target.unlockAllLessons = true; localStorage.setItem(key, JSON.stringify(stored)); })()`,
  );
  await app.cdp.command('Page.reload');
  await app.until('the Welcome screen', async () => (await app.visible(button('Open project', 'contains'))) || undefined);
  await app.cdp.command('Emulation.setFocusEmulationEnabled', { enabled: true });
  await app.cdp.command('Page.bringToFront');
  await app.click(button('Learn', 'prefix'), 'the Learn button on the Welcome screen');
  const start = css(`[data-learn-start="${ID}"]`);
  await app.until(`${ID} to be startable`, async () => (await app.clickable(start)) || undefined);
  app.answer(folder);
  await app.click(start, `Start for ${ID}`);
  assert(LESSON_INDEX.lessons.find((lesson) => lesson.id === ID)?.reading !== undefined, `${ID} has a reading page`);
  await app.until('the reading page', async () => (await app.visible(css(`[data-learn-reading="${ID}"]`))) || undefined, 30_000);
  await app.click(css('[data-learn-reading-practice]'), 'Practice on the reading page');
  await app.until('the Guide of the lesson', async () => (await app.visible(css(`${GUIDE} [data-guide-actions]`))) || undefined, 45_000);
  await app.until('the Ladder editor of the lesson', async () => (await app.visible(css('[data-ld-toolbox-item]'))) || undefined, 30_000);
}

/** Places a contact or a coil with its key at the cell of the cursor and binds it from the list of declared symbols. */
async function place(app: App, rung: number, col: number, key: 'C' | 'N' | 'O' | 'S' | 'R', reads: string): Promise<void> {
  await cursorAt(app, rung, col);
  const before = await elementsOn(app, rung);
  await app.press(key);
  await answerSearchList(app, reads, reads);
  await app.until(`the element reading ${reads} on rung ${rung}`, async () => (await elementsOn(app, rung)) > before || undefined);
}

/**
 * Places a function box from the palette at a cell and answers the search list that the editor opens for each of its slots in
 * turn, operands in pin order and then the output: a declared symbol is picked from the list, a number is typed as free text.
 */
async function box(app: App, rung: number, col: number, name: string, slots: string[]): Promise<void> {
  await cursorAt(app, rung, col);
  const before = await elementsOn(app, rung);
  await app.click(css(`[data-ld-toolbox-item="function:${name}"]`), `the ${name} button of the palette`);
  await app.until(`${name} on rung ${rung}`, async () => (await elementsOn(app, rung)) > before || undefined);
  let answered: string | null = null;
  for (const value of slots) {
    // the next slot is asked at once, so its list is known by its title, not by the list closing
    const title = await app.until(`a slot of ${name} to be asked`, async () => {
      const now = await pickerTitle(app);
      return now !== null && now !== answered && now.endsWith(` of ${name}`) ? now : undefined;
    });
    await app.until(
      'the search box to have the focus',
      async () => (await app.eval<boolean>(`document.activeElement?.getAttribute('role') === 'combobox'`)) || undefined,
    );
    await app.type(value);
    if (!/^\d+$/.test(value))
      await app.until(`${value} among the choices`, async () => (await app.visible(css(`[data-picker-item="${value}"]`))) || undefined);
    await app.press('Enter');
    answered = title;
  }
  await app.until(`the slots of ${name} to be answered`, async () => (await pickerTitle(app)) !== answered || undefined);
  await app.until(`the search list of ${name} to close`, async () => !(await app.visible(css(PICKER))) || undefined);
}

/** Saves the program and presses Check in the Guide; the Guide must grade it as passed. */
async function saveAndCheck(app: App): Promise<void> {
  await app.click(saveButton, 'the Save button');
  await app.until(
    'Check to be enabled',
    async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-check]')?.disabled === false`)) || undefined,
  );
  await app.click(css(`${GUIDE} [data-learn-check]`), 'Check in the Guide');
  // the lesson was never checked before, so the first grade other than not-run is the grade of this Check
  const grade = await app.until(
    'the Guide to grade the program',
    async () =>
      (await app.eval<string | null>(
        `document.querySelector('${GUIDE} [data-learn-grade]:not([data-learn-grade="not-run"])')` +
          `?.getAttribute('data-learn-grade') ?? null`,
      )) ?? undefined,
    120_000,
  );
  const failures = await app.eval<string[]>(
    `[...document.querySelectorAll('[data-learn-failures] li')].slice(0, 4).map((item) => item.textContent ?? '')`,
  );
  assert(grade === 'passed', `The Guide grades the program as ${grade}: ${JSON.stringify(failures)}`);
  assert(app.errors.length === 0, `Renderer errors: ${app.errors.join('; ')}`);
}

export const journeysLdPressureScaling: Journey[] = [
  {
    // the last hint of the lesson, rung by rung, from a starter with no rung
    name: `${ID} is built from its empty starter in the editor and passes Check`,
    example: 'none',
    proves: [],
    partly: [],
    run: async (app, { root }) => {
      await startLesson(app, root);
      await addRung(app, 1);
      await place(app, 1, 0, 'C', 'Compressor');
      await box(app, 1, 1, 'ADD', ['Raw', '32', 'Raw']);
      await addRung(app, 2);
      await place(app, 2, 0, 'N', 'Compressor');
      await box(app, 2, 1, 'SUB', ['Raw', '16', 'Raw']);
      await addRung(app, 3);
      await box(app, 3, 0, 'SUB', ['Raw', '800', 'Live']);
      await box(app, 3, 1, 'MUL', ['Live', '100', 'Scaled']);
      await box(app, 3, 2, 'DIV', ['Scaled', '3200', 'Pressure']);
      await addRung(app, 4);
      await box(app, 4, 0, 'LT', ['Pressure', '60']);
      await place(app, 4, 1, 'S', 'Demand');
      await addRung(app, 5);
      await box(app, 5, 0, 'GE', ['Pressure', '80']);
      await place(app, 5, 1, 'R', 'Demand');
      await addRung(app, 6);
      await place(app, 6, 0, 'C', 'Run');
      await place(app, 6, 1, 'C', 'Demand');
      await place(app, 6, 2, 'O', 'Compressor');
      await addRung(app, 7);
      await box(app, 7, 0, 'LT', ['Pressure', '40']);
      await place(app, 7, 1, 'O', 'LowAir');
      await saveAndCheck(app);
    },
  },
];
