/**
 * The 2.1 Ladder lesson that ends module 5 of the ladder path (owner 2026-12-04, logbook L1173), followed as a learner: the lesson
 * is started in Learn, its eleven rungs are drawn from an empty starter only through the editor (Add rung, the contact, coil, set,
 * reset and branch keys, the palette and the Element properties panel), the program is saved and Check in the Guide grades it as
 * passed. No file is written by the journey: a lesson whose starter is empty is not integrated until its solution was built from
 * the editor.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { learnLessonCatalog } from '../../src/components/learnLesson';
import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { assert } from '../run-desktop-smoke';
import { button, css, type App } from '../journeyApp';
import { answerSearchList, saveButton, type Journey } from '../journeys';
import { addRung, cursorAt, setPins } from './ldBlockPanel';

const GUIDE = '[data-sidebar-kind="secondary"]';
const rungSelector = (rung: number) => `[...document.querySelectorAll('[data-ld-rung-id]')][${rung - 1}]`;
// a lesson is found by its English title: the ids of the lessons have one source, the lesson index (LRN-028)
const lessonTitled = (title: string) => learnLessonCatalog.en.find((lesson) => lesson.title === title)!.id;

/**
 * Starts a lesson from the Learn home with every lesson unlocked, goes past its reading page and waits for its Ladder editor.
 * ponytail: the same steps as the private helper of ldLessonSiblings.ts; one exported helper when a third lesson journey needs it.
 */
