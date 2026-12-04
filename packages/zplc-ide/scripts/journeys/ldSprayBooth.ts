/**
 * The Ladder lesson that closes module 7 of the `ladder` path (owner, logbook L1173), followed as a learner: spray-booth-ladder is
 * started in Learn, its four rungs are drawn only through the editor (Add rung, the palette, the contact and coil keys, the Element
 * properties panel) from a starter that holds no rung, the program is saved and Check in the Guide grades it as passed. No file is
 * written by the journey: a lesson whose starter is empty is not integrated until its solution was built from the editor.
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

export const journeysLdSprayBooth: Journey[] = [
  {
    // the last hint of spray-booth-ladder, from a starter with no rung: an RS bound to Booth, a TOF bound to RunOn and a TON bound to
    // Purge, each placed from the palette and wired in the Element properties panel, and the gun rung of two contacts and a coil
    name: 'spray-booth-ladder is built from its empty starter in the editor and passes Check',
    example: 'none',
    proves: [],
    partly: [],
    run: async (app, { root }) => {
      await startLadderLesson(app, root, lessonTitled('Three blocks for a spray booth in Ladder'));
      await addRung(app, 1);
      await placeContact(app, 1, 'C', 'Start');
      await cursorAt(app, 1, 1);
      await placeBlock(app, 1, 'RS', 'RS_1');
      await setPins(app, 'RS_1', { 'Function block instance': 'Booth', 'Input R1 (BOOL)': 'Stop', 'Output Q1 (BOOL)': 'BoothOn' });
      await addRung(app, 2);
      await placeContact(app, 2, 'C', 'BoothOn');
      await cursorAt(app, 2, 1);
      await placeBlock(app, 2, 'TOF', 'TOF_1');
      await setPins(app, 'TOF_1', { 'Function block instance': 'RunOn', 'Input PT (TIME)': 'T#1s', 'Output Q (BOOL)': 'Fan' });
      await addRung(app, 3);
      await placeContact(app, 3, 'C', 'BoothOn');
      await cursorAt(app, 3, 1);
      await placeBlock(app, 3, 'TON', 'TON_1');
      await setPins(app, 'TON_1', { 'Function block instance': 'Purge', 'Input PT (TIME)': 'T#500ms' });
      await addRung(app, 4);
      await placeContact(app, 4, 'C', 'Purge.Q');
      await cursorAt(app, 4, 1);
      await placeContact(app, 4, 'C', 'DoorClosed');
      await cursorAt(app, 4, 2);
      await placeContact(app, 4, 'O', 'GunEnable');
      await saveAndCheck(app);
    },
  },
];
