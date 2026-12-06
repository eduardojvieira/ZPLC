/**
 * Golden journey 3 of spec 014 (the Teacher), in its automated form (JRN-005): the steps of `journeys.md` ("JRN-001, journey
 * 3: Teacher"), each checked under its number, with the actions of a person only: clicks, keys and typing on visible controls,
 * found by their names, and no module of the development server, so it runs on a packaged app too.
 *
 * ZPLC_JOURNEY_LOCALE=es walks it in Spanish: the language is chosen in Preferences first, and every expected text comes from
 * the catalogues of the interface and the Spanish pages of the documentation. The "second computer" of steps 10 and 11 is a
 * second application on a user-data folder, persistence folder and HOME of its own.
 *
 * Steps 1 and 2 (the download and its checksum) happen before the application starts: the run begins at the installed app.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { trustedDevelopmentRendererUrl } from '../../electron/security';
import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { translate } from '../../src/i18n/translate';
import { buildCourseView, courseOrder } from '../../src/learn/course';
import { assert, packageRoot, smokeVitePort } from '../run-desktop-smoke';
import { button, css, journeyExecutable, launchApp, type App } from '../journeyApp';
import { pressMod } from '../journeyKeys';
import type { Journey } from '../journeys';

type Key = Parameters<typeof translate>[1];
const locale: 'en' | 'es' = process.env.ZPLC_JOURNEY_LOCALE === 'es' ? 'es' : 'en';
const t = (key: Key, values?: Record<string, string | number>) => translate(locale, key, values);
const repository = join(packageRoot, '..', '..');
const docsPage = (path: string) =>
  readFileSync(join(repository, 'docs', locale === 'es' ? 'i18n/es/docusaurus-plugin-content-docs/current' : 'docs', path), 'utf8');
const GUIDE = '[data-sidebar-kind="secondary"]';
const HOME = '[data-learn-home]';
const FIRST = courseOrder(LESSON_INDEX)[0]!.id;
const firstEntry = LESSON_INDEX.lessons.find(({ id }) => id === FIRST)!;
const solution = readFileSync(join(packageRoot, 'projects', firstEntry.solution.project, firstEntry.solution.program), 'utf8');

const homeText = (app: App) => app.eval<string>(`document.querySelector('${HOME}')?.innerText ?? ''`);
const stateOf = (app: App, id: string) =>
  app.eval<string | null>(`document.querySelector('[data-learn-lesson="${id}"]')?.getAttribute('data-state') ?? null`);
/** A switch of the Learn home by its visible name. */
const switchNamed = (name: string) =>
  `[...document.querySelectorAll('${HOME} [role="switch"], ${HOME} input[type="checkbox"]')].find((el) => ` +
  `(el.labels?.[0]?.textContent ?? el.getAttribute('aria-label') ?? '').includes(${JSON.stringify(name)}))`;

/** Step 3 under ZPLC_JOURNEY_LOCALE=es: Preferences on the Welcome screen, Language, Español, back to the start. */
async function chooseSpanish(app: App): Promise<void> {
  await app.click(button(translate('en', 'welcome.preferences.open')), 'Preferences on the Welcome screen');
  // the field named Language (its name changes to Idioma as soon as Español is chosen)
  const select = `document.querySelector('select[data-setting="language"]')`;
  await app.until('the Language field', async () => (await app.visible(select)) || undefined);
  assert(
    (await app.eval<string>(`${select}?.labels?.[0]?.textContent?.trim() ?? ''`)) === translate('en', 'preferences.language'),
    'Step 3: Preferences has no field named Language.',
  );
  await app.click(`${select}.labels[0]`, 'the Language label');
  for (let step = 0; step < 4 && (await app.eval<string>(`${select}.value`)) !== 'es'; step++) await app.press('ArrowDown');
  await app.until('Preferences in Spanish', async () => (await app.visible(button(translate('es', 'preferences.back')))) || undefined);
  await app.click(button(translate('es', 'preferences.back')), 'Volver al inicio');
}

/** A lesson with a reading page opens on it: Practice closes it and opens the workbench, as a reader does. */
async function practice(app: App, id: string): Promise<void> {
  if (LESSON_INDEX.lessons.find((lesson) => lesson.id === id)?.reading) {
    await app.until('the reading page', async () => (await app.visible(css('[data-learn-reading-practice]'))) || undefined, 30_000);
    await app.click(css('[data-learn-reading-practice]'), 'Practice on the reading page');
  }
  await app.until('the Guide of the lesson', async () => (await app.visible(css(`${GUIDE} [data-learn-check]`))) || undefined, 30_000);
}

