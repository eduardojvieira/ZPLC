/**
 * CRS-025: the first lesson of the course and the first plant lesson are followed word for word, in a real Studio window, until Learn
 * shows each as passed (spec 012, plan-crs.md T7).
 *
 * "Word for word" means: the journey reads the English text of the lesson from the generated index (the text Learn shows), walks the
 * stages in the Guide with Next and Back, and does what each sentence says through the control the sentence names. The name of a
 * control, a file or a value is taken out of the sentence itself, never written in the journey; a fragment the journey quotes must be
 * in the text, or the journey fails and says which one is gone. A sentence that cannot be followed stops the journey and is named in
 * its message.
 */
import { assert, MONACO_MODULE } from '../run-desktop-smoke';
import { button, css, notPossible, type App } from '../journeyApp';
import { pressMod } from '../journeyKeys';
import { pause } from '../journeyTiming';
import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { courseOrder } from '../../src/learn/course';
import { translate, translatePlural } from '../../src/i18n/translate';
import { practiceFromReading } from './learnReading';
import { holdPushButton, plantFacts } from './plantSupport';

const GUIDE = '[data-sidebar-kind="secondary"]';
type Entry = (typeof LESSON_INDEX.lessons)[number];

// ---------------------------------------------------------------------------------------------------------------------
// The text of a lesson, and the sentences the journey follows
// ---------------------------------------------------------------------------------------------------------------------

/** The sentence of `body` that holds `fragment` (sentences end at a full stop followed by a space or the end). */
const sentenceWith = (body: string, fragment: string): string =>
  body.split(/(?<=[.?!])\s+/).find((sentence) => sentence.includes(fragment)) ?? fragment;

/** A length of time the text writes in words. */
function milliseconds(words: string): number {
  const found = { 'half a second': 500, 'one second': 1000, 'two seconds': 2000 }[words];
  assert(found, `The text says ${JSON.stringify(words)}, a length of time the journey does not know.`);
  return found;
}

interface Reader {
  entry: Entry;
  /** The text of a stage as the index holds it (the text Learn shows). */
  stage(key: string): { key: string; title: string; body: string; checkpoint: string };
  /** The whole sentence that holds `fragment`; fails, naming the fragment, when the stage no longer says it. */
  say(stage: string, fragment: string): string;
  /** What `pattern` captures in the stage; fails, naming the pattern, when the stage no longer matches. */
  take(stage: string, pattern: RegExp): string[];
  /** What `pattern` captures in the checkpoint of the stage. */
  checkpoint(stage: string, pattern: RegExp): string[];
  /** What `pattern` captures in the reading page of the lesson. */
  reading(pattern: RegExp): string[];
  hint(level: number): string;
}

function reader(id: string): Reader {
  const entry = LESSON_INDEX.lessons.find((lesson) => lesson.id === id);
  assert(entry, `The lesson ${id} is not in the generated index.`);
  const stage = (key: string) => {
    const found = entry.text.en.stages.find((candidate) => candidate.key === key);
    assert(found, `The lesson ${id} has no stage ${key}.`);
    return found as { key: string; title: string; body: string; checkpoint: string };
  };
  return {
    entry,
    stage,
    say(key, fragment) {
      const { body } = stage(key);
      assert(
        body.includes(fragment),
        `The fragment ${JSON.stringify(fragment)} is gone from the stage ${key} of ${id}: the text changed, and the journey follows ` +
          `words that are no longer there.`,
      );
      return sentenceWith(body, fragment);
    },
    take(key, pattern) {
      const { body } = stage(key);
      const match = pattern.exec(body);
      assert(match, `The stage ${key} of ${id} no longer matches ${pattern}: the text changed.\n${body}`);
      return match.slice(1);
    },
    checkpoint(key, pattern) {
      const { checkpoint } = stage(key);
      const match = pattern.exec(checkpoint);
      assert(match, `The checkpoint of ${key} in ${id} no longer matches ${pattern}: the text changed.\n${checkpoint}`);
      return match.slice(1);
    },
    reading(pattern) {
      const match = pattern.exec(entry.reading?.en ?? '');
      assert(match, `The reading page of ${id} no longer matches ${pattern}: the text changed.`);
      return match.slice(1);
    },
    hint(level) {
      const found = entry.text.en.hints.find((candidate) => candidate.level === level);
      assert(found, `The lesson ${id} has no hint ${level}.`);
      return found.text;
    },
  };
}

