/**
 * Journey 1 of spec 014 (the Learner), the automated form of JRN-005: from the Welcome screen, through the first lesson, to the
 * first plant lesson passed with its plant running. One check per step of `specs/014-zplc-2-1-release-quality/journeys.md`, and its
 * number in the message. Every action is a click, a key or typing on a visible control, found by its name; the editor is read from
 * its rendered lines (`support.ts`), so it runs on a packaged app too (ZPLC_JOURNEY_EXECUTABLE).
 *
 * ZPLC_JOURNEY_LOCALE=es first switches the language in Preferences, as a person does (`persona.ts`), and every expected text is
 * read in that language from the catalogue and the lesson index on disk (runner side; nothing is imported into the page). Under
 * ZPLC_JOURNEY_CAPTURE every step leaves its picture and measurements (`stepCapture.ts`).
 *
 * Step 11, "passes the lessons before the first plant lesson", takes the shortest way the product and `learn/index.md` give: the
 * first lesson is passed, and the switch **Unlock all lessons** of the Learn home opens the rest. The six lessons of the prerequisite
 * chain between them are not passed here.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { courseOrder } from '../../src/learn/course';
import { translatePlural } from '../../src/i18n/translate';
import { assert } from '../run-desktop-smoke';
import { button, css, NotPossible, notPossible, type App } from '../journeyApp';
import { pressMod } from '../journeyKeys';
import type { Journey, JourneyContext } from '../journeys';
import { RUN_ASSERTIONS } from '../journeys/courseText';
import { holdPushButton, plantFacts } from '../journeys/plantSupport';
import { pressCheckOnce } from '../journeys/pressCheck';
import { persona, type Persona, type Ui } from './persona';
import { connectMcp } from './mcpClient';
import { assertInstalledServerReady, journeyMcp } from './mcpServer';
import { stepShot } from './stepCapture';
import { editorText, text } from './support';

/** The person of this run: the language it works in, and the texts of the interface in the language shown. */
let you: Persona;
const say = (key: string, values?: Record<string, string | number>) => you.ui(key as Parameters<Ui>[0], values);
const GUIDE = '[data-sidebar-kind="secondary"]';
const inGuide = `document.querySelector(${JSON.stringify(GUIDE)})`;
type Entry = (typeof LESSON_INDEX.lessons)[number];

/** The control of `selector` whose name (aria-label or text) is `label`, whatever the case; `within` limits it to a region. */
const named = (selector: string, label: string, within = 'document') =>
  `[...${within}.querySelectorAll(${JSON.stringify(selector)})].find((el) => [el.getAttribute('aria-label'), el.textContent]` +
  `.some((name) => (name ?? '').trim().toLowerCase() === ${JSON.stringify(label.toLowerCase())}))`;
const tabNamed = (label: string) =>
  `[...document.querySelectorAll('[role="tab"]')].find((el) => (el.textContent ?? '').trim().startsWith(${JSON.stringify(label)}))`;
const runButton = () => button(`${say('toolbar.run.label')} (F5)`, 'prefix');
const pauseButton = () => button(`${say('toolbar.pause.label')} (F6)`, 'prefix');
const welcome = (key: string) => button(say(key), 'contains');

/** The picture and measurements of a step (or of a moment within it), under ZPLC_JOURNEY_CAPTURE. */
const shot = (app: App, step: number | string, label: string) => stepShot(app, 1, step, label);

/** Runs one step, then takes its picture; a failure names the step, and a step of the plant (14 on) that is not possible here stays so. */
export async function step(app: App, number: number, what: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    const message = `Step ${number}: ${what}: ${error instanceof Error ? error.message : String(error)}`;
    throw error instanceof NotPossible && number >= 14 ? new NotPossible(message) : new Error(message);
  }
  await shot(app, number, what);
}
const check = (number: number, condition: unknown, message: string): void => assert(condition, `Step ${number}: ${message}`);

/** The starting program of a lesson, read from its starter project on disk (runner side). */
const starter = (entry: Entry) =>
  readFileSync(join(import.meta.dir, '..', '..', 'projects', entry.starter.project, entry.starter.program), 'utf8');