async function openLearnHome(app: App): Promise<void> {
  await app.until('the Welcome screen', async () => (await app.visible(button(t('welcome.preferences.open')))) || undefined, 30_000);
  await app.click(button(t('welcome.learn.title'), 'prefix'), 'Learn on the Welcome screen');
  await app.until('the Learn home', async () => (await app.visible(css(HOME))) || undefined);
  await app.until('the progress read', async () => !(await homeText(app)).includes(t('learn.home.loading')) || undefined);
}

/** The second computer: another application with its own user-data folder, persistence folder and HOME. */
async function secondComputer(root: string, runtime: string) {
  const other = mkdtempSync(join(root, 'second-computer-'));
  const home = join(other, 'home');
  mkdirSync(home);
  const executable = journeyExecutable();
  const vitePort = smokeVitePort();
  const harness = executable
    ? { vitePort: 0, rendererUrl: '', runtime, output: [], executable }
    : { vitePort, rendererUrl: trustedDevelopmentRendererUrl(vitePort), runtime, output: [] };
  return launchApp(harness, other, { HOME: home });
}

export const journeysJrn003Teacher: Journey[] = [
  {
    name: 'Golden journey 3, the Teacher: the course, a path, hidden solutions, a checked progress file on a second computer (JRN-005)',
    example: 'none',
    proves: [],
    partly: ['JRN-005'],
    run: async (app, { root, runtime }) => {
      app.note('Steps 1 and 2 (download, checksum) come before the app starts: the run begins at the installed app.');
      await app.cdp.command('Emulation.setFocusEmulationEnabled', { enabled: true });
      if (locale === 'es') {
        await app.until('the Welcome screen', async () => (await app.visible(button('Preferences'))) || undefined, 30_000);
        await chooseSpanish(app);
      }
      const view = buildCourseView(LESSON_INDEX, null, { locale, unlockAll: false });

      // 3. Learn on the Welcome screen: the Learn home lists the modules, each with its level and its time.
      await openLearnHome(app);
      const shown = await homeText(app);
      const modules = await app.eval<number>(`document.querySelectorAll('[data-learn-module]').length`);
      const missingMeta = view.modules
        .filter((module) => module.lessons.length > 0)
        .map((module) => {
          const level = t(`learn.level.${module.level}` as Key);
          return module.requires === null
            ? t('learn.home.moduleMetaFirst', { level, minutes: module.estimatedMinutes })
            : t('learn.home.moduleMeta', { level, requires: module.requires, minutes: module.estimatedMinutes });
        })
        .filter((meta) => !shown.includes(meta));
      assert(
        modules === view.modules.length && missingMeta.length === 0,
        `Step 3: the Learn home lists ${modules} of ${view.modules.length} modules; without level and time: ${missingMeta.join(' | ')}`,
      );

      // 4. What the course holds, as learn/index.md gives it: the lessons, the three levels and the paths.
      const index = docsPage('learn/index.md');
      const documented = Number(/\|\s*(?:Lessons|Lecciones)\s*\|\s*(\d+)/.exec(index)?.[1]);
      assert(
        shown.includes(t('learn.home.progress', { passed: 0, total: view.total })) && documented === view.total,
        `Step 4: the home does not count ${view.total} lessons, or learn/index.md says ${documented}.`,
      );
      const levels = (['foundation', 'intermediate', 'advanced'] as const).map((level) => t(`learn.level.${level}`));
      const paths = await app.eval<string[]>(
        `[...document.querySelectorAll('[data-learn-path] h3')].map((el) => el.textContent?.trim() ?? '')`,
      );
      assert(
        levels.every((level) => shown.includes(level)) &&
          paths.length === view.paths.length &&
          view.paths.every((path) => paths.includes(path.title) && index.includes(path.title)),
        `Step 4: the home shows the paths ${JSON.stringify(paths)}; learn/index.md names ` +
          `${JSON.stringify(view.paths.filter((path) => !index.includes(path.title)).map((path) => path.title))} nowhere, or a level is missing.`,
      );

      // 5. The outline to hand out: the Course outline page of the documentation, which a browser prints; educators.md sends the
      // teacher there. The page lists every module of the course the home shows.
      const educators = docsPage('learn/educators.md');
      const outline = docsPage('learn/course-outline.md');
      const notInOutline = view.modules.filter((module) => !outline.includes(module.title)).map((module) => module.title);
      assert(
        educators.includes('./course-outline.md') && notInOutline.length === 0,
        `Step 5: educators.md does not send the teacher to the course outline page, or it lacks ${notInOutline.join(', ')}.`,
      );

      // 6. A path for the class: its region opens on the home, lists its lessons, and offers to start it.
      const path = view.paths[0]!;
      await app.click(css(`[data-learn-path="${path.id}"] summary`), `the path ${path.title}`);
      await app.until(
        `the lessons of ${path.title}`,
        async () => (await app.visible(css(`[data-learn-path="${path.id}"] [data-learn-path-lesson]`))) || undefined,
      );
      const pathLessons = await app.eval<number>(
        `document.querySelectorAll('[data-learn-path="${path.id}"] [data-learn-path-lesson]').length`,
      );
      const firstOfPath = view.titles[path.lessons[0]!.id] ?? path.lessons[0]!.id;
      assert(
        pathLessons === path.lessons.length &&
          (await app.visible(button(t('learnReading.path.continue', { title: firstOfPath })))) &&
          educators.includes(path.title),
        `Step 6: the path shows ${pathLessons} of ${path.lessons.length} lessons, does not offer to start at ${firstOfPath}, ` +
          `or educators.md does not say how a class takes it.`,
      );

      // 7. Classroom: hide reference solutions. The home announces it; the lesson then offers no solution and says why.
      await app.click(switchNamed(t('learn.home.hideSolutions')), t('learn.home.hideSolutions'));
      await app.until(
        'the announcement',
        async () =>
          ((await app.eval<boolean>(`${switchNamed(t('learn.home.hideSolutions'))}?.checked === true`)) &&
            (await app.eval<string>('document.body.innerText')).includes(t('learn.home.hideSolutions.on'))) ||
          undefined,
      );
      await app.click(button(t('learn.home.continue.fresh', { title: view.titles[FIRST] ?? FIRST })), 'Start the course');
      await practice(app, FIRST);
      await app.until('the Guide of the lesson', async () => (await app.visible(css(`${GUIDE} [data-learn-check]`))) || undefined, 30_000);
      const guideText = () => app.eval<string>(`document.querySelector('${GUIDE}')?.innerText ?? ''`);
      await app.until('the classroom notice in the Guide', async () => {
        if ((await guideText()).includes(t('learn.solutionsHidden'))) return true;
        // the notice sits with the hints: go on to the next stage, as a reader does
        const next = `[...document.querySelectorAll('${GUIDE} button')].find((el) => /^(Next|Siguiente)/.test(el.textContent?.trim() ?? ''))`;
        if (await app.clickable(next)) await app.click(next, 'the next stage');
        return undefined;
      });
      assert(
        !(await app.visible(css(`${GUIDE} [data-learn-show-solution]`))),
        'Step 7: the Guide offers the reference solution while the classroom setting is on.',
      );

      // 8. The learner works: the program in the editor (pasted, saved), Check, a pass; then Export progress on the Learn home.
      await app.until(
        'the tab to mark the edited program as changed',
        async () => {
          const tab = `document.querySelector('[role="tab"][aria-selected="true"][id^="editor-tab-file:"]')`;
          if ((await app.eval<string>(`${tab}?.textContent ?? ''`)).includes('*')) return true;
          await app.click(css('.monaco-editor .view-lines'), 'the code editor');
          await pressMod(app, 'Ctrl+A');
          await app.type(solution);
          return undefined;
        },
        30_000,
      );
      await pressMod(app, 'Ctrl+S');
      await app.until('Check to be enabled', async () => (await app.clickable(css(`${GUIDE} [data-learn-check]`))) || undefined);
      await app.click(css(`${GUIDE} [data-learn-check]`), t('learn.check'));
      await app.until(
        'the lesson to pass',
        async () => (await app.eval<boolean>(`document.querySelector('${GUIDE} [data-learn-grade="passed"]') !== null`)) || undefined,
        60_000,
      );
      await app.click(css('[data-activity="learn"]'), 'the Learn item of the rail');
      await app.until('the Learn home', async () => (await app.visible(css(HOME))) || undefined);
      await app.until('the lesson passed on the home', async () => (await stateOf(app, FIRST)) === 'passed' || undefined);
      const downloads = join(root, 'downloads');
      mkdirSync(downloads);
      await app.cdp.command('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
      await app.click(button(t('learn.exportProgress')), t('learn.exportProgress'));
      const exported = join(downloads, 'zplc-learn-progress.v2.json');
      await app.until('the exported file', () => existsSync(exported) || undefined);
      await app.until('Progress exported', async () => (await homeText(app)).includes(t('learn.progressExported')) || undefined);
      const document_ = JSON.parse(readFileSync(exported, 'utf8')) as { kind: string; lessons: Record<string, { state: string }> };
      assert(
        document_.kind === 'zplc-learn-progress' && document_.lessons[FIRST]?.state === 'passed',
        `Step 8: the exported file does not hold the passed lesson: ${JSON.stringify(document_).slice(0, 300)}`,
      );

      // 9. The teacher checks the file with the command of educators.md: a line per lesson, then ok.
      const verify = Bun.spawnSync([process.execPath, 'tools/ci/learn-educator.ts', 'verify', exported], { cwd: repository });
      const lines = verify.stdout.toString().trim().split('\n');
      assert(
        verify.exitCode === 0 &&
          lines.includes(`${FIRST}: verified`) &&
          lines.at(-1) === 'ok: no grade record disagrees with the lesson hashes',
        `Step 9: learn-educator verify answered ${verify.exitCode}: ${verify.stdout.toString()}${verify.stderr.toString()}`,
      );

      // 10. The second computer: a lesson of its own started there, then Import progress and the file.
      const second = await secondComputer(root, runtime);
      try {
        const other = second.app;
        await other.cdp.command('Emulation.setFocusEmulationEnabled', { enabled: true });
        if (locale === 'es') {
          await other.until('the Welcome screen', async () => (await other.visible(button('Preferences'))) || undefined, 30_000);
          await chooseSpanish(other);
        }
        await openLearnHome(other);
        const ladder = view.paths[0]!;
        const ladderFirst = ladder.lessons[0]!.id;
        await other.click(css(`[data-learn-path="${ladder.id}"] summary`), `the path ${ladder.title}`);
        await other.click(
          button(t('learnReading.path.continue', { title: view.titles[ladderFirst] ?? ladderFirst })),
          `Continue the path ${ladder.title}`,
        );
        await practice(other, ladderFirst);
        await other.click(css('[data-activity="learn"]'), 'the Learn item of the rail');
        await other.until('the Learn home', async () => (await other.visible(css(HOME))) || undefined);
        await other.until('the lesson started there', async () => (await stateOf(other, ladderFirst)) === 'in-progress' || undefined);
        await other.cdp.command('Page.setInterceptFileChooserDialog', { enabled: true });
        const chooser = new Promise<number>((resolve) =>
          other.cdp.on('Page.fileChooserOpened', (params) => resolve((params as { backendNodeId: number }).backendNodeId)),
        );
        await other.click(button(t('learn.importProgress')), t('learn.importProgress'));
        const backendNodeId = await Promise.race([chooser, Bun.sleep(20_000).then(() => 0)]);
        assert(backendNodeId !== 0, 'Step 10: Import progress opened no file chooser.');
        await other.cdp.command('DOM.setFileInputFiles', { backendNodeId, files: [exported] });
        await other.until(
          'Progress imported and merged',
          async () => (await homeText(other)).includes(t('learn.progressImportedAndMerged')) || undefined,
        );

        // 11. The lessons of the learner show as passed there, and what that computer had is kept (the import merges).
        await other.until('the imported lesson passed', async () => (await stateOf(other, FIRST)) === 'passed' || undefined);
        const inPath = await other.eval<string[]>(
          `[...document.querySelectorAll('[data-learn-path-lesson="${FIRST}"]')].map((el) => el.getAttribute('data-state'))`,
        );
        assert(
          inPath.length > 0 &&
            inPath.every((state) => state === 'passed') &&
            (await stateOf(other, ladderFirst)) === 'in-progress' &&
            (await homeText(other)).includes(t('learn.home.progress', { passed: 1, total: view.total })),
          `Step 11: after the import the lesson of the second computer is ${await stateOf(other, ladderFirst)}, the paths show ` +
            `the imported lesson as ${JSON.stringify(inPath)}, or the home does not count one lesson passed.`,
        );
      } finally {
        await second.stop();
      }
    },
  },
];
