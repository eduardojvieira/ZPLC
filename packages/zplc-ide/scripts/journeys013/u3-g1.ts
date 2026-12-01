import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { learnLessonCatalog } from '../../src/components/learnLesson';
import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { buildCourseView } from '../../src/learn/course';
import { translate } from '../../src/i18n/translate';
import { assert, MONACO_MODULE, packageRoot } from '../run-desktop-smoke';
import { button, css, type App } from '../journeyApp';
import { pressMod } from '../journeyKeys';
import type { Journey } from '../journeys';

const en = (key: Parameters<typeof translate>[1]) => translate('en', key);
const GUIDE = '[data-sidebar-kind="secondary"]';
const lessonOf = learnLessonCatalog.en.find(({ title }) => title === 'Safe motor start-stop')!;
const LESSON = lessonOf.id;
// the lesson that follows it in the first path that holds it, else in its module, as the Guide computes it
const course = buildCourseView(LESSON_INDEX, null, { locale: 'en', unlockAll: true });
const siblings = [...course.paths, ...course.modules].find(({ lessons }) => lessons.some(({ id }) => id === LESSON))!.lessons;
const NEXT = siblings[siblings.findIndex(({ id }) => id === LESSON) + 1]!;

const inGuide = (app: App, expression: string) =>
  app.eval<boolean>(`(() => { const guide = document.querySelector('${GUIDE}'); return ${expression}; })()`);

/** The reading page of the lesson covers the Guide (GDE-006): Practice opens the lesson layout, with the Guide beside the program. */
async function practiceFromReadingPage(app: App): Promise<void> {
  if (!LESSON_INDEX.lessons.find(({ id }) => id === LESSON)?.reading) return;
  await app.until('the reading page', async () => (await app.visible(css(`[data-learn-reading="${LESSON}"]`))) || undefined, 30_000);
  await app.click(css('[data-learn-reading-practice]'), 'Practice on the reading page');
}

