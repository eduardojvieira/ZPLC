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

/**
 * Puts the program in the editor until the project holds it. An edit made in the moment after the editor shows and before it is
 * wired to the project is lost (nightly 47340642294, Windows): the editor's own sync puts the stored text back (CodeEditor.tsx,
 * "A kept model can be older than the store"), or the editor keeps the text while the project never hears of it, and Check then
 * grades the starter. The edit is made again until the tab of the program marks it as changed, the sign that the project holds it.
 */
async function putProgram(app: App, text: string): Promise<void> {
  await app.until(
    'the editor with the program',
    async () =>
      (await app.eval<boolean>(
        `(async () => { const monaco = await ${MONACO_MODULE}; return monaco.editor.getEditors().length > 0; })()`,
      )) || undefined,
    30_000,
  );
  await app.until('the tab to mark the edited program as changed', async () => {
    const tab = `document.querySelector('[role="tab"][aria-selected="true"][id^="editor-tab-file:"]')`;
    if ((await app.eval<string>(`${tab}?.textContent ?? ''`)).includes('*')) return true;
    await app.eval(
      `(async () => { const monaco = await ${MONACO_MODULE}; const model = monaco.editor.getEditors()[0]?.getModel(); ` +
        `if (!model) return; const text = ${JSON.stringify(text)}; if (model.getValue() === text) model.setValue(''); ` +
        `model.setValue(text); })()`,
    );
    return undefined;
  });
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
      await putProgram(app, solution);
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
      await putProgram(app, solution);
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

      // 1. Failing Check from the Guide: the run is graded, the Tests tab stays as it was, the text names the real controls
      const tab = en('u2Panel.testResults');
      const details = en('u2Tests.details.title');
      const evidence = en('console.scenarioEvidenceRecordedTest');
      const scenario = lesson.requiredScenario;
      await app.until(
        'Check to be enabled',
        async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-check]')?.disabled === false`)) || undefined,
      );
      const selectedBefore = await app.eval<string>(
        `[...document.querySelectorAll('[role="tab"][id^="console-tab-"][aria-selected="true"]')].map((tab) => tab.id).join()`,
      );
      await app.click(css(`${GUIDE} [data-learn-check]`), 'Check on the failing starter');
      await app.until(
        'the Guide to grade the starter as failed',
        async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-grade="failed"]') !== null`)) || undefined,
        60_000,
      );
      const gradeText = await app.eval<string>(`document.querySelector('${GUIDE} [data-learn-grade]')?.textContent ?? ''`);
      for (const label of [tab, details, evidence])
        assert(gradeText.includes(label), `The failed Check text does not name "${label}": ${gradeText}`);
      const selectedAfter = await app.eval<string>(
        `[...document.querySelectorAll('[role="tab"][id^="console-tab-"][aria-selected="true"]')].map((tab) => tab.id).join()`,
      );
      assert(selectedAfter === selectedBefore, `Check changed the console tab: ${selectedBefore} then ${selectedAfter}.`);

      // 2. Follow the text literally: the Test results tab, then Details, then the scenario evidence of the failed run
      await app.click(css('#console-tab-tests'), `the ${tab} tab`);
      await app.until(
        `${tab} to show the run of the Check`,
        async () => (await app.visible(css('[data-test-results] [data-test-details] > summary'))) || undefined,
      );
      if (!(await app.eval<boolean>(`document.querySelector('[data-test-results] [data-test-details]')?.open === true`)))
        await app.click(css('[data-test-results] [data-test-details] > summary'), details);
      const failedRun = await app.eval<string>(
        `JSON.stringify((() => { const panel = document.querySelector('[data-test-results]'); ` +
          `const section = [...panel.querySelectorAll('[data-test-details] details')].find((el) => ` +
          `el.querySelector(':scope > summary')?.textContent === ${JSON.stringify(evidence)}); ` +
          `const captions = [...(section?.querySelectorAll('caption') ?? [])].map((el) => el.textContent); ` +
          `return { verdict: panel.querySelector('[data-test-verdict]')?.getAttribute('data-verdict'), open: section?.open, captions, ` +
          `failedRows: [...(section?.querySelectorAll('tbody tr') ?? [])].filter((row) => row.children[1]?.textContent === ` +
          `${JSON.stringify(en('console.failed'))}).length, signals: section?.querySelectorAll('thead th').length ?? 0 }; })())`,
      );
      const seen = JSON.parse(failedRun) as { verdict?: string; open?: boolean; captions: string[]; failedRows: number; signals: number };
      assert(seen.verdict === 'failed', `${tab} does not show the failed run: ${failedRun}`);
      assert(seen.open === true, `${evidence} is not open on the failed run: ${failedRun}`);
      assert(
        seen.captions.includes(translate('en', 'console.recordedAssertionsFor', { id: scenario })) &&
          seen.captions.includes(translate('en', 'console.recordedSampledTimelineFor', { id: scenario })),
        `${evidence} does not hold the assertions and the recorded signals of ${scenario}: ${failedRun}`,
      );
      assert(seen.failedRows > 0, `${evidence} lists no failed assertion: ${failedRun}`);

      // 3. Fix the program, Check again (it saves the program), and the passed run replaces the failed one
      await putProgram(app, solution);
      await app.until(
        'Check to be enabled on the fixed program',
        async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-check]')?.disabled === false`)) || undefined,
      );
      await app.click(css(`${GUIDE} [data-learn-check]`), 'Check on the fixed program');
      await app.until(
        'the Guide to grade the program as passed',
        async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-grade="passed"]') !== null`)) || undefined,
        60_000,
      );
      await app.until(
        `${tab} to replace the failed run with the passed run`,
        async () =>
          (await app.eval<boolean>(
            `(() => { const panel = document.querySelector('[data-test-results]'); ` +
              `return panel?.querySelector('[data-test-verdict]')?.getAttribute('data-verdict') === 'passed' && ` +
              `panel.querySelector('[data-test-older]') === null; })()`,
          )) || undefined,
      );
      assert(app.errors.length === 0, `Renderer errors: ${app.errors.join('; ')}`);
    },
  },
];
