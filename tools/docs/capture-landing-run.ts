// Drives ZPLC for the run of the first screen of the site (landing-run.ts says what it is): once for each theme and language, a
// temporary copy of the lesson's project is opened in the real application, the simulation is stepped scan by scan on its virtual
// clock with the Step of the command bar's transport, and between two steps, while the plant and the program stand still, the
// pictures are taken and the values of the program are read from the runtime. So a frame of the plant, a picture of the program
// and a time that go together are of the same scan of the same run, however long the computer takes to draw them: the video that
// video.ts makes of the frames shows the simulated time at real speed.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { button, css, launchApp, startHarness, type App, type Harness } from '../../packages/zplc-ide/scripts/journeyApp';
import { translate } from '../../packages/zplc-ide/src/i18n/translate';
import {
  type Box,
  FRAME_MS,
  type LadderProgram,
  LANDING_FRAMES,
  landingProgram,
  LOCALES,
  type Locale,
  plantStill,
  programFile,
  type RunRecord,
  rungCrop,
  SOURCE,
  stateOf,
  THEMES,
  type Theme,
  VARIABLES,
} from './landing-run';

const ROOT = new URL('../../', import.meta.url).pathname;
const PROGRAM = SOURCE.program.slice(SOURCE.project.length + 1);

/**
 * Scans between two frames and scans that Start is held; a scan of the project is 10 ms. The box reaches the sensor about 3 s after the
 * press, so the last frames show the belt stopped; runJson refuses the run when they do not.
 */
const SCANS_PER_FRAME = FRAME_MS / 10;
const SCANS_PRESSED = 40;
/** The first frame: two scans after the one that reads the press the box is on the belt, as the page says at that moment. */
const FIRST_SCAN = 3;
/** Two pixels of the picture for each pixel of the interface. */
const SCALE = 2;
/** The window, and the width of the editor, in pixels of the interface: the plant beside it needs PLANT, and the rungs their own. */
const WINDOW = { width: 1540, height: 960 };
const PLANT = { width: 780, height: 430 };
/**
 * The 3D view has the size of the picture, so the application fits the scene to it. Left to the window, its size follows the length
 * of the texts around it: another language, or a longer line of facts in the middle of the run, would change the picture. The bar
 * that says how far the plant is behind the wall clock is not shown: a run stepped by hand has no speed. Nothing answers to the
 * pointer: that of the virtual display rests somewhere over the window, and a part under it gets a label and an outline.
 */
const VIEW_STYLE =
  `[data-plant-canvas] { width: ${PLANT.width}px !important; height: ${PLANT.height}px !important } ` +
  `[data-plant-slowdown] { display: none } ` +
  `[data-plant-canvas], [data-ld-rung-id], [data-ld-rung-id] * { pointer-events: none !important }`;

const js = (value: unknown) => JSON.stringify(value);
const module = (path: string) => `(await import(${js(path)}))`;
/** A page expression that may await. */
const page = <T>(app: App, body: string) => app.eval<T>(`(async () => { ${body} })()`);

type Scan = RunRecord['scans'][number];

/** A picture for the page, or a frame for the video, which loses nothing before it is encoded. */
type Format = 'webp' | 'png';
/** The frames of the plant, below the folder of one run, as video.ts reads them. */
export const FRAMES = 'frames';
const frameFile = (frame: number) => join(FRAMES, `${String(frame).padStart(3, '0')}.png`);

/** The quality of a picture of the program, whose thin lines and letters show a lower one. */
const QUALITY = 86;
/**
 * That of the still of the plant, the largest thing a phone paints first (SR-08): it weighs less than half as much as at 86, and the
 * video that covers it is compressed further.
 */
const STILL_QUALITY = 75;

async function picture(app: App, clip: Box, format: Format, quality: number): Promise<Buffer> {
  const how = format === 'webp' ? { quality } : { optimizeForSpeed: true };
  const shot = (await app.cdp.command('Page.captureScreenshot', { format, ...how, clip: { ...clip, scale: 1 } })) as { data: string };
  return Buffer.from(shot.data, 'base64');
}

/** The picture once two in a row are the same: the camera has stopped, the last frame is drawn. */
async function still(app: App, clip: Box, format: Format = 'webp', quality = QUALITY): Promise<Buffer> {
  let last = await picture(app, clip, format, quality);
  for (let attempt = 0; attempt < 60; attempt++) {
    await page(app, 'await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return true;');
    const next = await picture(app, clip, format, quality);
    if (next.equals(last)) return next;
    last = next;
  }
  throw new Error('the window did not stand still between two scans');
}