const lessonText = (entry: Entry) => entry.text[you.locale];
const stageBody = (entry: Entry, key: string) => lessonText(entry).stages.find((stage) => stage.key === key)!.body;
const hint = (entry: Entry, level: number) => lessonText(entry).hints.find((item) => item.level === level)!.text;

/** What the Guide says of a passed Check of `entry`: the count is the one its Run stage gives. */
export function passedSentence(entry: Entry, locale: Persona['locale']): string {
  const { checkpoint } = entry.text.en.stages.find((stage) => stage.key === 'run')!;
  const count = RUN_ASSERTIONS.exec(checkpoint)?.[1];
  assert(count, `The Run stage of ${entry.id} no longer says how many assertions its scenario contains: ${checkpoint}`);
  return translatePlural(locale, 'learn.grade.passed.body', Number(count));
}

async function learnHome(app: App): Promise<void> {
  await app.until('the Learn home', async () => (await app.visible(css('[data-learn-home]'))) || undefined, 30_000);
}
const lessonState = (app: App, id: string) =>
  app.eval<string>(`document.querySelector('[data-learn-lesson="${id}"]')?.getAttribute('data-state') ?? ''`);

/** From the reading page of a lesson (its picture taken in step `number`) to its workspace: Practice, then the Guide beside it. */
async function practice(app: App, entry: Entry, number: number): Promise<string> {
  await app.until('the reading page', async () => (await app.visible(css('[data-learn-reading]'))) || undefined, 30_000);
  const reading = await text(app, '[data-learn-reading]');
  await shot(app, `${String(number).padStart(2, '0')}-reading`, `the reading page of ${lessonText(entry).title}`);
  const practiceLabel = await text(app, '[data-learn-reading-practice]');
  assert(
    practiceLabel.trim().toLowerCase() === say('learnReading.view.practice').toLowerCase(),
    `The reading page offers ${practiceLabel}, not ${say('learnReading.view.practice')}.`,
  );
  await app.click(css('[data-learn-reading-practice]'), 'Practice on the reading page');
  await app.until(
    'the lesson beside its workspace',
    async () => (await app.visible(css(`${GUIDE} [data-guide-stage]`))) || undefined,
    45_000,
  );
  await app.until('the starter program in the editor', async () => (await editorText(app)).includes('PROGRAM') || undefined, 30_000);
  assert((await text(app, GUIDE)).includes(lessonText(entry).title), `The Guide does not name the lesson ${lessonText(entry).title}.`);
  return reading;
}

/**
 * Whether the rendered lines are the program's: line by line, whitespace aside. While a program runs the editor draws the live values
 * after a line, so a rendered line may go on past the text of the program.
 */
const holds = (rendered: string, program: string): boolean => {
  const lines = (text: string) => text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim());
  const [shown, wanted] = [lines(rendered), lines(program)];
  while (shown.at(-1) === '') shown.pop();
  while (wanted.at(-1) === '') wanted.pop();
  return shown.length === wanted.length && wanted.every((line, index) => shown[index]!.startsWith(line));
};

/** Replaces the whole program, as a person who selects all and types does, and waits until the editor holds it. */
async function writeProgram(app: App, program: string): Promise<void> {
  // the line numbers of the editor: the text area may reach under a document beside it
  await app.click(css('.monaco-editor .margin'), 'the line numbers of the code editor');
  await pressMod(app, 'Ctrl+A');
  await app.type(program);
  await app.until('the editor to hold the program', async () => holds(await editorText(app), program) || undefined);
}

const unsaved = (app: App) =>
  app.eval<boolean>(`[...document.querySelectorAll('[id^="editor-tab-"]')].some((el) => (el.textContent ?? '').includes('*'))`);
async function save(app: App): Promise<void> {
  await pressMod(app, 'Ctrl+S');
  await app.until('the file to be saved', async () => !(await unsaved(app)) || undefined);
}

