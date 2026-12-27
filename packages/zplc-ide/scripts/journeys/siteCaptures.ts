// DOC-013, PUB-003: the pictures of the site that show what 2.1 adds, taken by `bun run docs:screenshots -- --site` once per
// language (ZPLC_DOC_SHOTS_LOCALE, en or es) into the folder ZPLC_DOC_SHOTS names. The journey follows the first lesson of the
// Structured Text plant path: the course outline, the lesson with its Guide beside the program, the program running the plant
// in 3D (a still and the frames of the plant in motion), the Plant activity, the plant map and the MCP connection of
// Preferences. Nothing is flashed, deployed or forced, no board is used and no assistant is asked.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { learnLessonCatalog } from '../../src/components/learnLesson';
import { LESSON_INDEX } from '../../src/generated/lessonIndex';
import { translate } from '../../src/i18n/translate';
import { assert, MONACO_MODULE, packageRoot } from '../run-desktop-smoke';
import { button, css, notPossible, type App } from '../journeyApp';
import { pressMod } from '../journeyKeys';
import { pause } from '../journeyTiming';
import { holdPushButton } from './plantSupport';
import type { Journey } from '../journeys';

type Locale = 'en' | 'es';
const LESSON = LESSON_INDEX.course.paths!.find(({ id }) => id === 'plant-st')!.lessons[0]!;
const ENTRY = LESSON_INDEX.lessons.find(({ id }) => id === LESSON)!;
const GUIDE = '[data-sidebar-kind="secondary"]';
/** The frames of the plant in motion: one every FRAME_MS, the size of the hero of the landing page. */
export const MOTION_FRAMES = 20;
export const FRAME_MS = 150;
const MOTION_SIZE = { width: 1400, height: 624 };

const say = (locale: Locale, key: string) => translate(locale, key as Parameters<typeof translate>[1]);

/** Saves the picture of the window as `<name>.png` in ZPLC_DOC_SHOTS, as docShot of journeys.ts does. */
async function shot(app: App, name: string): Promise<void> {
  if (!process.env.ZPLC_DOC_SHOTS) return;
  const png = (await app.cdp.command('Page.captureScreenshot', { format: 'png' })) as { data: string };
  writeFileSync(join(process.env.ZPLC_DOC_SHOTS!, `${name}.png`), Buffer.from(png.data, 'base64'));
}

/** Runs a command from the palette, found by its title in the language of the interface. */
async function palette(app: App, locale: Locale, command: string): Promise<void> {
  const open = () => app.eval<boolean>(`Boolean(document.querySelector('[role="dialog"] [role="combobox"]'))`);
  await app.press('Ctrl+Shift+P');
  await app.until('the command palette to open', async () => (await open()) || undefined);
  await app.type(say(locale, `command.${command}`));
  const option = `document.querySelector('[role="option"][data-command="${command}"]')`;
  await app.until(`the palette to list ${command}`, async () => (await app.eval<boolean>(`Boolean(${option})`)) || undefined);
  await app.eval(`${option}.click()`);
  await app.until('the palette to close', async () => !(await open()) || undefined);
}

/**
 * Puts the program in its editor until its tab marks it as changed, the sign that the project holds it (see U3-G1). The lesson
 * opens the program and the plant document side by side, so the model and the tab are found by the file name.
 */
async function putProgram(app: App, file: string, text: string): Promise<void> {
  const name = JSON.stringify(file.split('/').at(-1)!);
  await app.until(
    `${file} in the editor`,
    async () => {
      const changed = await app.eval<boolean>(
        `[...document.querySelectorAll('[role="tab"][id^="editor-tab-file:"]')].some((tab) => ` +
          `tab.id.endsWith(${name}) && (tab.textContent ?? '').includes('*'))`,
      );
      if (changed) return true;
      await app.eval(
        `(async () => { const monaco = await ${MONACO_MODULE}; const model = monaco.editor.getModels().find((m) => ` +
          `m.uri.path.endsWith('/' + ${name})); if (!model) return; const text = ${JSON.stringify(text)}; ` +
          `if (model.getValue() === text) model.setValue(''); model.setValue(text); })()`,
      );
      return undefined;
    },
    45_000,
  );
}

/** The frames of the plant in motion: still WebP pictures of the 3D view, cut to the shape of the hero and scaled to its size. */
async function motionFrames(app: App, name: string): Promise<void> {
  if (!process.env.ZPLC_DOC_SHOTS) return;
  const box = await app.eval<{ x: number; y: number; width: number; height: number } | null>(
    `(() => { const r = document.querySelector('[data-plant-canvas]')?.getBoundingClientRect(); ` +
      `return r ? { x: r.x, y: r.y, width: r.width, height: r.height } : null; })()`,
  );
  assert(box !== null && box.width > 0 && box.height > 0, 'The 3D view of the plant is not on the screen.');
  const ratio = MOTION_SIZE.width / MOTION_SIZE.height;
  const width = Math.min(box.width, box.height * ratio);
  const height = width / ratio;
  const clip = {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
    scale: MOTION_SIZE.width / width,
  };
  for (let frame = 0; frame < MOTION_FRAMES; frame++) {
    const picture = (await app.cdp.command('Page.captureScreenshot', { format: 'webp', quality: 80, clip })) as { data: string };
    writeFileSync(join(process.env.ZPLC_DOC_SHOTS!, `${name}-${String(frame).padStart(2, '0')}.webp`), Buffer.from(picture.data, 'base64'));
    await pause(FRAME_MS);
  }
}

