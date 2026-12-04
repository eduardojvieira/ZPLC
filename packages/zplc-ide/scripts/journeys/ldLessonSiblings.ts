/**
 * The two Ladder siblings of course T8 (logbook L1114 point 1), followed as a learner: the lesson is started in Learn, its rungs are
 * drawn only through the editor (Add rung, the palette, the contact and coil keys, the Element properties panel), the program is saved
 * and Check in the Guide grades it as passed. No file is written by the journey: the owner's rule is that a lesson whose starter is
 * empty is not integrated until its solution was built from the editor.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { learnLessonCatalog } from '../../src/components/learnLesson';
import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { assert } from '../run-desktop-smoke';
import { button, css, type App } from '../journeyApp';
import { saveButton, type Journey } from '../journeys';
import { addRung, cursorAt, placeBlock, placeContact, setPins } from './ldBlockPanel';

const GUIDE = '[data-sidebar-kind="secondary"]';
// a lesson is found by its English title: the ids of the lessons have one source, the lesson index (LRN-028)
const lessonTitled = (title: string) => learnLessonCatalog.en.find((lesson) => lesson.title === title)!.id;

/** Starts a lesson from the Learn home with every lesson unlocked, goes past its reading page and waits for its Ladder editor. */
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
  // the lesson was never checked before, so the first grade the Guide shows is the grade of this Check
  const grade = await app.until(
    'the Guide to grade the program',
    async () =>
      (await app.eval<string | null>(
        `document.querySelector('${GUIDE} [data-learn-grade="passed"], ${GUIDE} [data-learn-grade="failed"]')` +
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

export const journeysLdLessonSiblings: Journey[] = [
  {
    // the last hint of timer-pulse-tp-ladder: a GuardClosed contact after Press and a TP bound to Shot with PT T#500ms before Pump
    name: 'T8 timer-pulse-tp-ladder is solved from its starter in the editor and passes Check',
    example: 'none',
    proves: [],
    partly: [],
    run: async (app, { root }) => {
      await startLadderLesson(app, root, lessonTitled('A pulse of fixed length with TP in Ladder'));
      await cursorAt(app, 1, 1);
      await placeContact(app, 1, 'C', 'GuardClosed');
      await cursorAt(app, 1, 2);
      await placeBlock(app, 1, 'TP', 'TP_1');
      await setPins(app, 'TP_1', { 'Function block instance': 'Shot', 'Input PT (TIME)': 'T#500ms' });
      await saveAndCheck(app);
    },
  },
  {
    // the last hint of counter-down-up-down-ladder, from a starter with no rung: the exit gate as a flag, the entry gate before a CTUD
    // bound to Cars whose pins are set in the panel
    name: 'T8 counter-down-up-down-ladder is built from its empty starter in the editor and passes Check',
    example: 'none',
    proves: [],
    partly: [],
    run: async (app, { root }) => {
      await startLadderLesson(app, root, lessonTitled('Counting up and down with CTUD in Ladder'));
      await addRung(app, 1);
      await placeContact(app, 1, 'C', 'CarOut');
      await cursorAt(app, 1, 1);
      await placeContact(app, 1, 'N', 'Empty');
      await cursorAt(app, 1, 2);
      await placeContact(app, 1, 'O', 'ExitFlag');
      await addRung(app, 2);
      await placeContact(app, 2, 'C', 'CarIn');
      await cursorAt(app, 2, 1);
      await placeContact(app, 2, 'N', 'Full');
      await cursorAt(app, 2, 2);
      await placeBlock(app, 2, 'CTUD', 'CTUD_1');
      await setPins(app, 'CTUD_1', {
        'Function block instance': 'Cars',
        'Input CD (BOOL)': 'ExitFlag',
        'Input R (BOOL)': 'Clear',
        'Input LD (BOOL)': 'FALSE',
        'Input PV (INT)': '3',
        'Output QU (BOOL)': 'Full',
        'Output QD (BOOL)': 'Empty',
      });
      await saveAndCheck(app);
    },
  },
];