const boxOf = (element: string) =>
  `(() => { const r = ${element}.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`;

/** The 3D view, which is the picture (VIEW_STYLE): all of it on the screen, with nothing over it, no label and no pointer on it. */
async function plantBox(app: App): Promise<Box> {
  const view = `document.querySelector('[data-plant-canvas]')`;
  const box = await app.eval<Box>(boxOf(view));
  const clear = await app.eval<boolean>(
    `(() => { const r = ${view}.getBoundingClientRect(); const [w, h] = [r.width - 1, r.height - 1]; ` +
      `const points = [[1, 1], [w, 1], [1, h], [w, h], [w / 2, h / 2]]; ` +
      // the view does not take the pointer (VIEW_STYLE), so what is found where it is free is the element around it
      `return !document.querySelector('[data-plant-part-label]') && !${view}.matches(':hover') && ` +
      `points.every(([x, y]) => document.elementFromPoint(r.x + x, r.y + y)?.contains(${view})); })()`,
  );
  if (!clear || box.width !== PLANT.width || box.height !== PLANT.height)
    throw new Error(`the 3D view (${js(box)}) is covered, cut, labelled, under the pointer, or not ${PLANT.width}x${PLANT.height}`);
  return box;
}

async function programBox(app: App): Promise<Box> {
  const cut = await app.eval<string[]>(
    `[...document.querySelectorAll('[data-ld-rung-id] .truncate')].filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent)`,
  );
  if (cut.length > 0) throw new Error(`the editor cuts a comment: ${cut.join(' | ')}`);
  const rungs = await app.eval<{ card: Box; scrolls: boolean }[]>(
    `[...document.querySelectorAll('[data-ld-rung-id]')].map((rung) => { const view = rung.querySelector('svg').parentElement; ` +
      `return { card: ${boxOf('view.parentElement')}, scrolls: view.scrollWidth > view.clientWidth }; })`,
  );
  if (rungs.some(({ scrolls }) => scrolls)) throw new Error('a rung is wider than its card: the editor needs more width');
  return rungCrop(rungs.map(({ card }) => card));
}

/** Makes the program pane as wide as the rungs need, by the separator a person drags. */
async function narrowEditor(app: App): Promise<void> {
  const separator = await app.eval<Box>(boxOf(`document.getElementById('editor-groups-separator')`));
  const spare = await app.eval<number>(
    `(() => { const view = document.querySelector('[data-ld-rung-id] svg').parentElement; ` +
      `return view.clientWidth - parseFloat(view.querySelector('svg').style.minWidth); })()`,
  );
  const from = { x: separator.x + separator.width / 2, y: separator.y + separator.height / 2 };
  const mouse = (type: string, x: number, buttons: number) =>
    app.cdp.command('Input.dispatchMouseEvent', { type, x, y: from.y, button: buttons ? 'left' : 'none', buttons, clickCount: 1 });
  await mouse('mouseMoved', from.x, 0);
  await mouse('mousePressed', from.x, 1);
  for (let step = 1; step <= 10; step++) await mouse('mouseMoved', from.x - (spare * step) / 10, 1);
  await app.cdp.command('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: from.x - spare,
    y: from.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  });
  await app.cdp.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 4 });
}

/** The T or F that the editor shows beside each element, by its variable. */
const shownValues = (app: App) =>
  app.eval<[name: string, shown: string][]>(
    `[...document.querySelectorAll('[data-ld-rung-id] [data-ld-element-id]')].map((e) => { ` +
      `const symbol = e.closest('foreignObject').parentElement; ` +
      `const names = [...symbol.querySelectorAll('text')].map((t) => t.textContent); ` +
      `const badge = symbol.querySelector('[data-signal] text')?.textContent ?? ''; ` +
      `return [names.find((name) => ${js(VARIABLES)}.includes(name)), badge.slice(-1)]; })`,
  );