async function startLadderLesson(app: App, root: string, id: string): Promise<void> {
  const folder = join(root, id);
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
  const start = css(`[data-learn-start="${id}"]`);
  await app.until(`${id} to be startable`, async () => (await app.clickable(start)) || undefined);
  app.answer(folder);
  await app.click(start, `Start for ${id}`);
  if (LESSON_INDEX.lessons.find((lesson) => lesson.id === id)?.reading) {
    await app.until('the reading page', async () => (await app.visible(css(`[data-learn-reading="${id}"]`))) || undefined, 30_000);
    await app.click(css('[data-learn-reading-practice]'), 'Practice on the reading page');
  }
  await app.until('the Guide of the lesson', async () => (await app.visible(css(`${GUIDE} [data-guide-actions]`))) || undefined, 45_000);
  await app.until('the Ladder editor of the lesson', async () => (await app.visible(css('[data-ld-toolbox-item]'))) || undefined, 30_000);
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

/** Puts the keyboard cursor on an empty cell of any row of a rung with a click on it, and waits for it there. */
async function cursorOn(app: App, rung: number, row: number, col: number): Promise<void> {
  const cell = `${row},${col}`;
  await app.click(`${rungSelector(rung)}.querySelector('[data-ld-drop-zone="${cell}"]')`, `cell ${cell} of rung ${rung}`);
  await app.until(
    `the cursor on cell ${cell} of rung ${rung}`,
    async () => (await app.eval<boolean>(`${rungSelector(rung)}.querySelector('[data-ld-cursor="${cell}"]') !== null`)) || undefined,
  );
}

/**
 * Places an element with its key at the cursor (C: normally open contact, N: normally closed contact, O: coil, S: set coil, R: reset
 * coil) and binds it from the list of declared symbols.
 */
async function place(app: App, rung: number, key: 'C' | 'N' | 'O' | 'S' | 'R', reads: string): Promise<void> {
  // a long name is cut on the canvas: the element is found by its accessible name, which is whole
  const bound =
    `[...${rungSelector(rung)}.querySelectorAll('[data-ld-element-id]')]` +
    `.filter((el) => (el.getAttribute('aria-label') ?? '').endsWith(${JSON.stringify(` ${reads}`)})).length`;
  const before = await app.eval<number>(bound);
  await app.press(key);
  await answerSearchList(app, reads, reads);
  await app.until(`one more element reading ${reads} on rung ${rung}`, async () => (await app.eval<number>(bound)) > before || undefined);
}

/** Adds a rung and draws its contacts in series from column 0, then its coil. */
async function seriesRung(app: App, rung: number, contacts: Array<['C' | 'N', string]>, coil: ['O' | 'S' | 'R', string]) {
  await addRung(app, rung);
  for (const [col, [key, reads]] of contacts.entries()) {
    if (col > 0) await cursorOn(app, rung, 0, col);
    await place(app, rung, key, reads);
  }
  await cursorOn(app, rung, 0, contacts.length);
  await place(app, rung, coil[0], coil[1]);
}

/**
 * Adds the reset rung of a step: the reset coil first, then a parallel branch started on the empty first cell (it ends before the
 * coil), the two contacts of the transition on the upper path and Stop on the branch below them.
 */
async function resetRung(app: App, rung: number, step: string, done: string): Promise<void> {
  await addRung(app, rung);
  await cursorOn(app, rung, 0, 2);
  await place(app, rung, 'R', step);
  await cursorOn(app, rung, 0, 0);
  await app.press('B');
  await app.until(
    `the branch on rung ${rung}`,
    async () => (await app.eval<boolean>(`${rungSelector(rung)}.querySelector('[data-ld-drop-zone="1,0"]') !== null`)) || undefined,
  );
  await place(app, rung, 'C', step);
  await cursorOn(app, rung, 0, 1);
  await place(app, rung, 'C', done);
  await cursorOn(app, rung, 1, 0);
  await place(app, rung, 'C', 'Stop');
}

/** Adds a timer rung: the step bit, then a TON from the palette bound to the declared timer, with its preset. */
async function timerRung(app: App, rung: number, step: string, timer: string, preset: string): Promise<void> {
  await addRung(app, rung);
  await place(app, rung, 'C', step);
  await cursorAt(app, rung, 1);
  await app.click(css('[data-ld-toolbox-item="function_block:TON"]'), 'the TON button of the palette');
  // the palette names the new block after the first free TON_n; the panel then binds it to the declared timer
  const made = await app.until(
    `a TON on rung ${rung}`,
    async () => (await app.eval<string | null>(`(${rungSelector(rung)}.textContent ?? '').match(/TON_\\d+/)?.[0] ?? null`)) ?? undefined,
  );
  await setPins(app, made, { 'Function block instance': timer, 'Input PT (TIME)': preset });
}

export const journeysLdStepSequence: Journey[] = [
  {
    // the last hint of step-sequence-ladder, from a starter with no rung
    name: 'step-sequence-ladder is built from its empty starter in the editor and passes Check',
    example: 'none',
    proves: [],
    partly: [],
    run: async (app, { root }) => {
      await startLadderLesson(app, root, lessonTitled('A whole sequence in Ladder: the cycle of a parts washer'));
      await seriesRung(
        app,
        1,
        [
          ['C', 'Start'],
          ['N', 'StepWash'],
          ['N', 'StepDrip'],
          ['N', 'StepDry'],
        ],
        ['S', 'StepWash'],
      );
      await seriesRung(
        app,
        2,
        [
          ['C', 'StepWash'],
          ['C', 'WashTimer.Q'],
        ],
        ['S', 'StepDrip'],
      );
      await resetRung(app, 3, 'StepWash', 'WashTimer.Q');
      await seriesRung(
        app,
        4,
        [
          ['C', 'StepDrip'],
          ['C', 'DripTimer.Q'],
        ],
        ['S', 'StepDry'],
      );
      await resetRung(app, 5, 'StepDrip', 'DripTimer.Q');
      await resetRung(app, 6, 'StepDry', 'DryTimer.Q');
      await timerRung(app, 7, 'StepWash', 'WashTimer', 'T#300ms');
      await timerRung(app, 8, 'StepDrip', 'DripTimer', 'T#200ms');
      await timerRung(app, 9, 'StepDry', 'DryTimer', 'T#300ms');
      await seriesRung(app, 10, [['C', 'StepWash']], ['O', 'SprayPump']);
      await seriesRung(app, 11, [['C', 'StepDry']], ['O', 'DryFan']);
      await saveAndCheck(app);
    },
  },
];