/** Runs one step of a stage; a failure names the sentence that could not be followed. */
async function follow(lesson: Reader, stage: string, sentence: string, step: () => Promise<void>): Promise<void> {
  try {
    await step();
  } catch (error) {
    throw new Error(
      `The sentence ${JSON.stringify(sentence)} (stage ${stage} of ${lesson.entry.id}) could not be followed: ` +
        `${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// What a person does in Studio
// ---------------------------------------------------------------------------------------------------------------------

const lower = (text: string) => JSON.stringify(text.toLowerCase());
/** The control of `selector` whose name (aria-label or text) is `label`, whatever the case; `within` limits it to a region. */
const named = (selector: string, label: string, within = 'document') =>
  `[...${within}.querySelectorAll(${JSON.stringify(selector)})].find((el) => ` +
  `[el.getAttribute('aria-label'), el.textContent].some((name) => (name ?? '').trim().toLowerCase() === ${lower(label)}))`;
/** A tab whose name starts with `label`, whatever the case (the tab of the Trace says how many samples it holds). */
const tabNamed = (label: string) =>
  `[...document.querySelectorAll('[role="tab"]')].find((el) => ` +
  `[el.getAttribute('aria-label'), el.textContent].some((name) => (name ?? '').trim().toLowerCase().startsWith(${lower(label)})))`;
const inGuide = `document.querySelector(${JSON.stringify(GUIDE)})`;
const guideButton = (label: string) => named('button', label, inGuide);

const guideText = (app: App) => app.eval<string>(`${inGuide}?.querySelector('[data-guide-stage]')?.innerText ?? ''`);

/** Moves to the stage with Next (or Back) until the Guide shows its title and its text. */
async function openStage(app: App, lesson: Reader, key: string): Promise<void> {
  const keys = lesson.entry.text.en.stages.map((stage) => stage.key);
  const target = keys.indexOf(key);
  assert(target >= 0, `The lesson ${lesson.entry.id} has no stage ${key}.`);
  const shown = async () => {
    const text = await guideText(app);
    return keys.findIndex(
      (candidate) => text.includes(`${lesson.stage(candidate).title}\n`) || text.startsWith(lesson.stage(candidate).title),
    );
  };
  for (let guard = 0; guard < keys.length * 2 && (await shown()) !== target; guard += 1) {
    const forward = (await shown()) < target;
    const control = guideButton(translate('en', forward ? 'u3Guide.next' : 'u3Guide.back'));
    await app.click(control, `${forward ? 'Next' : 'Back'} in the Guide`);
    await pause(150);
  }
  assert((await shown()) === target, `The Guide does not show the stage ${key}: ${await guideText(app)}`);
  const stage = lesson.stage(key);
  const text = await guideText(app);
  assert(text.includes(stage.body), `The Guide shows the stage ${key} with other words than the text of the lesson:\n${text}`);
  // the checkpoint is behind a disclosure of the stage: opened as a person does, it reads what the index says
  await app.click(`${inGuide}?.querySelector('[data-guide-stage] summary')`, `the expected checkpoint of ${stage.title}`);
  await app.until(`the checkpoint of ${stage.title}`, async () => ((await guideText(app)).includes(stage.checkpoint) ? true : undefined));
}

/** The editor's text, and its commands. */
const monaco = <T>(app: App, body: string) =>
  app.eval<T>(`(async () => { const monaco = await ${MONACO_MODULE}; const editor = monaco.editor.getEditors()[0]; ${body} })()`);
const editorText = (app: App) => monaco<string>(app, 'return editor?.getModel()?.getValue() ?? "";');

/** Selects the first occurrence of `find` in the open file (or the place just before it) and gives the editor the focus. */
async function select(app: App, find: string, where: 'text' | 'before'): Promise<void> {
  const found = await monaco<boolean>(
    app,
    `const match = editor?.getModel()?.findMatches(${JSON.stringify(find)}, false, false, true, null, false)[0]; if (!match) return ` +
      `false; ` +
      `editor.focus(); editor.setSelection(${where === 'text' ? 'match.range' : 'match.range.collapseToStart()'}); return true;`,
  );
  assert(found, `The open file has no ${JSON.stringify(find)} to put the cursor on.`);
}

/** Types `text` in the editor, as a person does, and waits until the editor holds it. */
async function typeInEditor(app: App, text: string): Promise<void> {
  await app.type(text);
  await app.until(
    `${JSON.stringify(text.slice(0, 40))} in the editor`,
    async () => (await editorText(app)).includes(text.trim()) || undefined,
  );
}

async function save(app: App): Promise<void> {
  await pressMod(app, 'Ctrl+S');
  await app.until('the file to be saved (no unsaved mark on its tab)', async () => !(await unsaved(app)) || undefined);
}

/** The grade the Guide shows, its failed assertions and the sentence that tells how many there were. */
const grade = (app: App) => app.eval<string>(`${inGuide}?.querySelector('[data-learn-grade]')?.getAttribute('data-learn-grade') ?? 'none'`);
/** The failed assertions alone: the rest of the grade holds the fault of the lesson, the same text whatever failed. */
const gradeFailures = (app: App) => app.eval<string>(`${inGuide}?.querySelector('[data-learn-failures]')?.innerText ?? ''`);
const gradeText = (app: App) => app.eval<string>(`${inGuide}?.querySelector('[data-learn-grade]')?.innerText ?? ''`);

/** Presses Check (the button the text names) in the Guide and waits for its verdict. */
async function pressCheck(app: App, label: string): Promise<{ kind: string; text: string; failures: string }> {
  const refusal = () => app.eval<string>(`${inGuide}?.querySelector('[data-learn-check-status]')?.innerText ?? ''`);
  const before = await app.eval<number>(`Date.now()`);
  await app.until(
    `${label} to be enabled`,
    async () => (await app.eval<boolean>(`${named('button', label, inGuide)}?.disabled === false`)) || undefined,
    45_000,
  );
  await app.click(named('button', label, inGuide), `${label} in the Guide`);
  await app.until(
    `the verdict of ${label}`,
    async () => {
      const kind = await grade(app);
      const running = await app.eval<boolean>(`${named('button', label, inGuide)}?.getAttribute('aria-disabled') === 'true'`);
      const waited = (await app.eval<number>(`Date.now()`)) - before > 1500;
      // a program that does not build is refused with a sentence in the status line, and no grade follows
      return !running && waited && (kind === 'passed' || kind === 'failed' || (await refusal()) !== '') ? kind : undefined;
    },
    120_000,
  );
  return { kind: await grade(app), text: `${await gradeText(app)} ${await refusal()}`.trim(), failures: await gradeFailures(app) };
}

/** The sentence of a passed Check, with the number of assertions the text gives. */
const passedSentence = (asserts: string) => translatePlural('en', 'learn.grade.passed.body', Number(asserts));

/** Whether the open file has changes that are not saved (the mark of its tab). */
const unsaved = (app: App) =>
  app.eval<boolean>(`[...document.querySelectorAll('[id^="editor-tab-"]')].some((el) => (el.textContent ?? '').includes('*'))`);

/** The lesson text of a hint, revealed as a person does: its button in the Guide, then read on the screen. */
async function revealHint(app: App, lesson: Reader, level: number): Promise<string> {
  const name = translate('en', 'learn.hint', { value: level });
  await app.click(named('summary', name, inGuide), `${name} in the Guide`);
  const shown = await app.until(
    `${name} to show its text`,
    async () =>
      (await app.eval<string | null>(
        `(() => { const summary = ${named('summary', name, inGuide)}; return summary?.parentElement?.open ? ` +
          `summary.parentElement.querySelector('p')?.innerText ?? null : null; })()`,
      )) ?? undefined,
  );
  assert(shown === lesson.hint(level), `${name} shows other words than the text of the lesson: ${shown}`);
  return shown;
}

// ---------------------------------------------------------------------------------------------------------------------
// The toolbar, the Watch tab and the Learn home
// ---------------------------------------------------------------------------------------------------------------------

/** Presses the toolbar button the text names, then waits for the run to start. */
async function pressRun(app: App, label: string): Promise<string[]> {
  // the notices the window shows while the press works: every text that appears in a status, alert or live region
  await app.eval(
    `(() => { const seen = new Set(); window.__zplcNotices = seen; const take = () => { for (const el of ` +
      `document.querySelectorAll('[role="status"], [role="alert"], [aria-live]')) ` +
      `{ const text = (el.innerText ?? '').trim(); if (text) seen.add(text); } }; new MutationObserver(take).observe(document.body, { ` +
      `subtree: true, childList: true, characterData: true }); take(); })()`,
  );
  await app.click(button(label, 'prefix'), `${label} on the toolbar`);
  await app
    .until('the program to run', async () => (await app.visible(button('Pause (F6)', 'prefix'))) || undefined, 90_000)
    .catch(async (error: Error) => {
      throw new Error(`${error.message}: the window says ${JSON.stringify((await app.text()).replace(/\s+/g, ' ').slice(-600))}`);
    });
  return await app.eval<string[]>(`[...(window.__zplcNotices ?? [])]`);
}

interface Sample {
  t: number;
  v: boolean;
}

/**
 * Starts recording, in the page, a TRUE/FALSE reading (`expression` yields the text the screen shows, or an empty text), a change at a
 * time with the time of the page's clock, so that the times between changes are read from what the screen showed.
 */
async function record(app: App, name: string, expression: string): Promise<void> {
  await app.eval(
    `(() => { const all = (window.__zplcRecordings ??= {}); if ` +
      `(all[${JSON.stringify(name)}]) clearInterval(all[${JSON.stringify(name)}].timer); ` +
      `const seen = []; const read = () => { ${expression} }; ` +
      // journey-time: this 20 ms is the sampling of the page, not a wait of the journey
      `const timer = setInterval(() => { const now = read(); if (now === null) return; ` +
      `if (seen.length === 0 || seen[seen.length - 1].v !== now) seen.push({ t: performance.now(), v: now }); }, 20); ` +
      `all[${JSON.stringify(name)}] = { seen, timer }; })()`,
  );
}
/** The faceplate value of an output of a program, read from the Watch tab. */
const outputOf = (program: string, output: string) =>
  `const text = document.querySelector(${JSON.stringify(
    `[data-output="${program}.${output}"] [data-output-value]`,
  )})?.textContent ?? ''; ` + `return /TRUE|FALSE/.test(text) ? text.includes('TRUE') : null;`;
const recordOutput = (app: App, program: string, output: string) => record(app, output, outputOf(program, output));
const recorded = (app: App, name: string) => app.eval<Sample[]>(`window.__zplcRecordings?.[${JSON.stringify(name)}]?.seen ?? []`);

/** A row of the recorded trace: its time and the signals, by the name the table gives them. */
interface TraceRow {
  ms: number;
  values: Record<string, boolean>;
}

/** The way to the trace that Observe gives, each control named by the sentence; what the table on the screen says. */
async function openRecordedTrace(app: App, lesson: Reader): Promise<TraceRow[]> {
  const [activity, runAll, tab, details, evidence] = lesson.take(
    'observe',
    /open (\w+) at the left edge of the window,? (?:and )?press ([\w ]+?)[.,].*? in the ([\w ]+) tab.*? open (\w+) and (.+?)[:;]/i,
  );
  await app.click(named('[data-activity]', activity!), `${activity} at the left edge of the window`);
  const runTests = named('[data-sidebar-kind="primary"] button', runAll!);
  await app.click(runTests, `${runAll} in ${activity}`);
  // the trace is the one of this run, not of the check before it: the button is off while the tests run
  await app.until(`the end of ${runAll}`, async () => (await app.eval<boolean>(`${runTests}?.disabled === false`)) || undefined, 60_000);
  await app.click(tabNamed(tab!), `the ${tab} tab`);
  const results = `document.querySelector('[data-test-results]')`;
  await app.click(named('summary', details!, results), `${details} in the ${tab} tab`);
  await app.click(named('summary', evidence!, results), `${evidence} in the ${tab} tab`);
  // the table of the time and the signals: the one whose first column is the time, on the screen (its disclosures are open)
  const table = `[...${results}.querySelectorAll('table')].find((el) => el.querySelector('th')?.innerText === 'Time')`;
  await app.until('the trace of the run', async () => (await app.visible(table)) || undefined, 60_000);
  const cells = await app.eval<string[][]>(`[...${table}.rows].map((row) => [...row.cells].map((cell) => cell.innerText.trim()))`);
  const [names, ...rows] = cells;
  assert(rows.length > 2, `The trace has ${rows.length} rows.`);
  return rows.map((row) => ({
    ms: Number.parseInt(row[0]!, 10),
    values: Object.fromEntries(names!.slice(1).map((name, index) => [name, row[index + 1] === 'TRUE'])),
  }));
}
/** The column of the trace for `signal`, as the table names it (`Program.Output`, `fact:count:Sensor`). */
const traced = (rows: TraceRow[], signal: string) => {
  const name = Object.keys(rows[0]!.values).find((key) => new RegExp(`[.:]${signal}$`).test(key));
  assert(name, `The trace has no ${signal}: it has ${Object.keys(rows[0]!.values)}.`);
  return rows.map(({ ms, values }) => ({ ms, v: values[name]! }));
};

// ---------------------------------------------------------------------------------------------------------------------
// The 3D view of the plant, as it is drawn (a window with software GL)
// ---------------------------------------------------------------------------------------------------------------------

const CANVAS = `document.querySelector('[data-plant-panel] [data-plant-canvas]')`;

/** A picture of the 3D view, scrolled into the window, as base64 PNG. */
async function viewPicture(app: App): Promise<string> {
  await app.eval(`${CANVAS}.scrollIntoView({ block: 'center' })`);
  await pause(500);
  const clip = await app.eval<{ x: number; y: number; width: number; height: number }>(
    `(() => { const r = ${CANVAS}.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`,
  );
  return ((await app.cdp.command('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } })) as { data: string }).data;
}

/** The share of the pixels that differ between two pictures of the same size. */
const differingShare = (app: App, before: string, after: string) =>
  app.eval<number>(
    `(async () => { const read = async (data) => { const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), ` +
      `(c) => c.charCodeAt(0))], { type: 'image/png' })); const canvas = new OffscreenCanvas(bitmap.width, bitmap.height); ` +
      `const context = canvas.getContext('2d'); context.drawImage(bitmap, 0, 0); ` +
      `return context.getImageData(0, 0, canvas.width, canvas.height).data; }; ` +
      `const [a, b] = [await read(${JSON.stringify(before)}), await read(${JSON.stringify(after)})]; let differ = 0; ` +
      `for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + ` +
      `Math.abs(a[i + 2] - b[i + 2]) > 60) differ += 1; return differ / (a.length / 4); })()`,
  );

/** The 3D view is open and its canvas has a live WebGL 2 context (a canvas with no context stays blank on the screen). */
const viewDraws = (app: App) =>
  app.eval<boolean>(`(() => { const gl = ${CANVAS}?.getContext('webgl2'); return Boolean(gl && !gl.isContextLost()); })()`);

/** Opens the Learn home from the rail and says what it shows for the lesson. */
async function learnHomeShows(app: App, id: string): Promise<string> {
  await app.click(css('[data-activity="learn"]'), 'the Learn item of the rail');
  await app.until('the Learn home', async () => (await app.visible(css('[data-learn-home]'))) || undefined);
  return await app.until(
    `the Learn home to show ${id}`,
    async () =>
      (await app.eval<string | null>(`document.querySelector('[data-learn-lesson="${id}"]')?.getAttribute('data-state') ?? null`)) ??
      undefined,
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The first lesson of the course
// ---------------------------------------------------------------------------------------------------------------------

/** The page shows the last section of the reading, which says what the practice does, as the index holds it. */
async function readingShows(app: App, entry: Entry): Promise<void> {
  const last = entry.reading!.en.trim().split('\n').at(-1)!;
  const shown = await app.eval<string>(`document.querySelector('[data-learn-reading]')?.innerText ?? ''`);
  assert(shown.includes(last), `The reading page does not show ${JSON.stringify(last)}.`);
  // its heading names the practice, and so does the control that leads there
  const [, practice] = /^## What you will do in the (\w+)$/m.exec(entry.reading!.en) ?? [];
  const label = await app.eval<string>(`document.querySelector('[data-learn-reading-practice]')?.innerText ?? ''`);
  assert(
    practice && label.trim().toLowerCase() === practice,
    `The control ${JSON.stringify(label)} is not the ${practice} of the heading.`,
  );
}

/** The first lesson of the course with the simulation track, as the index orders them (never an id written here). */
const firstLessonId = () => courseOrder(LESSON_INDEX).find((lesson) => lesson.tracks.includes('simulation'))!.id;
/** The first lesson of the first plant module (12), in the same order. */
const firstPlantLessonId = () => courseOrder(LESSON_INDEX).find((lesson) => lesson.module === 12)!.id;

export async function followFirstLesson(app: App): Promise<void> {
  const L = reader(firstLessonId());
  const { entry } = L;
  const id = entry.id;
  const step = (stage: string, fragment: string, run: () => Promise<void>) => follow(L, stage, L.say(stage, fragment), run);

  // The Learn home offers to start the course; its reading page opens first and its Practice button leads to the workbench.
  await app.click(button('Learn', 'prefix'), 'the Learn button on the Welcome screen');
  await app.until('the Learn home', async () => (await app.visible(css('[data-learn-home]'))) || undefined);
  assert(
    (await app.eval<string>(`document.querySelector('[data-learn-continue]')?.textContent ?? ''`)).includes(entry.text.en.title),
    `Continue does not offer ${entry.text.en.title}.`,
  );
  await app.click(css('[data-learn-continue]'), 'Start the course on the Learn home');
  assert(entry.reading, `${id} has no reading page.`);
  await app
    .until('the reading page', async () => (await app.visible(css(`[data-learn-reading]`))) || undefined, 30_000)
    .catch(async (error: Error) => {
      throw new Error(`${error.message}: ${(await app.text()).replace(/\s+/g, ' ').slice(0, 500)}`);
    });
  const heading = /^## (.+)$/m.exec(entry.reading.en)![1]!;
  assert(
    (await app.eval<string>(`document.querySelector('[data-learn-reading]')?.innerText ?? ''`)).includes(heading),
    `The reading page does not show its first heading ${JSON.stringify(heading)}.`,
  );
  await readingShows(app, entry);
  await practiceFromReading(app, true);
  await app.until(
    'the lesson beside its workspace',
    async () => (await app.visible(css(`${GUIDE} [data-guide-stage]`))) || undefined,
    45_000,
  );
  assert((await grade(app)) !== 'passed', 'The lesson is shown as passed before anything was done.');

  // The sentence and the control Reflect hides behind: it is listed but locked until Learn shows the lesson as passed.
  const reflectAt = entry.text.en.stages.findIndex((stage) => stage.key === 'reflect') + 1;
  const locked = (opened: boolean) =>
    app.eval<boolean>(
      `${named('button', translate('en', 'u3Guide.jump', { n: reflectAt }), inGuide)}?.getAttribute('aria-disabled') === ${
        opened ? 'null' : "'true'"
      }`,
    );
  assert(await locked(false), 'Reflect is not locked before the lesson is passed.');

  // Objective
  await openStage(app, L, 'objective');
  const [file] = L.take('objective', /Open (src\/\w+\.st)/);
  await step('objective', `Open ${file}`, async () => {
    await app.until(`${file} in the editor`, async () => (await editorText(app)).startsWith('PROGRAM') || undefined, 30_000);
    const tabName = file!.split('/').at(-1)!;
    assert(
      await app.eval<boolean>(
        `[...document.querySelectorAll('[id^="editor-tab-"]')].some((el) => (el.textContent ?? '').includes(${JSON.stringify(tabName)}))`,
      ),
      `The editor does not show ${tabName}.`,
    );
  });
  const [lamp] = L.take('objective', /already blinks (\w+)/);
  assert((await editorText(app)).includes(lamp!), `The program does not name ${lamp}.`);

  // Predict
  await openStage(app, L, 'predict');
  const predicted = [...L.stage('predict').checkpoint.matchAll(/(OFF|ON) at (\d+) ms/g)].map(([, value, at]) => ({
    value: value === 'ON',
    at: Number(at),
  }));
  const listed = [...L.take('predict', /predict \w+ at ([\d, and]+) ms/)[0]!.matchAll(/\d+/g)].map(([n]) => Number(n));
  assert(
    predicted.length === listed.length && predicted.every(({ at }, index) => at === listed[index]),
    `The checkpoint of Predict gives ${JSON.stringify(predicted)} for the times ${listed}.`,
  );

  // Edit: the starting program, as the text describes it, fails the check first.
  await openStage(app, L, 'edit');
  const [pressed] = L.take('edit', /then press (\w+)\./);
  const [half] = L.take('edit', /uses a half period of ([\w ]+?),/);
  const startsWith = `T#${milliseconds(half!)}ms`;
  const [looked] = L.take('edit', /is still OFF when the scenario looks at (\d+) ms/);
  assert(looked === L.reading(/is still OFF when the scenario looks at it at (\d+) ms/)[0], 'The reading page gives another time.');
  await step('edit', `The starting program uses a half period of ${half}`, async () => {
    assert((await editorText(app)).includes(startsWith), `The starting program does not hold the half period of ${half}.`);
    const starter = await pressCheck(app, pressed!);
    assert(starter.kind === 'failed', `Check of the starting program says ${starter.kind}.`);
    assert(
      new RegExp(`\\bat ${looked} ms: .*Lamp = ON; it was OFF`, 'i').test(starter.failures.replaceAll('\n', ' ')),
      `The failed Check does not say that Lamp is OFF at the ${looked} ms of the text: ${starter.failures}`,
    );
  });

  // The first hint says where to look: a line that starts with VAR and holds the name.
  const first = await revealHint(app, L, 1);
  const [starts, holds] = /starts with (\w+) and holds (\w+)/.exec(first)?.slice(1) ?? [];
  assert(starts && holds, `The first hint no longer says which line to find: ${first}`);
  assert(
    (await editorText(app)).split('\n').some((line) => line.startsWith(starts) && line.includes(holds)),
    `No line of the program starts with ${starts} and holds ${holds}.`,
  );
  // The last hint says what to write; it is revealed with its button and typed in the editor.
  const hint = await revealHint(app, L, 2);
  const [corrected] = /^Write (.+?;) and press/.exec(hint)?.slice(1) ?? [];
  assert(corrected, `The last hint has no program text to write: ${hint}`);
  const [name] = /^(\w+) :/.exec(corrected)!.slice(1);
  const [off, on] = L.take('objective', /Lamp must stay off for ([\w ]+?), then on for ([\w ]+?)\./);
  assert(
    off === on && corrected.includes(`T#${milliseconds(off!)}ms;`),
    `The objective asks for ${off} off and ${on} on, and the last hint writes ${corrected}`,
  );
  await step('edit', 'Correct the starting program, save it, then press Check', async () => {
    await select(app, `${name} : TIME := ${startsWith};`, 'text');
    await typeInEditor(app, corrected);
    await save(app);
    assert(!(await editorText(app)).includes(startsWith), 'The old half period is still in the file.');
    const passed = await pressCheck(app, pressed!);
    assert(passed.kind === 'passed', `Check of the corrected program says ${passed.kind}: ${passed.text}`);
  });

  // Run: the toolbar, the Watch tab and the check once more.
  await openStage(app, L, 'run');
  const [run] = L.take('run', /Press (Run \(F5\)) on the toolbar/);
  const [watchTab] = L.take('run', /Open the (\w+) tab/);
  const program = (await editorText(app)).match(/^PROGRAM (\w+)/m)![1]!;
  const [output] = (await editorText(app)).match(/VAR_OUTPUT (\w+)/)!.slice(1);
  assert(
    JSON.stringify(L.reading(/press (Run \(F5\)) and watch (\w+) in the (\w+) tab, then press (\w+)\./)) ===
      JSON.stringify([run, lamp, watchTab, pressed]),
    'The reading page names other controls than the stages.',
  );
  await step('run', `Press ${run} on the toolbar`, async () => {
    // an unsaved change (an empty line), so that the press has a project to save and an old build to replace
    await select(app, 'END_PROGRAM', 'before');
    await app.type('\n');
    await app.until('the unsaved mark of the file', async () => (await unsaved(app)) || undefined);
    const notices = await pressRun(app, run!);
    assert(!(await unsaved(app)), 'The press of Run did not save the project.');
    // "saves the project, builds it ..., starts the simulator, loads the program and runs it, and one notice names the step in progress"
    const verbs = L.take(
      'run',
      /One press (\w+) the project, (\w+) it if the build is old, (\w+) the simulator, (\w+) the program and (\w+) it/,
    );
    let from = 0;
    for (const verb of verbs) {
      const found = notices.findIndex((notice, index) => index >= from && notice.toLowerCase().startsWith(verb.slice(0, 3).toLowerCase()));
      assert(found >= 0, `No notice names the step "${verb}" in order (the notices: ${JSON.stringify(notices)}).`);
      from = found + 1;
    }
  });
  await step('run', `Open the ${watchTab} tab and see ${lamp} turn on and off`, async () => {
    await app.click(tabNamed(watchTab!), `the ${watchTab} tab`);
    await app.until('the faceplate', async () => (await app.visible(css('[data-faceplate]'))) || undefined, 45_000);
    await recordOutput(app, program, output!);
    await app.until(`${lamp} to turn on and off`, async () => ((await recorded(app, output!)).length >= 5 ? true : undefined), 30_000);
  });
  await step('run', 'Then press Check', async () => {
    const again = await pressCheck(app, pressed!);
    assert(again.kind === 'passed', `Check says ${again.kind}.`);
    const [scenario, asserts] = L.checkpoint('run', /The scenario is named (\w+) and contains (\d+) assertions/);
    assert(
      again.text.includes(passedSentence(asserts!)),
      `The result does not name the scenario ${scenario} and its ${asserts} assertions: ${again.text}`,
    );
  });

  // Observe
  await openStage(app, L, 'observe');
  let lampRows: { ms: number; v: boolean }[] = [];
  await step('observe', 'is the trace of the run', async () => {
    lampRows = traced(await openRecordedTrace(app, L), lamp!);
  });
  await step('observe', 'Follow Lamp', async () => {
    const said = L.take(
      'observe',
      /stays (OFF|ON) until about (\d+) ms, is (OFF|ON) until about (\d+) ms, then (OFF|ON) again until about (\d+) ms/,
    );
    const spans = [0, 2, 4].map((at) => ({ value: said[at] === 'ON', until: Number(said[at + 1]) }));
    const changes = lampRows.slice(1).flatMap((row, index) => (row.v === lampRows[index]!.v ? [] : [{ from: lampRows[index]!, to: row }]));
    for (const [index, { value, until }] of spans.entries()) {
      const change = changes[index];
      assert(
        change && change.from.v === value && change.from.ms <= until && until <= change.to.ms,
        `The trace does not show ${lamp} ${value ? 'ON' : 'OFF'} until about ${until} ms: ${JSON.stringify(lampRows)}`,
      );
    }
    const [every] = L.checkpoint('observe', /changes state about every (\d+) ms/);
    assert(
      spans.slice(1).every(({ until }, index) => until - spans[index]!.until === Number(every)),
      `The checkpoint says every ${every} ms, the text ${JSON.stringify(spans)}.`,
    );
  });
  // The checkpoint of Predict, read in its stage of the Guide, is what the trace of the run shows at those times.
  await step('predict', 'predict Lamp at', async () => {
    for (const { value, at } of predicted) {
      const row = lampRows.findLast(({ ms }) => ms <= at);
      assert(row?.v === value, `Predict says ${lamp} is ${value ? 'ON' : 'OFF'} at ${at} ms; the trace shows ${JSON.stringify(row)}.`);
    }
  });
  assert(await locked(true), 'Reflect is still locked after Check passed.');

  // Reflect: open now, because Learn shows the lesson as passed
  await openStage(app, L, 'reflect');
  const [slower] = L.take('reflect', /with (T#\d+ms)/);
  await step('reflect', `Think about what would happen with ${slower}`, async () => {
    await select(app, corrected, 'text');
    await typeInEditor(app, corrected.replace(/T#\d+ms/, slower!));
    // the reading page: with unsaved changes Check saves the project first
    L.reading(/Check grades the saved file: with unsaved changes it saves the project first/);
    assert(await unsaved(app), 'The file has no unsaved change to press Check with.');
    const wrong = await pressCheck(app, pressed!);
    assert(!(await unsaved(app)), 'Check did not save the project first, as the reading page says.');
    assert(wrong.kind === 'failed', `Check of the program with ${slower} says ${wrong.kind}, not that it is rejected.`);
    assert(/\bat \d+ ms\b/i.test(wrong.failures), `The rejection does not name a time of the scenario: ${wrong.failures}`);
    await select(app, corrected.replace(/T#\d+ms/, slower!), 'text');
    await typeInEditor(app, corrected);
    await save(app);
    const back = await pressCheck(app, pressed!);
    assert(back.kind === 'passed', `Check says ${back.kind} once the program is corrected again.`);
  });
  // Back works, and Learn shows the lesson as passed: in the Guide and in the Learn home.
  await app.click(guideButton(translate('en', 'u3Guide.back')), 'Back in the Guide');
  await app.until('the stage before Reflect', async () => (await guideText(app)).includes(L.stage('observe').body) || undefined);
  assert((await grade(app)) === 'passed', 'The Guide does not show the lesson as passed.');
  assert(
    (await app.eval<string>(`${inGuide}?.innerText ?? ''`)).includes(translate('en', 'learn.previouslyCompleted')),
    'The Guide does not say the lesson was completed.',
  );
  assert((await learnHomeShows(app, id)) === 'passed', 'The Learn home does not show the lesson as passed.');
}

// ---------------------------------------------------------------------------------------------------------------------
// The first plant lesson
// ---------------------------------------------------------------------------------------------------------------------

export async function followFirstPlantLesson(app: App): Promise<void> {
  const L = reader(firstPlantLessonId());
  const { entry } = L;
  const id = entry.id;
  const step = (stage: string, fragment: string, run: () => Promise<void>) => follow(L, stage, L.say(stage, fragment), run);
  if (!(await app.eval<boolean>(`Boolean(document.createElement('canvas').getContext('webgl2'))`)))
    notPossible('the window has no WebGL 2, so the 3D view of the text cannot be watched');

  // The lessons of a module wait for the ones before; the learner of this journey has unlocked them, as Learn's own switch does.
  await app.click(button('Learn', 'prefix'), 'the Learn button on the Welcome screen');
  await app.until('the Learn home', async () => (await app.visible(css('[data-learn-home]'))) || undefined);
  await app.click(css('[data-learn-unlock-all]'), 'the Unlock all lessons switch');
  await app.until(
    `${id} to be startable`,
    async () => (await app.eval<boolean>(`document.querySelector('[data-learn-start="${id}"]')?.disabled === false`)) || undefined,
  );
  await app.click(css(`[data-learn-start="${id}"]`), `Start for ${id}`);
  assert(entry.reading, `${id} has no reading page.`);
  await app.until('the reading page', async () => (await app.visible(css('[data-learn-reading]'))) || undefined, 30_000);
  await readingShows(app, entry);
  await practiceFromReading(app, true);
  await app.until(
    'the lesson beside its workspace',
    async () => (await app.visible(css(`${GUIDE} [data-guide-stage]`))) || undefined,
    45_000,
  );
  assert((await grade(app)) !== 'passed', 'The lesson is shown as passed before anything was done.');
  const reflectAt = entry.text.en.stages.findIndex((stage) => stage.key === 'reflect') + 1;
  const reflectLocked = (locked: boolean) =>
    app.eval<boolean>(
      `${named('button', translate('en', 'u3Guide.jump', { n: reflectAt }), inGuide)}?.getAttribute('aria-disabled') === ${
        locked ? "'true'" : 'null'
      }`,
    );
  assert(await reflectLocked(true), 'Reflect is not locked before the lesson is passed.');

  // Objective
  await openStage(app, L, 'objective');
  const [file] = L.take('objective', /In (src\/\w+\.st) the inputs/);
  const [in1, in2, out1, out2] = L.take('objective', /the inputs (\w+) and (\w+) and the outputs (\w+) and (\w+) are declared/);
  await step(
    'objective',
    `the inputs ${in1} and ${in2} and the outputs ${out1} and ${out2} are declared, and the program drives nothing yet`,
    async () => {
      await app.until(`${file} in the editor`, async () => (await editorText(app)).includes('PROGRAM') || undefined, 30_000);
      const tabName = file!.split('/').at(-1)!;
      assert(
        await app.eval<boolean>(
          `[...document.querySelectorAll('[id^="editor-tab-"]')].some((el) => (el.textContent ?? '').includes(${JSON.stringify(tabName)}))`,
        ),
        `The editor does not show ${tabName}.`,
      );
      const text = await editorText(app);
      for (const [kind, names] of [
        ['VAR_INPUT', [in1, in2]],
        ['VAR_OUTPUT', [out1, out2]],
      ] as const)
        for (const name of names)
          assert(new RegExp(`${kind}[^]*?\\b${name}\\b[^]*?END_VAR`).test(text), `${name} is not declared in ${kind}.`);
      assert(!/\w\s*:=/.test(text.replace(/\(\*[^]*?\*\)/g, '')), 'The starting program drives something already.');
    },
  );
  await openStage(app, L, 'predict');
  await openStage(app, L, 'edit');
  const [pressed] = L.take('edit', /then press (\w+)\./);
  await step('edit', 'The starting program drives no output, so the belt never moves and no box arrives', async () => {
    const starter = await pressCheck(app, pressed!);
    assert(starter.kind === 'failed', `Check of the starting program says ${starter.kind}.`);
    assert(
      new RegExp(`expected fact:count:${in2} = ON at least once, and it never happened`).test(starter.failures.replaceAll('\n', ' ')),
      `The failed Check does not say that no box arrives (${in2} never true): ${starter.text}`,
    );
  });

  // Hint 1 says what the program must remember, hint 2 what to write: it is typed into the editor where it belongs.
  await revealHint(app, L, 1);
  const last = await revealHint(app, L, 2);
  const [declared, statements] =
    /^Declare (.+?) in (\w+), then write (.+)$/
      .exec(last)
      ?.slice(1, 4)
      .filter((_, i) => i !== 1) ?? [];
  const [block] = /^Declare .+? in (\w+),/.exec(last)?.slice(1) ?? [];
  assert(declared && statements && block, `The last hint no longer says what to declare and write: ${last}`);
  await step('edit', 'Write the program, save it, then press Check', async () => {
    await select(app, '(* Goal', 'before');
    await typeInEditor(app, `${block} ${declared}; END_${block}\n`);
    await select(app, 'END_PROGRAM', 'before');
    await typeInEditor(app, `${statements}\n`);
    await save(app);
    const passed = await pressCheck(app, pressed!);
    assert(passed.kind === 'passed', `Check of the program of the hint says ${passed.kind}: ${passed.text}`);
  });
  await openStage(app, L, 'run');
  const [again] = L.take('run', /Press (\w+)\./);
  await step('run', 'Press Check', async () => {
    const result = await pressCheck(app, again!);
    assert(result.kind === 'passed', `Check says ${result.kind}.`);
    const [scenario, asserts] = L.checkpoint('run', /The required scenario is named ([\w-]+) and contains (\d+) assertions/);
    assert(result.text.includes(passedSentence(asserts!)), `The result does not name ${scenario} and ${asserts}: ${result.text}`);
  });
  const [run] = L.take('run', /press (Run \(F5\))/);
  await step('run', `press ${run}`, async () => {
    await app.click(button(run!, 'prefix'), `${run} on the toolbar`);
    await app.until(
      'the status rail to say Running',
      async () =>
        (await app.eval<string>(`document.querySelector('[aria-label="Operational status"]')?.innerText ?? ''`)).includes('Running') ||
        undefined,
      90_000,
    );
  });
  // Observe: the plant answers the press of the start button; the facts of the plant say where the box is.
  const [view] = L.take('run', /open the (3D view)/);
  await step('run', `open the ${view}`, async () => {
    await app.click(named('button', view!, 'document'), `the ${view}`);
    await app.until(
      `the ${view} to be the one shown`,
      async () => (await app.eval<boolean>(`${named('button', view!, 'document')}?.getAttribute('aria-pressed') === 'true'`)) || undefined,
    );
    await app.until(`the ${view} to draw`, async () => (await viewDraws(app)) || undefined);
  });
  // The Run output is also on the Watch tab; the sensor is in the facts of the plant (its text announcements).
  const [watchTab] = ['Watch'];
  await app.click(tabNamed(watchTab), `the ${watchTab} tab`);
  await app.until('the faceplate', async () => (await app.visible(css('[data-faceplate]'))) || undefined, 45_000);
  const runIs = (value: boolean) =>
    app.eval<boolean>(
      `document.querySelector('[data-output$=".${out1}"] [data-output-value]')?.textContent?.includes(${
        value ? "'TRUE'" : "'FALSE'"
      }) ?? false`,
    );
  const emittedOnce = async () => /Emitted: 1\b/.test(await plantFacts(app));
  let secondPress: { emitted: boolean; running: boolean; facts: string } | undefined;
  await openStage(app, L, 'observe');
  const [zeroAt, releasedAt] = L.take('predict', /presses the start button at (\d+) ms and releases it at (\d+) ms/).map(Number);
  const held = releasedAt! - zeroAt!;
  assert(Number(L.reading(/which the scenario gives at (\d+) ms/)[0]) === zeroAt, 'The reading page gives another time of the press.');
  assert(L.reading(/Then press (\w+)\.\s*$/)[0] === pressed, 'The reading page names another control than Edit.');
  // the push button of the plant that the sentence calls the start button: the one whose name begins with the input it is bound to
  const startButton = await app.eval<string>(
    `[...document.querySelectorAll('[data-plant-press]')].map((el) => el.getAttribute('data-plant-press') ?? '').find((name) => ` +
      `name.toLowerCase().startsWith(${JSON.stringify(in1!.toLowerCase())})) ?? ''`,
  );
  assert(startButton, `The plant has no push button that ${in1} is bound to.`);
  await pause(500);
  const still = await viewPicture(app);
  await step('observe', `Watch the box ride the belt in the ${view} and stop in front of the sensor`, async () => {
    await holdPushButton(app, startButton, 'pointer', held);
    // the second question of Reflect, tried while the box rides: a second press of the start button
    await app.until(`${out1} to turn ON`, async () => ((await runIs(true)) ? true : undefined), 30_000);
    await holdPushButton(app, startButton, 'pointer', held);
    secondPress = { emitted: await emittedOnce(), running: await runIs(true), facts: await plantFacts(app) };
    await app.until(
      'the box to stop in front of the sensor',
      async () => (/Active:[^.]*\bEyeFar\b/.test(await plantFacts(app)) ? true : undefined),
      30_000,
    );
    const moved = await differingShare(app, still, await viewPicture(app));
    assert(moved > 0.02, `The ${view} shows the box nowhere: ${(moved * 100).toFixed(1)} % of it changed while the box rode the belt.`);
    const facts = await plantFacts(app);
    assert(/Emitted: 1\b/.test(facts) && /Dropped: 0\b/.test(facts), `The box was not emitted once and kept: ${facts}`);
    await app.until(`${out1} to turn OFF`, async () => (await runIs(false)) || undefined, 30_000);
  });
  let plantRows: TraceRow[] = [];
  await step('observe', 'its table gives Run and the sensor by time', async () => {
    const rows = await openRecordedTrace(app, L);
    const [runs, eyes] = [traced(rows, out1!), traced(rows, in2!)];
    const seen = eyes.findIndex(({ v }) => v);
    assert(
      seen > 0 && runs[seen - 1]!.v && runs.slice(seen).every(({ v }) => !v) && eyes.slice(seen).every(({ v }) => v),
      `The trace does not show ${out1} falling when ${in2} turns on, and not before: ${JSON.stringify(rows)}`,
    );
    assert(
      traced(rows, 'itemsDropped').every(({ v }) => !v),
      `The trace shows a dropped box: ${JSON.stringify(rows)}`,
    );
    plantRows = rows;
    await app.click(tabNamed(watchTab), `the ${watchTab} tab`);
  });
  // What Predict says, read from the trace: the times are the scenario's, not those of the wall clock
  await step('predict', 'predict Run before the press', async () => {
    const [beforeValue, before, afterValue, sensorValue, endValue, end] = L.checkpoint(
      'predict',
      new RegExp(
        'Run (OFF|ON) at (\\d+) ms, before the press; (ON|OFF) after it, also once the button is released; ' +
          '(OFF|ON) as soon as \\w+ sees the box, and still (OFF|ON) at the end, at (\\d+) ms',
      ),
    );
    const [runs, eyes, emits] = [traced(plantRows, out1!), traced(plantRows, in2!), traced(plantRows, out2!)];
    const seen = eyes.findIndex(({ v }) => v);
    const is = (rows: { ms: number; v: boolean }[], word: string | undefined, when: string) =>
      assert(
        rows.length > 0 && rows.every(({ v }) => v === (word === 'ON')),
        `Predict says ${out1} is ${word} ${when}; the trace shows ${JSON.stringify(rows)}.`,
      );
    is(runs.filter(({ ms }) => ms <= Number(before)).slice(-1), beforeValue, `at ${before} ms, before the press`);
    is(
      runs.slice(0, seen).filter(({ ms }) => ms >= releasedAt!),
      afterValue,
      'once the button is released',
    );
    is(runs.slice(seen, seen + 1), sensorValue, `as soon as ${in2} sees the box`);
    is(
      runs.filter(({ ms }) => ms === Number(end)),
      endValue,
      `at the end, at ${end} ms`,
    );
    // the press itself: the last hint copies it to the output Emit, which the trace lists
    assert(
      emits.every(({ ms, v }) => v === (ms >= zeroAt! && ms < releasedAt!)),
      `The trace does not show a press from ${zeroAt} to ${releasedAt} ms: ${JSON.stringify(emits)}`,
    );
  });

  // Reflect is open now: Check passed.
  assert(await reflectLocked(false), 'Reflect is still locked after Check passed.');
  await openStage(app, L, 'reflect');
  await step('reflect', 'What would a second press of Start do while the box travels?', async () => {
    // tried during the ride (Observe): the belt already ran and the emitter holds one box, so nothing changed
    assert(secondPress?.emitted && secondPress.running, `The second press changed something: ${secondPress?.facts}`);
  });
  await step('reflect', 'And with the box still standing in front of the sensor?', async () => {
    await app.until(
      'the box in front of the sensor',
      async () => (new RegExp(`Active:[^.]*\\b${in2}\\b`).test(await plantFacts(app)) ? true : undefined),
      30_000,
    );
    await holdPushButton(app, startButton, 'pointer', held);
    await pause(500);
    assert(await runIs(false), `${out1} is ON with the box in front of the sensor and ${in1} pressed.`);
    assert(await emittedOnce(), `A second box came: ${await plantFacts(app)}`);
    // the statement that decides it is the one that comes last
    const text = await editorText(app);
    assert(
      text.indexOf(`IF ${in2} THEN`) > text.indexOf(`IF ${in1} THEN`),
      `The statement on ${in2} does not come after the one on ${in1}.`,
    );
  });
  await app.click(guideButton(translate('en', 'u3Guide.back')), 'Back in the Guide');
  assert((await grade(app)) === 'passed', 'The Guide does not show the lesson as passed.');
  assert(
    (await app.eval<string>(`${inGuide}?.innerText ?? ''`)).includes(translate('en', 'learn.previouslyCompleted')),
    'The Guide does not say the lesson was completed.',
  );
  assert((await learnHomeShows(app, id)) === 'passed', 'The Learn home does not show the lesson as passed.');
}