async function openCopy(app: App, folder: string, locale: Locale, theme: Theme): Promise<void> {
  await app.cdp.command('Emulation.setDeviceMetricsOverride', { ...WINDOW, deviceScaleFactor: SCALE, mobile: false });
  await app.eval(
    `(() => { const key = 'zplc-ide-settings'; const stored = JSON.parse(localStorage.getItem(key) || '{}'); ` +
      `Object.assign(stored.settings ?? stored, { language: ${js(locale)}, plantQuality: 'high' }); ` +
      `localStorage.setItem(key, JSON.stringify(stored)); localStorage.setItem('zplc-ide-theme', ${js(theme)}); })()`,
  );
  await app.reload();
  const open = button(translate(locale, 'welcome.open.title'), 'contains');
  await app.until(`the Welcome screen in ${locale}`, async () => (await app.visible(open)) || undefined, 45_000);
  app.answer(folder);
  await app.click(open, 'Open project');
  await app.until('the four rungs', async () => (await app.visible(css('[data-ld-rung-id]'))) || undefined, 45_000);
  // before the 3D view exists: it never gets a pointer
  await app.eval(
    `(() => { const style = document.createElement('style'); style.textContent = ${js(VIEW_STYLE)}; document.head.append(style); })()`,
  );
  await page(app, `return ${module('/src/commands/bus.ts')}.runCommand('view.plant');`);
  await app.until('the plant beside the program', async () => (await app.visible(css('[data-plant-canvas]'))) || undefined, 60_000);
  await page(
    app,
    `const shell = ${module('/src/store/useShellLayout.ts')}.useShellLayout.getState(); ` +
      `shell.setPrimaryVisible(false); shell.setSecondaryVisible(false); ` +
      `const ide = ${module('/src/store/useIDEStore.ts')}.useIDEStore.getState(); if (!ide.isConsoleCollapsed) ide.toggleConsole(); ` +
      `return true;`,
  );
}

/** Builds, starts the simulator and holds it, and catches the runtime the session steps, to read the program after each scan. */
async function holdSimulation(app: App): Promise<void> {
  await page(
    app,
    `const { NativeAdapter } = ${module('/src/runtime/nativeAdapter.ts')}; const step = NativeAdapter.prototype.scenarioStep; ` +
      `NativeAdapter.prototype.scenarioStep = async function (atMs) { ` +
      `window.__landing = { runtime: this, atMs }; return step.call(this, atMs); }; ` +
      `return true;`,
  );
  // Step on a stopped simulation builds, starts the simulator, loads the program and stops before the first scan
  await page(app, `return ${module('/src/commands/bus.ts')}.runCommand('debug.step');`);
  await app.until(
    'the program in the simulator, before its first scan',
    () =>
      page<boolean>(
        app,
        `const { connected, compiled, busy } = ${module('/src/commands/bus.ts')}.getCommandState(); ` +
          `const plant = ${module('/src/store/useTransport.ts')}.registeredPlantTransport(); ` +
          `return connected && compiled && !busy && plant?.state === 'stopped';`,
      ),
    120_000,
  );
}

/**
 * Runs `count` scans and returns, for each, its simulated time and what the program holds after it. The window draws nothing until the
 * last one: a frame of the 3D view in software costs a second, and only the scans with a picture need it.
 */
const step = (app: App, count: number) =>
  page<Scan[]>(
    app,
    `const transport = ${module('/src/store/useTransport.ts')}.registeredPlantTransport(); ` +
      `const { resolveVariable } = ${module('/src/monitoring/debugVariables.ts')}; ` +
      `const { debugMap } = ${module('/src/store/useIDEStore.ts')}.useIDEStore.getState().debug; ` +
      `const wanted = ${js(VARIABLES)}.map((name) => ({ ...resolveVariable(debugMap, ${js(PROGRAM)}, name), name })); const scans = []; ` +
      `const draw = window.requestAnimationFrame; const held = []; window.requestAnimationFrame = (frame) => held.push(frame); ` +
      `try { for (let n = 0; n < ${count}; n++) { await transport.step(); const { runtime, atMs } = window.__landing; ` +
      `const read = await runtime.readWatchVariables(wanted); ` +
      `scans.push({ atMs, values: Object.fromEntries(read.map(({ name, value }) => [name, value])) }); } } ` +
      `finally { window.requestAnimationFrame = draw; held.forEach((frame) => draw.call(window, frame)); } ` +
      `if (transport.state !== 'paused') throw new Error('the simulation is ' + transport.state); return scans;`,
  );

/**
 * The push button of the scene, pressed as its control in the Plant panel takes it. The events go to the control itself: a click
 * would leave the keyboard focus on it, and the view marks a focused part with a label.
 */
const press = (app: App, down: boolean) =>
  app.eval(
    `document.querySelector('[data-plant-press="StartButton"]')` +
      `.dispatchEvent(new PointerEvent('pointer${down ? 'down' : 'up'}', { bubbles: true }))`,
  );