/** Presses Check in the Guide and waits for its grade: what the Guide shows, and its list of failed assertions. */
async function pressCheck(app: App): Promise<{ kind: string; text: string; failures: string }> {
  const label = say('learn.check');
  await app.until(
    `the button ${label} of the Guide, which checks the lesson`,
    () => app.eval<boolean>(`Boolean(${named('button', label, inGuide)}?.matches('[data-learn-check]'))`),
    45_000,
  );
  const { grade: kind, status } = await pressCheckOnce(app);
  assert(kind === 'passed' || kind === 'failed', `${label} gave no grade: the Guide says ${JSON.stringify(status)}`);
  return {
    kind,
    text: await app.eval<string>(`${inGuide}?.querySelector('[data-learn-grade]')?.innerText ?? ''`),
    failures: await app.eval<string>(`${inGuide}?.querySelector('[data-learn-failures]')?.innerText ?? ''`),
  };
}

/** The TRUE/FALSE value of a program output on the faceplate of the Watch tab, or null when it is not shown. */
const outputValue = (app: App, path: string) =>
  app.eval<boolean | null>(
    `(() => { const text = document.querySelector(${JSON.stringify(`[data-output="${path}"] [data-output-value]`)})?.textContent ?? ''; ` +
      `return /TRUE|FALSE/.test(text) ? text.includes('TRUE') : null; })()`,
  );

async function openWatch(app: App): Promise<void> {
  await app.click(tabNamed(say('workbench.watch.title')), `the ${say('workbench.watch.title')} tab`);
  await app.until('the Live I/O faceplate', async () => (await app.visible(css('[data-faceplate]'))) || undefined, 45_000);
}

async function pressRun(app: App): Promise<void> {
  await app.click(runButton(), 'Run (F5) on the toolbar');
  await app
    .until('the program to run', async () => (await app.visible(pauseButton())) || undefined, 90_000)
    .catch(async (error: Error) => {
      throw new Error(`${error.message}: the window says ${JSON.stringify((await app.text()).replace(/\s+/g, ' ').slice(-600))}`);
    });
}