export const journeysSiteCaptures: Journey[] = [
  {
    name: '73 A plant lesson, its Guide, the plant running, the Plant activity and the plant map, for the pictures of the site',
    example: 'blinky_st',
    proves: [],
    partly: ['DOC-013'],
    gl: 'software',
    run: async (app, { project, root }) => {
      if (process.env.ZPLC_DOC_SHOTS) mkdirSync(process.env.ZPLC_DOC_SHOTS, { recursive: true });
      const locale: Locale = process.env.ZPLC_DOC_SHOTS_LOCALE === 'es' ? 'es' : 'en';
      const take = (name: string) => shot(app, `${name}-${locale}`);
      await app.cdp.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
      await app.eval(
        `(() => { const key = 'zplc-ide-settings'; const stored = JSON.parse(localStorage.getItem(key) || '{}'); const target = ` +
          `stored.settings ?? stored; target.language = '${locale}'; target.unlockAllLessons = true; ` +
          `localStorage.setItem(key, JSON.stringify(stored)); })()`,
      );
      await app.reload();
      const openProject = button(say(locale, 'welcome.open.title'), 'contains');
      await app.until(`the Welcome screen in ${locale}`, async () => (await app.visible(openProject)) || undefined, 45_000);

      // the course outline: Learn on the rail of a project, with no lesson open
      app.answer(project);
      await app.click(openProject, 'Open project');
      await app.until('the workbench', async () => (await app.visible(css('[data-activity="learn"]'))) || undefined);
      await app.click(css('[data-activity="learn"]'), 'Learn on the activity rail');
      await app.until('the course outline', async () => (await app.visible(css('[data-learn-outline]'))) || undefined);
      await take('learn-outline');

      // the first lesson of the plant path, from the outline, then Practice on its reading page
      const title = learnLessonCatalog[locale].find(({ id }) => id === LESSON)!.title;
      const folder = join(root, `site-lesson-${locale}`);
      mkdirSync(folder, { recursive: true });
      app.answer(folder);
      await app.click(css('[data-learn-outline] input'), 'the filter of the course outline');
      await app.type(title);
      await app.click(css(`[data-learn-outline] [data-row$=${JSON.stringify(`:lesson:${LESSON}`)}]`), `the lesson ${title}`);
      if (ENTRY.reading) await app.click(css(`[data-learn-reading="${LESSON}"] [data-learn-reading-practice]`), 'Practice');
      await app.until(
        'the Guide of the lesson',
        async () => (await app.visible(css(`${GUIDE} [data-guide-actions]`))) || undefined,
        45_000,
      );
      // The plant beside the Guide is its 3D view: without WebGL 2 the canvas is hidden as soon as the renderer reports it unavailable.
      if (!(await app.eval<boolean>(`Boolean(document.createElement('canvas').getContext('webgl2'))`)))
        notPossible(
          'the window has no WebGL 2, so the 3D view cannot draw; the course outline was taken, the plant pictures were not measured',
        );
      await app.until('the plant beside the program', async () => (await app.visible(css('[data-plant-canvas]'))) || undefined, 45_000);
      await take('guide');

      // the solution of the lesson, saved and run: the plant moves
      const program = ENTRY.solution!.program;
      // the lesson shows the plant document; the program is the other tab of the group, opened for the edit and left after it
      const plantTab = await app.eval<string>(`document.querySelector('[role="tab"][aria-selected="true"][id^="editor-tab-"]')?.id ?? ''`);
      await app.click(
        css(`[role="tab"][id^="editor-tab-file:"][id$=${JSON.stringify(program.split('/').at(-1)!)}]`),
        'the tab of the program',
      );
      await putProgram(app, program, readFileSync(join(packageRoot, 'projects', ENTRY.solution!.project, program), 'utf8'));
      await pressMod(app, 'Ctrl+S');
      if (plantTab) await app.click(css(`[id=${JSON.stringify(plantTab)}]`), 'the tab of the plant');
      await app.until('the plant beside the Guide again', async () => (await app.visible(css('[data-plant-canvas]'))) || undefined);
      await app.click(button(`${say(locale, 'toolbar.run.label')} (F5)`, 'prefix'), 'Run');
      const pauseButton = button(`${say(locale, 'toolbar.pause.label')} (F6)`, 'prefix');
      await app.until('the program to run', async () => (await app.visible(pauseButton)) || undefined, 90_000);
      // the start button of the scene, held as the operator does: the box goes on the belt and the belt carries it
      await pause(2_000);
      await holdPushButton(app, 'StartButton', 'keyboard');
      await pause(500);
      await take('plant-at-speed');
      await motionFrames(app, `plant-in-motion-${locale}`);
      await take('plant-3d');

      // the Plant activity with the signals of the scene, the plant map, and the MCP connection of Preferences
      await app.click(css('[data-activity="plant"]'), 'Plant on the activity rail');
      await app.until('the signals of the plant', async () => (await app.visible(css('[data-plant-signal-list]'))) || undefined);
      await take('plant-activity');
      await palette(app, locale, 'project.plantMap');
      await app.until('the plant map', async () => (await app.visible(css('[data-plant-map-editor]'))) || undefined, 30_000);
      await take('plant-map-editor');
      await palette(app, locale, 'ai.connectMcp');
      await app.until('the MCP connection', async () => (await app.visible(css('[data-mcp-connection]'))) || undefined, 30_000);
      await take('assistant-mcp');
    },
  },
];