async function oneRun(harness: Harness, root: string, out: string, theme: Theme, locale: Locale): Promise<RunRecord> {
  const project = join(root, 'belt-to-sensor');
  cpSync(join(ROOT, SOURCE.project), project, { recursive: true });
  const shipped = JSON.parse(readFileSync(join(ROOT, SOURCE.program), 'utf8')) as LadderProgram;
  writeFileSync(join(project, PROGRAM), JSON.stringify(landingProgram(shipped, locale), null, 2));
  const { app, stop } = await launchApp(harness, root, {}, { gl: 'software', stable: true });
  try {
    await openCopy(app, project, locale, theme);
    await narrowEditor(app);
    await holdSimulation(app);
    await page(app, `return ${module('/src/commands/bus.ts')}.runCommand('view.fitPlantScene');`);
    // the plant and the program at rest, on the first scans; the video starts with the press
    await step(app, 5);
    await still(app, await plantBox(app));

    const scans: Scan[] = [];
    const frames: number[] = [];
    const taken = new Set<number>();
    let program: Box | undefined;
    mkdirSync(join(out, FRAMES), { recursive: true });
    await press(app, true);
    for (let frame = 0; frame < LANDING_FRAMES; frame++) {
      const until = frame * SCANS_PER_FRAME + FIRST_SCAN;
      if (scans.length < SCANS_PRESSED && until > SCANS_PRESSED) {
        scans.push(...(await step(app, SCANS_PRESSED - scans.length)));
        await press(app, false);
      }
      scans.push(...(await step(app, until - scans.length)));
      const { atMs, values } = scans.at(-1)!;
      frames.push(atMs);
      const plant = await plantBox(app);
      writeFileSync(join(out, frameFile(frame)), await still(app, plant, 'png'));
      if (frame === 0) writeFileSync(join(out, plantStill(theme)), await still(app, plant, 'webp', STILL_QUALITY));

      const state = stateOf(values);
      if (state === undefined || taken.has(state)) continue;
      taken.add(state);
      await app.until(`the editor to show the values of the program at ${atMs} ms`, async () => {
        const shown = await shownValues(app);
        return shown.length === 8 && shown.every(([name, value]) => value === (values[name as keyof typeof values] ? 'T' : 'F'));
      });
      program = await programBox(app);
      writeFileSync(join(out, programFile(theme, locale, state)), await still(app, program));
    }
    if (!program) throw new Error('the program reached none of its three states');
    const size = ({ width, height }: Pick<Box, 'width' | 'height'>): [number, number] => [width * SCALE, height * SCALE];
    return { scans, frames, size: { plant: size(PLANT), program: size(program) } };
  } catch (error) {
    const shot = (await app.cdp.command('Page.captureScreenshot', { format: 'png' }).catch(() => undefined)) as
      { data: string } | undefined;
    if (shot) writeFileSync(join(out, `failed-${theme}-${locale}.png`), Buffer.from(shot.data, 'base64'));
    throw error;
  } finally {
    await stop();
  }
}

/**
 * The four runs, their pictures and their frames below `out`, by `<theme>-<locale>`. The view of the plant has no words, so a theme has
 * one video: the run in the second language must draw every frame of it again, byte for byte. That is also the proof that a recording
 * depends on the simulation only, and not on the computer or the moment.
 */
export async function captureLandingRuns(out: string): Promise<Record<string, RunRecord>> {
  const { harness, scratch, stop } = await startHarness();
  const runs: Record<string, RunRecord> = {};
  try {
    for (const theme of THEMES) {
      for (const locale of LOCALES) {
        const name = `${theme}-${locale}`;
        const folder = join(out, name);
        mkdirSync(join(folder, 'landing/run'), { recursive: true });
        const root = mkdtempSync(join(scratch, 'landing-'));
        const started = Date.now();
        runs[name] = await oneRun(harness, root, folder, theme, locale);
        rmSync(root, { recursive: true, force: true });
        console.log(`docs-screenshots: the run in ${name} took ${Math.round((Date.now() - started) / 1000)} s`);
      }
      const different = Array.from({ length: LANDING_FRAMES }, (_, frame) => frameFile(frame)).filter((file) => {
        const [first, ...others] = LOCALES.map((locale) => readFileSync(join(out, `${theme}-${locale}`, file)));
        return others.some((other) => !other.equals(first!));
      });
      if (different.length > 0) throw new Error(`one video cannot serve both languages, these frames differ: ${different.join(', ')}`);
    }
  } finally {
    await stop();
  }
  return runs;
}