export async function followLearner(app: App, { root, runtime }: Pick<JourneyContext, 'root' | 'runtime'>): Promise<void> {
  you = persona(app, root);
  const started = Date.now();
  const order = courseOrder(LESSON_INDEX);
  const first = order.find((lesson) => lesson.tracks.includes('simulation'))!;
  const plant = order.find((lesson) => lesson.module === 12)!;
  await you.speakChosenLanguage(() => shot(app, 0, 'Preferences on the Welcome screen, the language of the run chosen'));

  // 1-2: the download and its checksum are made outside the application
  app.note('Step 1: not run: the installer is downloaded outside the application');
  app.note('Step 2: not run: the download is checked against SHA256SUMS outside the application');

  await step(app, 3, 'the Welcome screen', async () => {
    for (const key of ['welcome.open.title', 'welcome.new.title', 'welcome.learn.title'])
      check(3, await app.visible(welcome(key)), `the Welcome screen has no ${say(key)}.`);
    check(
      3,
      (await app.text()).toLowerCase().includes(say('welcome.examples.heading').toLowerCase()),
      `the Welcome screen has no ${say('welcome.examples.heading')}.`,
    );
  });

  await step(app, 4, 'Learn opens the Learn home', async () => {
    await app.click(welcome('welcome.learn.title'), 'Learn on the Welcome screen');
    await learnHome(app);
    check(4, !(await app.visible(css('[role="toolbar"]'))), 'a project is open with the Learn home.');
    const prefix = say('learn.home.module', { number: '\u0000', title: '' }).split('\u0000')[0]!;
    const heading = new RegExp(`^${prefix}(\\d+):`, 'gim');
    const modules = new Set([...(await text(app, '[data-learn-home]')).matchAll(heading)].map(([, number]) => number));
    check(
      4,
      modules.size === LESSON_INDEX.course.modules.length,
      `the Learn home lists ${modules.size} modules, not ${LESSON_INDEX.course.modules.length}.`,
    );
    check(4, (await lessonState(app, first.id)) !== '', `the Learn home does not list ${first.id}.`);
  });

  let reading = '';
  await step(app, 5, 'Start the course makes and opens the workspace of the first lesson', async () => {
    const start = await text(app, '[data-learn-continue]');
    const expected = say('learn.home.continue.fresh', { title: lessonText(first).title });
    check(5, start.includes(expected), `the Learn home offers ${JSON.stringify(start)}, not ${JSON.stringify(expected)}.`);
    await app.click(css('[data-learn-continue]'), 'Start the course on the Learn home');
    reading = await practice(app, first, 5);
    check(5, await app.visible(css('[role="toolbar"]')), 'the workspace did not open.');
    check(5, (await editorText(app)).startsWith('PROGRAM'), 'the editor shows no program.');
  });

  const half = /HalfPeriod : TIME := (T#\d+ms)/;
  await step(app, 6, 'the first lesson: its objective and the value to change', async () => {
    const guide = await text(app, GUIDE);
    check(6, guide.includes(stageBody(first, 'objective')), `the Guide does not show the objective:\n${guide}`);
    check(6, reading.length > 0, 'the reading page was empty.');
    check(6, (await editorText(app)).match(half)?.[1] === 'T#2000ms', 'the starter does not set HalfPeriod to T#2000ms.');
    const second = lessonText(first).stages[1]!;
    await app.click(css(`${GUIDE} button[aria-label=${JSON.stringify(say('u3Guide.jump', { n: 2 }))}]`), 'Go to stage 2 in the Guide');
    await app.until(
      `the Guide to open ${second.title}`,
      async () => (await text(app, `${GUIDE} [data-guide-stage]`)).includes(second.title) || undefined,
      15_000,
    );
    const profile = join(root, 'profile');
    const lessonFolder = join(profile, 'learn-workspaces', first.id);
    const launch = journeyMcp(runtime);
    if (launch.command) assertInstalledServerReady(launch.command, lessonFolder);
    const client = await connectMcp('2025-11-25', { workspace: lessonFolder, userData: profile, ...launch });
    try {
      const current = await app.until(
        'zplc://lesson/current to name the stage on screen',
        async () => {
          const body = JSON.parse((await client.readResource('zplc://lesson/current')).text) as {
            ok?: boolean;
            lesson?: { lessonId?: string; stage?: { key?: string; title?: string } };
          };
          return body.ok === true && body.lesson?.lessonId === first.id && body.lesson.stage?.key === second.key ? body : undefined;
        },
        30_000,
      );
      check(
        6,
        current.lesson?.stage?.key === second.key,
        `zplc://lesson/current gives stage ${current.lesson?.stage?.key}, not ${second.key}.`,
      );
    } finally {
      client.close();
    }
  });

  await step(app, 7, 'Build options, then Compile', async () => {
    await app.click(button(say('toolbar.build.label')), 'Build options on the toolbar');
    await app.click(
      `[...document.querySelectorAll('[role="menuitem"]')]` +
        `.find((el) => (el.textContent ?? '').trim().startsWith(${JSON.stringify(say('toolbar.compile.text'))}))`,
      'Compile in the build menu',
    );
    // the build is done when Output reports it: built, or one of the sentences of a build that did not run
    const built = say('toolbarMsg.builtSavedWorkspaceLocally').split('{')[0]!.replace(/\.$/, '');
    const output = tabNamed(say('panel.output'));
    await app.click(output, `the ${say('panel.output')} tab`);
    const reported = await app.until(
      'a build result in Output',
      async () => {
        const shown = await text(app, '[role="tabpanel"][id^="console-panel-"]');
        return shown.includes(built) || (await app.visible(css('[role="alert"]'))) ? shown : undefined;
      },
      60_000,
    );
    check(7, reported.includes(built), `Output does not say the program was built: ${reported.slice(-400)}`);
  });

  await step(app, 8, 'Run (F5) runs the simulation with no Connect', async () => {
    check(8, !(await app.visible(button(say('workbench.terminal.connect')))), 'the toolbar offers Connect in a simulation.');
    await pressRun(app);
  });

  const lamp = `${first.starter.program.split('/').at(-1)!.split('.')[0]}.Lamp`;
  await step(app, 9, 'Watch shows the lamp turn on and off', async () => {
    await openWatch(app);
    check(9, (await text(app, '[data-faceplate]')).includes(say('faceplate.title')), 'the faceplate is not named Live I/O.');
    const seen = new Set<boolean>();
    await app.until(
      `${lamp} to turn on and off`,
      async () => {
        const value = await outputValue(app, lamp);
        if (value !== null) seen.add(value);
        return seen.size === 2 || undefined;
      },
      30_000,
    );
  });

  await step(app, 10, 'edit, save and Check: the lesson is complete', async () => {
    // the starter as it is on disk: while the program runs, the editor draws live values after its lines
    const program = starter(first).replace(half, 'HalfPeriod : TIME := T#500ms');
    await writeProgram(app, program);
    await save(app);
    const graded = await pressCheck(app);
    check(10, graded.kind === 'passed', `Check says ${graded.kind}: ${graded.text}`);
    check(10, graded.failures.trim() === '', `Check lists failed assertions: ${graded.failures}`);
    await shot(app, '10-check', 'the Guide grades the first lesson: passed');
    const sentence = passedSentence(first, you.locale);
    check(10, graded.text.includes(sentence), `the grade does not say ${JSON.stringify(sentence)}: ${graded.text}`);
    await app.click(css('[data-activity="learn"]'), 'the Learn item of the rail');
    await learnHome(app);
    check(10, (await lessonState(app, first.id)) === 'passed', `the Learn home shows ${first.id} as ${await lessonState(app, first.id)}.`);
  });

  await step(app, 11, 'the lessons before the first plant lesson', async () => {
    check(
      11,
      (await lessonState(app, plant.id)) === 'locked',
      `${plant.id} is ${await lessonState(app, plant.id)} before its prerequisites.`,
    );
    const unlock = css('[data-learn-unlock-all]');
    const name = await app.eval<string>(
      `(() => { const el = ${unlock}; ` +
        `return (el?.closest('label')?.innerText || el?.getAttribute('aria-label') || el?.textContent || '').trim(); })()`,
    );
    check(11, name.includes(say('learn.home.unlockAll')), `the switch is named ${JSON.stringify(name)}.`);
    await app.click(unlock, 'Unlock all lessons');
    await app.until(
      `${plant.id} to be startable`,
      async () => (await app.eval<boolean>(`document.querySelector('[data-learn-start="${plant.id}"]')?.disabled === false`)) || undefined,
    );
  });

  const path = (LESSON_INDEX.course.paths ?? []).find((item) => item.id === 'plant-st')!;
  const pathRegion = `[data-learn-path="${path.id}"]`;
  await step(app, 12, `the path ${path.title.en} on the Learn home`, async () => {
    const title = path.title[you.locale];
    check(12, (await text(app, `${pathRegion} summary`)).includes(title), `the Learn home has no path named ${title}.`);
    await app.click(css(`${pathRegion} summary`), `the path ${title}`);
    const next = say('learnReading.path.continue', { title: lessonText(plant).title });
    await app.until(`${next} in the path`, async () => (await app.clickable(css(`${pathRegion} [data-learn-path-continue]`))) || undefined);
    const shown = await text(app, `${pathRegion} [data-learn-path-continue]`);
    check(12, shown.trim() === next, `the path offers ${JSON.stringify(shown)}, not ${JSON.stringify(next)}.`);
  });

  await step(app, 13, 'the first plant lesson opens its workspace', async () => {
    await app.click(css(`${pathRegion} [data-learn-path-continue]`), 'Continue the path');
    await practice(app, plant, 13);
    check(13, (await editorText(app)).includes('PROGRAM BeltToSensor'), 'the editor does not show the program of the lesson.');
  });

  await step(app, 14, 'the plant beside the program', async () => {
    const panel = '[data-plant-panel]';
    await app.until('the Plant document', async () => (await app.visible(css(panel))) || undefined, 30_000);
    check(14, (await editorText(app)).includes('PROGRAM BeltToSensor'), 'the program is not beside the plant.');
    const view = named('button', say('plant.panel.view3d'));
    check(14, await app.eval<boolean>(`${view}?.getAttribute('aria-pressed') === 'true'`), 'the 3D view is not the one shown.');
    // asked here and not at the start, so the steps before it are measured on every system (a skip only where run-journeys.ts lists it)
    if (!(await app.eval<boolean>(`Boolean(document.createElement('canvas').getContext('webgl2'))`)))
      notPossible('the window has no WebGL 2, so the 3D view cannot draw; steps 3 to 13 passed, 14 to 17 were not measured');
    await app.until(
      'the 3D view to draw',
      async () =>
        (await app.eval<boolean>(
          `(() => { const gl = document.querySelector('${panel} [data-plant-canvas]')?.getContext('webgl2'); ` +
            `return Boolean(gl && !gl.isContextLost()); })()`,
        )) || undefined,
    );
    const press = say('plant.panel.press', { name: 'StartButton' });
    await app.until(`${press} in the plant`, async () => (await app.visible(button(press))) || undefined);
  });

  await step(app, 15, 'the program of the lesson', async () => {
    const [declared, statements] = /^Declare (.+?) in VAR, then write (.+)$/
      .exec(plant.text.en.hints.find((item) => item.level === 2)!.text)!
      .slice(1);
    check(15, hint(plant, 2).length > 0, 'the lesson has no second hint.');
    const program = starter(plant)
      .replace('END_VAR\n\n(* Goal', `END_VAR\nVAR ${declared}; END_VAR\n\n(* Goal`)
      .replace('END_PROGRAM', `${statements}\nEND_PROGRAM`);
    check(15, program !== starter(plant), 'the starter has another shape.');
    await writeProgram(app, program);
    await save(app);
  });

  await step(app, 16, 'Run: the box rides the belt and the belt stops at the far sensor', async () => {
    await pressRun(app);
    await holdPushButton(app, 'StartButton', 'pointer', 300);
    // the facts of the plant, in the words of the interface: which sensor is active, and how many boxes came and fell
    const active = new RegExp(`${say('plant.text.active', { names: '\u0000' }).split('\u0000')[0]}[^.]*\\bEyeFar\\b`);
    await app.until('the box at the far sensor', async () => (active.test(await plantFacts(app)) ? true : undefined), 30_000);
    const facts = await plantFacts(app);
    const counts = [say('plant.text.itemsEmitted', { count: 1 }), say('plant.text.itemsDropped', { count: 0 })];
    check(
      16,
      counts.every((count) => facts.includes(count)),
      `the box was not emitted once and kept: ${facts}`,
    );
    await openWatch(app);
    await app.until('the belt to stop', async () => (await outputValue(app, 'BeltToSensor.Run')) === false || undefined, 30_000);
  });

  await step(app, 17, 'Check passes the scenario of the scene', async () => {
    const graded = await pressCheck(app);
    check(17, graded.kind === 'passed', `Check says ${graded.kind}: ${graded.text}`);
    await shot(app, '17-check', 'the Guide grades the first plant lesson: passed, its plant running');
    const sentence = passedSentence(plant, you.locale);
    check(17, graded.text.includes(sentence), `the grade does not say ${JSON.stringify(sentence)}: ${graded.text}`);
    await app.click(css('[data-activity="learn"]'), 'the Learn item of the rail');
    await learnHome(app);
    check(17, (await lessonState(app, plant.id)) === 'passed', `the Learn home shows ${plant.id} as ${await lessonState(app, plant.id)}.`);
  });

  app.note(`the journey took ${((Date.now() - started) / 1000).toFixed(1)} s (${you.locale})`);
}

export const journeysJrn001Learner: Journey[] = [
  {
    name: 'Golden journey 1, the Learner, passes the first lesson and the first plant lesson with its plant running',
    example: 'none',
    proves: ['JRN-005'],
    partly: [],
    gl: 'software',
    run: followLearner,
  },
];