/** Journeys of task U3-G1 (plan-u3.md): the Guide, one stage at a time, checks and offers the next lesson (GDE-003, GDE-008). */
export const journeysU3G1: Journey[] = [
  {
    name: 'U3-G1 Check from the Guide, pass, and go on to the next lesson',
    example: 'none',
    proves: ['GDE-003', 'GDE-008'],
    partly: ['GDE-005', 'GDE-009'],
    run: async (app, { root }) => {
      const lesson = lessonOf;
      const solution = readFileSync(join(packageRoot, 'projects', lesson.referenceExampleId, lesson.solutionProgram), 'utf8');
      const folder = join(root, 'guide-lesson-g1');
      mkdirSync(folder);
      await app.eval(
        `(() => { const key = 'zplc-ide-settings'; const stored = JSON.parse(localStorage.getItem(key) || '{}'); const target = ` +
          `stored.settings ?? stored; target.unlockAllLessons = true; localStorage.setItem(key, JSON.stringify(stored)); })()`,
      );
      await app.cdp.command('Page.reload');
      await app.until('the Welcome screen', async () => (await app.visible(button('Open project', 'contains'))) || undefined);
      await app.cdp.command('Emulation.setFocusEmulationEnabled', { enabled: true });
      await app.cdp.command('Page.bringToFront');
      await app.click(button('Learn', 'prefix'), 'the Learn button on the Welcome screen');
      await app.until('the Learn home', async () => (await app.visible(css(`[data-learn-start="${LESSON}"]`))) || undefined);
      app.answer(folder);
      await app.click(css(`[data-learn-start="${LESSON}"]`), 'the start of the lesson');
      await practiceFromReadingPage(app);
      await app.until(
        'the Guide of the lesson',
        async () => (await app.visible(css(`${GUIDE} [data-guide-actions]`))) || undefined,
        30_000,
      );

      // reads the stage: one stage at a time, with the files and the board closed
      assert(await inGuide(app, `guide.querySelectorAll('[data-guide-stage]').length === 1`), 'The Guide does not show one stage.');
      assert(
        await inGuide(app, `guide.querySelector('[data-guide-files]')?.open === false`),
        'The files and record of the lesson are not a closed disclosure.',
      );
      assert(await inGuide(app, `guide.querySelector('[data-learn-lesson-button]') === null`), 'The Guide holds a list of lessons.');
      assert(await inGuide(app, `guide.querySelector('[data-guide-next-lesson]') === null`), 'Next lesson is offered before a pass.');

      // changes the program: the reference solution, in the editor, saved
      await app.until(
        'the editor with the program',
        async () =>
          (await app.eval<boolean>(
            `(async () => { const monaco = await ${MONACO_MODULE}; return monaco.editor.getEditors().length > 0; })()`,
          )) || undefined,
        30_000,
      );
      await app.eval(
        `(async () => { const monaco = await ${MONACO_MODULE}; ` +
          `monaco.editor.getEditors()[0].getModel().setValue(${JSON.stringify(solution)}); })()`,
      );
      await pressMod(app, 'Ctrl+S');

      // Check from the Guide, the results panel left closed
      await app.until(
        'Check to be enabled',
        async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-check]')?.disabled === false`)) || undefined,
      );
      await app.click(css(`${GUIDE} [data-learn-check]`), 'Check in the Guide');
      await app
        .until(
          'the Guide to grade the program as passed',
          async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-grade="passed"]') !== null`)) || undefined,
        )
        .catch(async (error: Error) => {
          // Open on the hosted macOS runner (nightly 46475995243): what the Guide says when it does not grade a pass.
          const screen = await app
            .eval<string>(
              `JSON.stringify({ grades: [...document.querySelectorAll('${GUIDE} [data-learn-grade]')].map((el) =>` +
                ` el.getAttribute('data-learn-grade')), ` +
                `check: document.querySelector('${GUIDE} [data-learn-check]')?.disabled, guide:` +
                ` (document.querySelector('${GUIDE}')?.innerText ?? '')` +
                `.replace(/\\s+/g, ' ').slice(0, 300) })`,
            )
            .catch((e: Error) => `(unreadable: ${e.message})`);
          throw new Error(`${error.message}; the Guide says ${screen}`);
        });

      // Next lesson: the lesson after this one in its path opens in the Guide
      const next = NEXT;
      await app.until('Next lesson', async () => (await app.visible(css(`${GUIDE} [data-guide-next-lesson]`))) || undefined);
      assert(
        await inGuide(app, `guide.querySelector('[data-guide-next-lesson]').textContent.includes(${JSON.stringify(next.title)})`),
        'Next lesson does not name the next lesson of the path.',
      );
      app.answer(join(root, 'guide-lesson-g1-next'));
      mkdirSync(join(root, 'guide-lesson-g1-next'));
      await app.click(css(`${GUIDE} [data-guide-next-lesson]`), 'Next lesson');
      await app
        .until(
          'the next lesson in the Guide',
          async () =>
            (await inGuide(app, `guide.querySelector('#learn-title')?.textContent.trim() === ${JSON.stringify(next.title)}`)) || undefined,
          30_000,
        )
        .catch(async (error: Error) => {
          throw new Error(
            `${error.message}: ${await app.eval<string>(`document.querySelector('${GUIDE}')?.innerText.slice(0, 300) ?? 'no guide'`)}`,
          );
        });
      assert(app.errors.length === 0, `Renderer errors: ${app.errors.join('; ')}`);
      void en;
    },
  },
  {
    name: 'U3-G2 Check from the Guide saves an unsaved program, grades it and never opens the Tests surface',
    example: 'none',
    proves: ['GDE-004', 'FLW-006'],
    partly: ['LRN-026'],
    run: async (app, { root }) => {
      const lesson = lessonOf;
      const solution = readFileSync(join(packageRoot, 'projects', lesson.referenceExampleId, lesson.solutionProgram), 'utf8');
      const folder = join(root, 'guide-lesson-g2');
      mkdirSync(folder);
      await app.eval(
        `(() => { const key = 'zplc-ide-settings'; const stored = JSON.parse(localStorage.getItem(key) || '{}'); const target = ` +
          `stored.settings ?? stored; target.unlockAllLessons = true; localStorage.setItem(key, JSON.stringify(stored)); })()`,
      );
      await app.cdp.command('Page.reload');
      await app.until('the Welcome screen', async () => (await app.visible(button('Open project', 'contains'))) || undefined);
      await app.cdp.command('Emulation.setFocusEmulationEnabled', { enabled: true });
      await app.cdp.command('Page.bringToFront');
      await app.click(button('Learn', 'prefix'), 'the Learn button on the Welcome screen');
      await app.until('the Learn home', async () => (await app.visible(css(`[data-learn-start="${LESSON}"]`))) || undefined);
      app.answer(folder);
      await app.click(css(`[data-learn-start="${LESSON}"]`), 'the start of the lesson');
      await practiceFromReadingPage(app);
      await app.until(
        'the Guide of the lesson',
        async () => (await app.visible(css(`${GUIDE} [data-guide-actions]`))) || undefined,
        30_000,
      );

      // reads the stage: one stage at a time, with the files and the board closed
      assert(await inGuide(app, `guide.querySelectorAll('[data-guide-stage]').length === 1`), 'The Guide does not show one stage.');
      assert(
        await inGuide(app, `guide.querySelector('[data-guide-files]')?.open === false`),
        'The files and record of the lesson are not a closed disclosure.',
      );
      assert(await inGuide(app, `guide.querySelector('[data-learn-lesson-button]') === null`), 'The Guide holds a list of lessons.');
      assert(await inGuide(app, `guide.querySelector('[data-guide-next-lesson]') === null`), 'Next lesson is offered before a pass.');

      // changes the program and does NOT save it: Check saves it by the preference "Save before build and run" (Always)
      await app.until(
        'the editor with the program',
        async () =>
          (await app.eval<boolean>(
            `(async () => { const monaco = await ${MONACO_MODULE}; return monaco.editor.getEditors().length > 0; })()`,
          )) || undefined,
        30_000,
      );
      await app.eval(
        `(async () => { const monaco = await ${MONACO_MODULE}; ` +
          `monaco.editor.getEditors()[0].getModel().setValue(${JSON.stringify(solution)}); })()`,
      );
      await app.until(
        'Check to be enabled with the document unsaved',
        async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-check]')?.disabled === false`)) || undefined,
      );
      const testsTabBefore = await app.eval<string>(
        `document.getElementById('console-tab-tests')?.getAttribute('aria-selected') ?? 'absent'`,
      );
      const selectedBefore = await app.eval<string>(
        `[...document.querySelectorAll('[role="tab"][id^="console-tab-"][aria-selected="true"]')].map((tab) => tab.id).join()`,
      );
      await app.click(css(`${GUIDE} [data-learn-check]`), 'Check in the Guide');
      await app.until(
        'the Guide to grade the program as passed',
        async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-grade="passed"]') !== null`)) || undefined,
        60_000,
      );
      // the Tests surface stayed as it was: the Tests tab is not selected and the selected console tab did not change
      const testsTabAfter = await app.eval<string>(
        `document.getElementById('console-tab-tests')?.getAttribute('aria-selected') ?? 'absent'`,
      );
      const selectedAfter = await app.eval<string>(
        `[...document.querySelectorAll('[role="tab"][id^="console-tab-"][aria-selected="true"]')].map((tab) => tab.id).join()`,
      );
      assert(
        testsTabAfter === testsTabBefore && testsTabAfter !== 'true',
        `Check touched the Tests tab: ${testsTabBefore} then ${testsTabAfter}.`,
      );
      assert(selectedAfter === selectedBefore, `Check changed the console tab: ${selectedBefore} then ${selectedAfter}.`);
      assert(
        await inGuide(app, `guide.querySelector('[data-test-verdict-sentence]') !== null`),
        'The Guide does not show the verdict sentence.',
      );
      assert(app.errors.length === 0, `Renderer errors: ${app.errors.join('; ')}`);
    },
  },
  {
    name: 'JRN-008 Check from the Guide publishes its run to Test results for failed and passed runs',
    example: 'none',
    proves: ['GDE-004', 'LRN-026'],
    partly: [],
    run: async (app, { root }) => {
      const lesson = lessonOf;
      const solution = readFileSync(join(packageRoot, 'projects', lesson.referenceExampleId, lesson.solutionProgram), 'utf8');
      const folder = join(root, 'guide-lesson-jrn-008');
      mkdirSync(folder);
      await app.eval(
        `(() => { const key = 'zplc-ide-settings'; const stored = JSON.parse(localStorage.getItem(key) || '{}'); const target = ` +
          `stored.settings ?? stored; target.unlockAllLessons = true; localStorage.setItem(key, JSON.stringify(stored)); })()`,
      );
      await app.cdp.command('Page.reload');
      await app.until('the Welcome screen', async () => (await app.visible(button('Open project', 'contains'))) || undefined);
      await app.cdp.command('Emulation.setFocusEmulationEnabled', { enabled: true });
      await app.cdp.command('Page.bringToFront');
      await app.click(button('Learn', 'prefix'), 'the Learn button on the Welcome screen');
      await app.until('the Learn home', async () => (await app.visible(css(`[data-learn-start="${LESSON}"]`))) || undefined);
      app.answer(folder);
      await app.click(css(`[data-learn-start="${LESSON}"]`), 'the start of the lesson');
      await practiceFromReadingPage(app);
      await app.until(
        'the Guide of the lesson',
        async () => (await app.visible(css(`${GUIDE} [data-guide-actions]`))) || undefined,
        30_000,
      );

      // 1. Failing Check from the Guide: never switches the Tests surface, names the real tab and evidence section
      await app.click(css(`${GUIDE} [data-learn-check]`), 'Check on the failing starter');
      await app.until(
        'the Guide to grade the starter as failed',
        async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-grade="failed"]') !== null`)) || undefined,
        60_000,
      );
      const gradeText = await app.eval<string>(`document.querySelector('${GUIDE} [data-learn-grade]')?.textContent ?? ''`);
      assert(gradeText.includes('Test results'), `Failed Check text does not name Test results: ${gradeText}`);
      assert(
        gradeText.includes('Scenario evidence (recorded test result)'),
        `Failed Check text does not name Scenario evidence: ${gradeText}`,
      );
      const testsSelected = await app.eval<string>(`document.getElementById('console-tab-tests')?.getAttribute('aria-selected') ?? ''`);
      assert(testsSelected !== 'true', 'Check switched to Test results on its own.');

      // 2. Follow the text literally: open Test results, find the failed assertion and the recorded table of signals
      await app.click(css('#console-tab-tests'), 'the Test results tab');
      await app.until(
        'Test results to show the failed scenario and evidence table',
        async () =>
          (await app.eval<boolean>(
            `(() => { const panel = document.querySelector('[data-test-results]'); ` +
              `return Boolean(panel && panel.querySelector('[data-test-details]') && panel.querySelector('table')); })()`,
          )) || undefined,
      );
      await app.eval(`document.querySelector('[data-test-details]')?.setAttribute('open', '')`);
      const hasSignalsTable = await app.eval<boolean>(
        `(() => { const panel = document.querySelector('[data-test-results]'); ` +
          `const text = panel?.textContent ?? ''; ` +
          `return text.includes(${JSON.stringify(lesson.requiredScenario)}) && text.includes('Scenario evidence (recorded test result)'); })()`,
      );
      assert(hasSignalsTable, 'Test results does not show the scenario evidence table after a failed Check.');

      // 3. Fix the program, Check again, and the passed run replaces the failed one
      await app.until(
        'the editor with the program',
        async () =>
          (await app.eval<boolean>(
            `(async () => { const monaco = await ${MONACO_MODULE}; return monaco.editor.getEditors().length > 0; })()`,
          )) || undefined,
        30_000,
      );
      await app.eval(
        `(async () => { const monaco = await ${MONACO_MODULE}; ` +
          `monaco.editor.getEditors()[0].getModel().setValue(${JSON.stringify(solution)}); })()`,
      );
      await app.click(css(`${GUIDE} [data-learn-check]`), 'Check on the fixed program');
      await app.until(
        'the Guide to grade the program as passed',
        async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-grade="passed"]') !== null`)) || undefined,
        60_000,
      );
      await app.until(
        'Test results to replace the failed run with the passed run',
        async () =>
          (await app.eval<boolean>(
            `document.querySelector('[data-test-results] [data-test-verdict]')?.getAttribute('data-test-verdict') === 'passed'`,
          )) || undefined,
      );
      assert(app.errors.length === 0, `Renderer errors: ${app.errors.join('; ')}`);
    },
  },
];
