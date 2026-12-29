/**
 * Captures of the 3D plant from the product's own renderer (spec 012 VIS-014, VIS-015, VIS-016), for a person to judge the look:
 *
 *   bun scripts/plant/capture.ts [--out <dir>] [--scenes a,b] [--sizes 480x640,1280x720] [--modes light,dark] [--levels low,high]
 *                                [--no-states] [--no-looks] [--state working] [--webp 82] [--small 320x180]
 *   bun scripts/plant/capture.ts --catalogue [--out <dir>] [--modes light,dark] [--levels low,high]
 *   bun scripts/plant/capture.ts --fps [--uncapped] [--scenes a,b] [--seconds 30] [--no-rates] [--software]
 *   bun scripts/plant/capture.ts --openings 5 [--scenes a,b] [--seconds 20] [--software]
 *   bun scripts/plant/capture.ts --concepts <dir of the concept images> [--out <dir>]
 *   bun scripts/plant/capture.ts --check states [--kinds belt,sensor diffuse] [--out <dir>]
 *   bun scripts/plant/capture.ts --check colours [--out <dir>]
 *   bun scripts/plant/capture.ts --uxv [--out <dir>] [--scenes a,b] [--sizes 1280x720] [--states a,b]   (bun run capture:uxv-3d)
 *
 * For each scene: one frame per size, display mode and quality level of the scene at work (belts running, an item on the way), a
 * contact sheet that labels each frame (`<scene>-looks.png`), and for belt-to-sensor the state pairs of VIS-016 in each display mode
 * (`belt-to-sensor-states.png`). `--webp` writes the frames of the scenes as WebP of that quality instead of PNG (the pictures of the
 * documentation), and `--small` a second one of each in that size, made from the same frame (`<name>-small.webp`).
 *
 * `--concepts` instead draws the subjects of the concept images and sets each beside its concept
 * (`concepts.png`). It starts the development server and a window of the application with software GL (SwiftShader,
 * headless): those frames are what the renderer draws, but their timing says nothing about a GPU.
 *
 * `--catalogue` instead draws every part kind that has a model in each of its states, and each item look, one small frame each at a
 * camera that frames the part's bounds (scripts/plant/catalogueStates.ts), and sets them on one contact sheet per display mode and
 * quality level (`catalogue-<mode>-<level>.png`), each cell labelled with the kind and the state. Beside each sheet it draws the first
 * view, at scene size (1280 x 720), of the capture fixture scripts/plant/sensorKinds.scene.json, a belt with a diffuse and a
 * capacitive sensor side by side (`sensor-kinds-scene-<mode>-<level>.png`), so two sensor kinds can be judged where a scene shows them.
 *
 * `--check` instead runs a check of plan-vis E1 (scripts/plant/e1Checks.ts) and exits non-zero on any finding: `states`, one state
 * pair of each stateful part kind at a shipped scene that holds it, in each display mode and with reduced motion for the conveyors,
 * changes more than 1 % of the part's box by more than 24 of 255 in a channel (VIS-016; `states.json`, `states-<mode>.png`);
 * `colours`, every colour word the lessons and scenes name for items is drawn within 25 degrees of its hue in light and dark, an
 * item with no named colour differs from each, a lid and a base differ from the conveyor under them, and in high contrast each
 * coloured item keeps its outline (VIS-018, VIS-009; `colours.json`, `colours-<scene>-<mode>-<level>.png`).
 *
 * `--uxv` instead draws the 3D set of spec 014 decision D-36 (scripts/plant/uxvSet.ts: every shipped scene at three window shapes,
 * a reduced set at each quality level, display mode and reduced motion) into a run of the UXV tools: `<name>.png`, `manifest.json`
 * and a sheet, which `bun run merge:uxv` joins to the other runs of a pass. Its `--out` (default
 * `<repository>/.cache/claude-ux-review/uxv-3d`) follows the rule of scripts/ux/capture.ts and is emptied; it exits 1 when a frame
 * could not be drawn or none is selected. `--scenes`, `--sizes` and `--states` keep only the shots of those scenes, window shapes
 * and states (a partial run, XR-21).
 *
 * `--fps` instead opens a real window with the GPU on (it needs a display and port 3000 free, which the application's development
 * window uses) and measures, on a 1920 x 1080 canvas, the level Automatic quality picks for each scene with the cost of a frame at each
 * level it tried (PL-01), and then the frame rate of each scene per quality level, with the 1-minute load average before each run.
 * Before them it takes the first measure apart (frameCost.ts): the calls and the wait for the card of its frames, the pause between its
 * batches, the same frames back to back and several in a row, the card's own time for a frame in a view that runs, and the frequency
 * of the card meanwhile (Linux with amdgpu; elsewhere it says it cannot be read). `--no-rates` leaves the frame rates out; `--software`
 * draws headless with software GL, only to see that the command works.
 *
 * `--openings <n>` opens each scene that many times as Studio does, in the canvas of the plant panel with Automatic quality, at the pace
 * of the display (openings.ts): the level its first measure picks each time and what a frame of it cost. Then each scene runs at the high
 * level for `--seconds` and the frames of the display that got no new picture are counted. Last, in a window without a frame limit, it
 * takes sixty frames of a scene that just opened, the same again, and again after a rest (`openings.json`). Every opening has a window of
 * its own, as a start of Studio has: a page that is loaded again and again loses its process to Chromium about once in twenty. Evidence
 * level: the renderer and the plant core in a page of the development build, not the packaged application.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Glob } from 'bun';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { trustedDevelopmentRendererUrl } from '../../electron/security';
import type { BodyPose, PlantSnapshot } from '../../src/plant/contracts';
import { snapshotBounds } from '../../src/plant/view/geometry';
import { SCENE_INDEX } from '../../src/generated/sceneIndex';
import { assertSafeOut } from '../ux/capture';
import { CATALOGUE, catalogueCamera, catalogueKindCells, ITEMS } from './catalogueStates';
import type { ColourRecord, StateRecord } from './e1Checks';
import { colourProblems, colourWords, stateProblems } from './e1Checks';
import sensorKindsScene from './sensorKinds.scene.json';
import { drawWindow, until } from '../journeyApp';
import { electronFlags, runSteady } from './launch';
import { clockDuring, clockText, costLine, median, slowest5, type ClockSample } from './frameCost';
import type { opening } from './openings';
import type { automaticLevel, frameCosts, frameRate, freshAndAgain } from './shots';
import { onlyShots, runUxvSet, type Drawn } from './uxvSet';
import {
  assert,
  Cdp,
  drain,
  electronExecutable,
  freePort,
  HOST,
  packageRoot,
  stop,
  waitFor,
  type OwnedProcess,
} from '../run-desktop-smoke';

const flag = (name: string): string | undefined => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : undefined;
};
const fps = process.argv.includes('--fps');
/** How many times each scene is opened. */
const openings = Number(flag('openings') ?? 0);
const catalogueMode = process.argv.includes('--catalogue');
const uxv = process.argv.includes('--uxv');
/** Frame rate with no display cap: frames do not wait for vsync or for the compositor, which also holds back a window it does not show. */
const uncapped = process.argv.includes('--uncapped');
/** A trial of --fps without the card and without a window: its numbers mean nothing. */
const software = process.argv.includes('--software');
const fpsSize = software ? [480, 270] : [1920, 1080];
const out = resolve(flag('out') ?? join(packageRoot, '..', '..', '.cache', 'claude-ux-review', uxv ? 'uxv-3d' : 'plant-pilot'));
const scenes = (
  flag('scenes') ??
  (openings ? 'belt-to-sensor,balanced-production-line,merge-lines' : fps ? 'belt-to-sensor,merge-lines' : 'belt-to-sensor')
).split(',');
const sizes = (flag('sizes') ?? '480x640,1280x720,1920x1080').split(',').map((s) => s.split('x').map(Number) as [number, number]);
const seconds = Number(flag('seconds') ?? (openings ? 20 : 30));
const MODES = (flag('modes') ?? 'light,dark,high-contrast').split(',') as Array<'light' | 'dark' | 'high-contrast'>;
const LEVELS = (flag('levels') ?? 'low,medium,high').split(',') as Array<'low' | 'medium' | 'high'>;
/** The state pairs of VIS-016 on belt-to-sensor, drawn at 1280 x 720 at the medium level. */
const PAIRS = [
  ['diffuse sensor', 'eye-far', 'clear', 'detecting'],
  ['push button', 'start', 'released', 'pressed'],
  ['belt', 'belt', 'stopped', 'running'],
] as const;

/** The part's box grown by half its size on each side, at least 160 by 120 pixels, inside the frame. */
function around(rect: { x: number; y: number; w: number; h: number }, width: number, height: number) {
  const w = Math.min(width, Math.max(160, rect.w * 2));
  const h = Math.min(height, Math.max(120, rect.h * 2));
  const x = Math.min(Math.max(0, rect.x + rect.w / 2 - w / 2), width - w);
  const y = Math.min(Math.max(0, rect.y + rect.h / 2 - h / 2), height - h);
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

/** How many loads and tasks were started again because the network of the host changed under them: every report says it. */
let repeated = 0;
const repeat = (line: string): void => {
  repeated += 1;
  console.log(`  ${line}`);
};
/** Waits until the page draws the application, after loading it again if asked: a load that the network of the host cut is repeated. */
const drawn = (page: Cdp, reload: boolean): Promise<void> =>
  drawWindow(
    page,
    (what, check) => until(what, check, 100_000), // three times as long at the most: a loaded machine needs it
    async <V>(expression: string) => (await page.evaluate(expression)) as V,
    repeat,
    reload,
  );

/** Runs `body` in a new window; `settle` false leaves its page as it opened, for a measure of what a first opening costs. */
async function withWindow<T>(gpu: boolean, body: (page: Cdp) => Promise<T>, noLimit = uncapped, settle = true): Promise<T> {
  const root = join(process.env.TMPDIR ?? '/tmp', `zplc-plant-capture-${process.pid}`);
  mkdirSync(root, { recursive: true });
  // The application's development window: a smoke port only with --headless; a real window loads the fixed development port.
  const port = gpu ? 3000 : await freePort();
  const output: string[] = [];
  const vite: OwnedProcess = Bun.spawn([process.execPath, 'run', 'vite', '--host', HOST, '--port', String(port), '--strictPort'], {
    cwd: packageRoot,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  drain(vite, output, 'vite');
  let electron: OwnedProcess | undefined;
  let page: Cdp | undefined;
  try {
    await waitFor('the development server', async () =>
      (await fetch(`http://${HOST}:${port}/`).catch(() => null))?.ok ? true : undefined,
    );
    assert(vite.exitCode === null, `Vite could not take port ${port}.`);
    const cdpPort = await freePort();
    electron = Bun.spawn(
      [electronExecutable(), ...electronFlags(gpu, { port, cdpPort, profile: join(root, 'profile'), uncapped: noLimit }), '.'],
      {
        cwd: packageRoot,
        stdout: 'pipe',
        stderr: 'pipe',
        env: { ...process.env, NODE_ENV: 'development', ZPLC_PERSIST_ROOT: join(root, 'persist') },
      },
    );
    drain(electron, output, 'electron');
    const target = await waitFor('the application window', async () => {
      const targets = (await fetch(`http://${HOST}:${cdpPort}/json/list`)
        .then((r) => r.json())
        .catch(() => [])) as Array<{ type?: string; url?: string; webSocketDebuggerUrl?: string }>;
      return targets.find((t) => t.type === 'page' && t.url === trustedDevelopmentRendererUrl(port) && t.webSocketDebuggerUrl)
        ?.webSocketDebuggerUrl;
    });
    page = await Cdp.connect(target);
    for (const method of ['Runtime.enable', 'Log.enable', 'Page.enable', 'Page.bringToFront']) await page.command(method);
    await drawn(page, false);
    // In a worktree that has not served this page yet, Vite finds three and the physics when they are first asked for, prepares them and
    // loads the page again, and whatever ran in it is gone. So a small frame is drawn first, until the page outlives one.
    for (let tries = 0, settled = !settle; !settled && tries < 10; tries++) {
      const frame = `m.shot({ scene: 'belt-to-sensor', quality: 'low', mode: 'light', width: 160, height: 90, state: 'rest' })`;
      const drawn = await page
        .evaluate(`(window.__settled = true, import('/scripts/plant/shots.ts').then((m) => ${frame}).then(() => true))`)
        .catch(() => false);
      await Bun.sleep(1500);
      settled = drawn === true && (await page.evaluate('window.__settled === true').catch(() => false)) === true;
    }
    // The measured canvas is laid out at 1920 x 1080 whatever the window's size; the window is asked for that size when it can be.
    if (gpu)
      await page
        .command('Browser.getWindowForTarget')
        .then((w) =>
          page!.command('Browser.setWindowBounds', {
            windowId: (w as { windowId: number }).windowId,
            bounds: { windowState: 'normal', width: 1920, height: 1080 },
          }),
        )
        .catch(() => undefined);
    return await body(page);
  } catch (error) {
    throw new Error(`${error instanceof Error ? error.message : String(error)}\n${output.join('').slice(-3_000)}`);
  } finally {
    if (page) void page.command('Browser.close').catch(() => undefined);
    if (electron) await Promise.race([electron.exited, Bun.sleep(3_000)]);
    page?.close();
    if (electron) await stop(electron);
    await stop(vite);
  }
}

const call = (page: Cdp, expression: string) => page.evaluate(`import('/scripts/plant/shots.ts').then((m) => ${expression})`);
const save = (name: string, png: string) => {
  writeFileSync(join(out, name), Buffer.from(png.slice(png.indexOf(',') + 1), 'base64'));
  return join(out, name);
};

/** A frame as WebP of that quality, in its own size or drawn again in a smaller one. */
const asWebp = (page: Cdp, png: string, quality: number, size?: string) =>
  page.evaluate(
    `(async () => { const image = new Image(); image.src = ${JSON.stringify(png)}; await image.decode(); ` +
      `const [w, h] = ${JSON.stringify(size?.split('x').map(Number) ?? [])}; const c = document.createElement('canvas'); ` +
      `c.width = w ?? image.width; c.height = h ?? image.height; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; ` +
      `g.drawImage(image, 0, 0, c.width, c.height); return c.toDataURL('image/webp', ${quality / 100}); })()`,
  ) as Promise<string>;

async function captures(page: Cdp): Promise<void> {
  const webp = flag('webp') === undefined ? undefined : Number(flag('webp'));
  for (const scene of process.argv.includes('--no-looks') ? [] : scenes) {
    const cells: Array<{ png: string; label: string }> = [];
    for (const [w, h] of sizes)
      for (const mode of MODES)
        for (const quality of LEVELS) {
          const spec = { scene, quality, mode, width: w, height: h, state: flag('state') ?? 'working' };
          const { png } = (await call(page, `m.shot(${JSON.stringify(spec)})`)) as { png: string };
          const name = `${scene}-${w}x${h}-${mode}-${quality}`;
          if (webp === undefined) save(`${name}.png`, png);
          else {
            save(`${name}.webp`, await asWebp(page, png, webp));
            if (flag('small')) save(`${name}-small.webp`, await asWebp(page, png, webp, flag('small')));
          }
          cells.push({ png, label: `${w}x${h} · ${mode} · ${quality}` });
          console.log(`  ${name}`);
        }
    const looks = (await call(
      page,
      `m.sheet(${JSON.stringify(`${scene}: sizes x display modes x quality levels (software GL, renderer in the page)`)}, ` +
        `${JSON.stringify(cells)}, 3, { w: 420, h: 300 })`,
    )) as string;
    console.log(`  sheet ${save(`${scene}-looks.png`, looks)}`);
  }
  if (!scenes.includes('belt-to-sensor') || process.argv.includes('--no-states')) return;
  const cells: Array<{ png: string; label: string }> = [];
  const closeUps: Array<{ png: string; label: string; crop: ReturnType<typeof around> }> = [];
  for (const [part, id, a, b] of PAIRS)
    for (const mode of MODES)
      for (const state of [a, b]) {
        const spec = { scene: 'belt-to-sensor', quality: 'medium', mode, width: 1280, height: 720, state, focus: id };
        const shot = (await call(page, `m.shot(${JSON.stringify(spec)})`)) as { png: string; rect?: Parameters<typeof around>[0] };
        save(`belt-to-sensor-state-${part.replace(' ', '-')}-${state}-${mode}.png`, shot.png);
        cells.push({ png: shot.png, label: `${part}: ${state} · ${mode}` });
        if (shot.rect) closeUps.push({ png: shot.png, label: `${part}: ${state} · ${mode}`, crop: around(shot.rect, 1280, 720) });
      }
  for (const state of ['stopped', 'running']) {
    const spec = { scene: 'belt-to-sensor', quality: 'medium', mode: 'light', width: 1280, height: 720, state, reducedMotion: true };
    const { png } = (await call(page, `m.shot(${JSON.stringify(spec)})`)) as { png: string };
    save(`belt-to-sensor-state-belt-${state}-reduced-motion.png`, png);
    cells.push({ png, label: `belt: ${state} · light · reduced motion` });
  }
  const states = (await call(
    page,
    `m.sheet('belt-to-sensor: each state pair (VIS-016) in each display mode, medium, 1280x720', ${JSON.stringify(cells)}, 6, ` +
      `{ w: 300, h: 170 })`,
  )) as string;
  console.log(`  sheet ${save('belt-to-sensor-states-full.png', states)}`);
  const close = (await call(
    page,
    `m.sheet('belt-to-sensor: each state pair (VIS-016), close-up on the part, medium, from 1280x720 frames', ` +
      `${JSON.stringify(closeUps)}, 6, { w: 300, h: 225 })`,
  )) as string;
  console.log(`  sheet ${save('belt-to-sensor-states.png', close)}`);
}

/**
 * The subjects of the concept images (specs/012-zplc-2-1-plant-simulation/concepts), each drawn from belt-to-sensor at 1280 x 720 at
 * the high level in light mode: the first view, and three close-ups from a camera of the capture's own.
 */
const SUBJECTS = [
  { name: 'overview', image: 'concept-station.jpg', concept: 'station', state: 'working' },
  {
    name: 'belt-end',
    image: 'concept-conveyor-detail.jpg',
    concept: 'belt end',
    state: 'working',
    camera: { position: [1.85, 0.32, 0.95], target: [1.05, 0.38, 0.05] },
  },
  {
    name: 'sensor-detecting',
    image: 'concept-sensor.jpg',
    concept: 'photoelectric sensor',
    state: 'detecting',
    camera: { position: [0.28, 0.78, -0.92], target: [0.74, 0.56, -0.38] },
  },
  {
    name: 'push-button',
    image: 'concept-controls.jpg',
    concept: 'control station',
    state: 'released',
    camera: { position: [-1.62, 0.78, -1.32], target: [-0.82, 0.38, -0.42] },
  },
] as const;

async function conceptSheet(page: Cdp, dir: string): Promise<void> {
  const cells: Array<{ png: string; label: string }> = [];
  for (const s of SUBJECTS) {
    const camera = 'camera' in s ? s.camera : undefined;
    const spec = { scene: 'belt-to-sensor', quality: 'high', mode: 'light', width: 1280, height: 720, state: s.state, camera };
    const { png } = (await call(page, `m.shot(${JSON.stringify(spec)})`)) as { png: string };
    console.log(`  ${save(`concept-${s.name}.png`, png)}`);
    const jpeg = `data:image/jpeg;base64,${readFileSync(join(dir, s.image)).toString('base64')}`;
    cells.push({ png: jpeg, label: `concept: ${s.concept}` }, { png, label: `pilot: ${s.name.replace('-', ' ')} (high)` });
  }
  const sheet = (await call(
    page,
    `m.sheet('belt-to-sensor beside the concept images (software GL, renderer in the page, 1280x720, high, light)', ` +
      `${JSON.stringify(cells)}, 2, { w: 800, h: 450 })`,
  )) as string;
  console.log(`  sheet ${save('concepts.png', sheet)}`);
}

/** One small frame of the catalogue: its camera frames the bounds of what is drawn, from the same direction for every cell. */
const CELL = { width: 400, height: 300 } as const;
const CELL_ASPECT = CELL.width / CELL.height;
const emptySnapshot = (parts: PlantSnapshot['parts'], items: PlantSnapshot['items']): PlantSnapshot => ({
  timeMs: 0,
  scans: 0,
  parts,
  items,
  facts: {},
});

/**
 * The catalogue (plan-vis C8). A stage of belt-to-sensor stays open per display mode and quality level and is handed one snapshot per
 * cell: the part views of a kind in a state, alone on the floor (a machine whole), or one item. Every state cell of one kind uses
 * the same camera fitted to the union of all its states (S3-11).
 */
async function catalogue(page: Cdp): Promise<void> {
  const cells = [
    ...(await Promise.all(CATALOGUE.map((kind) => catalogueKindCells(kind, CELL_ASPECT)))).flat(),
    ...ITEMS.map((item) => {
      const [, h] = item.pose.size;
      const pose: BodyPose = { id: item.id, part: 'box', q: [0, 0, 0, 1], p: [0, h / 2, 0], ...item.pose };
      const snapshot = emptySnapshot([], [pose]);
      return { label: `item: ${item.label}`, snapshot, camera: catalogueCamera(snapshotBounds(snapshot)!, CELL_ASPECT) };
    }),
  ];
  for (const mode of MODES)
    for (const quality of LEVELS) {
      const frames: Array<{ png: string; label: string }> = [];
      for (const cell of cells) {
        const spec = { mode, quality, ...CELL, snapshot: cell.snapshot, camera: cell.camera };
        const png = (await page.evaluate(
          `import('/scripts/plant/stage.ts').then(async (s) => {
            const spec = ${JSON.stringify(spec)};
            const key = spec.mode + '/' + spec.quality;
            if (window.__cat?.key !== key) {
              window.__cat?.stage.dispose();
              window.__cat = { key, stage: await s.openStage('belt-to-sensor', spec) };
            }
            const { stage } = window.__cat;
            stage.scene.cameras.splice(1);
            stage.scene.cameras.push({ name: 'catalogue', ...spec.camera });
            stage.renderer.setCameraAnimation?.(false);
            stage.renderer.setSnapshot(spec.snapshot);
            stage.renderer.setCameraPreset('catalogue');
            await stage.renderer.ready?.();
            stage.renderer.setSnapshot(spec.snapshot);
            await s.frames(3);
            return stage.canvas.toDataURL('image/png');
          })`,
        )) as string;
        frames.push({ png, label: cell.label });
      }
      const sheet = (await call(
        page,
        `m.sheet(${JSON.stringify(`catalogue: every part in every state, ${mode}, ${quality} (software GL, renderer in the page)`)}, ` +
          `${JSON.stringify(frames)}, 8, { w: 300, h: 225 })`,
      )) as string;
      console.log(`  sheet ${save(`catalogue-${mode}-${quality}.png`, sheet)} (${frames.length} cells)`);
      const spec = { scene: sensorKindsScene, quality, mode, width: 1280, height: 720, state: 'rest' };
      const { png } = (await call(page, `m.shot(${JSON.stringify(spec)})`)) as { png: string };
      console.log(`  ${save(`sensor-kinds-scene-${mode}-${quality}.png`, png)}`);
    }
  await page.evaluate(`(window.__cat?.stage.dispose(), true)`);
}

/** The first amdgpu card of the system: the files that give its frequency and its load. */
function amdCard(): { clock: string; busy: string } | undefined {
  try {
    for (const name of readdirSync('/sys/class/drm')) {
      if (!/^card\d+$/.test(name)) continue;
      const device = `/sys/class/drm/${name}/device`;
      for (const hwmon of readdirSync(join(device, 'hwmon'))) {
        const files = { clock: join(device, 'hwmon', hwmon, 'freq1_input'), busy: join(device, 'gpu_busy_percent') };
        readFileSync(files.clock);
        readFileSync(files.busy);
        return files;
      }
    }
  } catch {
    // another system, or another card
  }
  return undefined;
}

/** Reads the frequency and the load of the card every 5 ms while `body` runs; no sample where the system does not give them. */
async function withCardWatched(body: (samples: readonly ClockSample[]) => Promise<void>): Promise<void> {
  const samples: ClockSample[] = [];
  const card = amdCard();
  const read = (file: string) => Number(readFileSync(file, 'utf8'));
  const timer = card
    ? setInterval(() => samples.push({ at: Date.now(), mhz: Math.round(read(card.clock) / 1e6), busy: read(card.busy) }), 5)
    : undefined;
  try {
    await body(samples);
  } finally {
    clearInterval(timer);
  }
}

/** The first measure of Automatic quality taken apart, scene by scene (PL-01). */
async function measureParts(page: Cdp, card: readonly ClockSample[]): Promise<Array<Record<string, unknown>>> {
  const out: Array<Record<string, unknown>> = [];
  const of = (s: { median: number; slow: number } | null) => (s ? `${s.median.toFixed(1)} (${s.slow.toFixed(1)})` : 'not given');
  console.log('  ms per frame at the high level: the median, and in brackets the slowest 5 %');
  for (const scene of scenes) {
    const load = loadavg()[0]!;
    const cost = await task<Awaited<ReturnType<typeof frameCosts>>>(
      page,
      `import('/scripts/plant/shots.ts').then((m) => m.frameCosts(${JSON.stringify(scene)}, ${fpsSize.join(', ')}))`,
      20, // on a software renderer a frame takes a quarter of a second
    );
    const phases = Object.entries(cost.phases).map(([name, c]) => ({ name, ...c, clock: clockDuring(card, c.from, c.to) }));
    const running = { ...cost.running, clock: clockDuring(card, cost.running.from, cost.running.to) };
    out.push({ scene, load1: Number(load.toFixed(2)), phases, running });
    console.log(`  ${scene}, load ${load.toFixed(2)}`);
    for (const c of phases) console.log(`    ${costLine(c.name, c, c.clock)}`);
    console.log(
      `    ${'running'.padEnd(30)} calls ${of(running.calls)}, card ${of(running.card)}, frame to frame ${of(running.interval)}; ` +
        clockText(running.clock),
    );
  }
  return out;
}

/** What Automatic quality does each time a scene is opened, and how a scene runs at the level it should pick (PL-01). */
async function measureOpening(page: Cdp, card: readonly ClockSample[], scene: string, n: number) {
  const ms = (all: readonly number[]) => (all.length > 0 ? `${median(all).toFixed(1)} (${slowest5(all).toFixed(1)})` : 'nothing');
  const load = loadavg()[0]!;
  const r = await steady<Awaited<ReturnType<typeof opening>>>(
    page,
    `import('/scripts/plant/openings.ts').then((m) => m.opening(${JSON.stringify(scene)}, ${fpsSize.join(', ')}, ${software}))`,
    5,
  );
  const at = r.first.map((c) => c.at);
  const clock = clockDuring(card, Math.min(...at) - 50, Math.max(...at));
  // Those judged are runs of three, but for a machine so slow that a frame alone says it fails.
  const high = r.first.filter((c) => c.level === 'high' && c.frames > 1).map((c) => c.ms / c.frames);
  console.log(
    `  ${scene}, opening ${n}: ${r.picked ?? 'no level'}; judged at high ${ms(high)}, the same measure again ${ms(r.again)}, ` +
      `one at a time ${ms(r.single)}, with the plant at work ${ms(r.live)}; ${r.pixels}, load ${load.toFixed(2)}, ${clockText(clock)}`,
  );
  return { scene, opening: n, load1: load, ...r, clock };
}

/** How each scene runs at the high level, and how many frames of the display get no new picture. */
async function measureRunning(page: Cdp, card: readonly ClockSample[], result: Record<string, unknown>, keep: () => void): Promise<void> {
  const running: Array<Record<string, unknown>> = [];
  result.running = running;
  const size = fpsSize.join(', ');
  for (const scene of scenes) {
    const r = await steady<Awaited<ReturnType<typeof frameRate>>>(
      page,
      `import('/scripts/plant/shots.ts').then((m) => m.frameRate(${JSON.stringify(scene)}, 'high', ${seconds}, ${size}))`,
      5,
    );
    const clock = clockDuring(card, r.from, r.to);
    running.push({ scene, ...r, clock });
    keep();
    const { displayMs, interval, lost, lostPercent, lostAt60Percent } = r.pace;
    console.log(
      `  ${scene} at high, on a display of ${(1000 / displayMs).toFixed(0)} Hz: a picture every ${interval.median.toFixed(1)} ms ` +
        `(${interval.slow.toFixed(1)}), ${lost} frames lost, ${lostPercent.toFixed(1)} % (${lostAt60Percent.toFixed(1)} % of 60 Hz); ` +
        `${clockText(clock)}, ${r.gpu}`,
    );
  }
}

/** Whether a frame costs more in a scene that just opened: sixty of them, the same again, and again after a rest. */
async function measureFresh(page: Cdp, card: readonly ClockSample[], result: Record<string, unknown>, keep: () => void): Promise<void> {
  const out: Array<Record<string, unknown>> = [];
  result.fresh = out;
  for (const scene of scenes) {
    const r = await steady<Awaited<ReturnType<typeof freshAndAgain>>>(
      page,
      `import('/scripts/plant/shots.ts').then((m) => m.freshAndAgain(${JSON.stringify(scene)}, ${fpsSize.join(', ')}))`,
      20,
    );
    console.log(`  ${scene}, one frame at a time with no frame limit`);
    for (const [name, { ms, from, to }] of Object.entries(r)) {
      const clock = clockDuring(card, from, to);
      out.push({ scene, name, ms, from, to, clock });
      console.log(`    ${name.padEnd(8)} ${ms.median.toFixed(1)} (${ms.slow.toFixed(1)}); ${clockText(clock)}`);
    }
    keep();
  }
}

async function measureRates(page: Cdp, card: readonly ClockSample[]): Promise<void> {
  const rows: Array<Record<string, unknown>> = [];
  const automatic: Array<Record<string, unknown>> = [];
  const parts = await measureParts(page, card);
  for (const scene of scenes) {
    const picked = await task<Awaited<ReturnType<typeof automaticLevel>>>(
      page,
      `import('/scripts/plant/shots.ts').then((m) => m.automaticLevel(${JSON.stringify(scene)}, ${fpsSize.join(', ')}))`,
      3,
    );
    automatic.push({ scene, ...picked });
    const costs = Object.entries(picked.costMs).map(([level, ms]) => `${level} ${ms.toFixed(1)} ms`);
    const why = picked.picked === picked.level ? '' : ` without measuring, as on every software renderer; the measure says ${picked.level}`;
    console.log(`  ${scene}: Automatic picks ${picked.picked}${why} (a judged frame at the slowest 5 %: ${costs.join(', ')})`);
  }
  for (const scene of process.argv.includes('--no-rates') ? [] : scenes)
    for (const quality of LEVELS) {
      const load = loadavg()[0]!;
      // A page task polled here: a run is longer than one protocol command may take.
      await page.evaluate(
        `(() => { window.__fps = undefined; import('/scripts/plant/shots.ts').then((m) => m.frameRate(${JSON.stringify(scene)}, ` +
          `${JSON.stringify(quality)}, ${seconds}, ${fpsSize.join(', ')})).then((ok) => { window.__fps = { ok }; }, (e) => { ` +
          `window.__fps = { err: String((e && e.stack) || e) }; }); return true; })()`,
      );
      let result: { ok?: Awaited<ReturnType<typeof frameRate>>; err?: string } | undefined;
      for (const deadline = Date.now() + (seconds + 120) * 1000; !result && Date.now() < deadline; await Bun.sleep(500))
        result = (await page.evaluate('window.__fps')) as typeof result;
      if (!result?.ok) {
        const progress = await page.evaluate(`({ frames: window.__fpsFrames, visibility: document.visibilityState })`);
        throw new Error(`${scene} ${quality}: ${result?.err ?? `the run did not finish (${JSON.stringify(progress)})`}`);
      }
      const r = result.ok;
      const window = (await page.evaluate('({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio })')) as Record<string, number>;
      const clock = clockDuring(card, r.from, r.to);
      const row = {
        scene,
        quality,
        ...r,
        clock,
        window,
        cap: uncapped ? 'off' : 'display',
        load1: Number(load.toFixed(2)),
        underLoad: load > 4,
      };
      rows.push(row);
      console.log(
        `  ${scene} ${quality}: ${r.mean.toFixed(1)} fps mean, ${r.p5.toFixed(1)} fps at the slowest 5 %, ${r.frames} frames, ` +
          `load ${load.toFixed(2)}${load > 4 ? ' (measured under load)' : ''}, ${clockText(clock)}, ${r.gpu}`,
      );
    }
  const file = join(out, 'frame-rates.json');
  writeFileSync(file, JSON.stringify({ seconds, size: fpsSize.join('x'), parts, automatic, rows }, null, 2));
  console.log(`  ${file}`);
}

/** Runs a long page task polled from here: a check is longer than one protocol command may take. */
async function task<T>(page: Cdp, expression: string, minutes = 60): Promise<T> {
  await page.evaluate(
    `(() => { window.__task = undefined; Promise.resolve().then(() => ${expression}).then((ok) => { window.__task = { ok }; }, (e) => ` +
      `{ window.__task = { err: String((e && e.stack) || e) }; }); return true; })()`,
  );
  for (const deadline = Date.now() + minutes * 60_000; Date.now() < deadline; await Bun.sleep(500)) {
    const r = (await page.evaluate('window.__task')) as { ok?: T; err?: string } | undefined;
    if (r?.err) throw new Error(r.err);
    if (r && 'ok' in r) return r.ok as T;
  }
  throw new Error(`The page task did not finish in ${minutes} minutes.`);
}
/** A task that is started again, on a page loaded again, when the network of the host took its modules (launch.ts). */
const steady = <T>(page: Cdp, expression: string, minutes: number): Promise<T> => {
  const reload = async () => {
    await drawn(page, true);
    await Bun.sleep(1500);
  };
  return runSteady(page, reload, () => task<T>(page, expression, minutes), repeat);
};
const e1 = (expression: string) => `import('/scripts/plant/e1Checks.ts').then((m) => ${expression})`;

async function checkStates(page: Cdp): Promise<void> {
  const kinds = flag('kinds')?.split(',');
  const result = await task<{ records: StateRecord[]; missing: string[] }>(page, e1(`m.stateRecords(${JSON.stringify(kinds)})`));
  writeFileSync(
    join(out, 'states.json'),
    JSON.stringify({ ...result, records: result.records.map((r) => ({ ...r, crops: undefined })) }, null, 2),
  );
  const problems = stateProblems(result);
  for (const mode of MODES) {
    const cells = result.records
      .filter((r) => r.mode === mode && r.crops)
      .flatMap((r) => {
        const tag = `${r.key}${r.reducedMotion ? ' (reduced motion)' : ''}: ${(r.fraction * 100).toFixed(1)} %`;
        return [
          { png: r.crops![0], label: `${tag} · ${r.a}` },
          { png: r.crops![1], label: `${r.b}` },
        ];
      });
    const sheet = await call(
      page,
      `m.sheet(${JSON.stringify(`VIS-016 state pairs (${mode}, medium, 1280x720 at a shipped scene; magenta: the part's box)`)}, ` +
        `${JSON.stringify(cells)}, 6, { w: 300, h: 225 })`,
    );
    console.log(`  sheet ${save(`states-${mode}.png`, sheet as string)}`);
  }
  for (const r of result.records)
    console.log(
      `  ${r.key.padEnd(24)} ${r.mode.padEnd(13)}${r.reducedMotion ? ' reduced motion' : ''} ${r.a} / ${r.b} at ${r.scene}: ` +
        `${(r.fraction * 100).toFixed(2)} % of ${r.rect ? `${r.rect.w}x${r.rect.h}` : 'no box'}` +
        `${r.motion === undefined ? '' : `, moves ${(r.motion * 100).toFixed(2)} % in 250 ms more`}`,
    );
  if (result.missing.length) console.log(`  in no shipped scene: ${result.missing.join(', ')}`);
  console.log(`  ${problems.length} problems (records: ${join(out, 'states.json')})`);
  assert(problems.length === 0, problems.join('\n'));
}

async function checkColours(page: Cdp): Promise<void> {
  const files = ['lessons', 'plant-scenes'].flatMap((dir) =>
    [...new Glob('**/*.{json,md}').scanSync(join(packageRoot, dir))].map((f) => join(packageRoot, dir, f)),
  );
  const words = colourWords(files.map((f) => readFileSync(f, 'utf8')));
  console.log(`  ${files.length} lesson and scene files name these item colours: ${words.join(', ')}`);
  const records: ColourRecord[] = [];
  const frames = [
    ...(['light', 'dark'] as const).flatMap((m) => (['low', 'medium'] as const).map((q) => [m, q] as const)),
    ['high-contrast', 'medium'] as const,
  ];
  for (const [mode, quality] of frames) {
    const r = await task<{ records: ColourRecord[]; frames: Array<{ scene: string; png: string }> }>(
      page,
      e1(`m.colourRecords(${JSON.stringify(mode)}, ${JSON.stringify(quality)})`),
    );
    records.push(...r.records);
    for (const f of r.frames) console.log(`  ${save(`colours-${f.scene}-${mode}-${quality}.png`, f.png)}`);
  }
  writeFileSync(join(out, 'colours.json'), JSON.stringify({ words, records }, null, 2));
  const hex = (c: readonly number[] | null) => (c ? `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}` : 'none');
  for (const r of records)
    console.log(
      `  ${r.mode}/${r.quality} ${r.scene} ${r.item} ${r.named ?? 'uncoloured'}: ${hex(r.rgb)} hue ${r.hsl?.h.toFixed(0)} ` +
        `S ${r.hsl?.s.toFixed(2)} L ${r.hsl?.l.toFixed(2)}, white ${(r.white * 100).toFixed(1)} %` +
        `${r.ground ? `, conveyor ${r.ground.part} ${hex(r.ground.rgb)}` : ''}`,
    );
  const problems = colourProblems(words, records);
  console.log(`  ${problems.length} problems (records: ${join(out, 'colours.json')})`);
  assert(problems.length === 0, problems.join('\n'));
}

const check = flag('check');
if (uxv) {
  assertSafeOut(out);
  await withWindow(false, async (page) => {
    const shoot = async (spec: object) => (await call(page, `m.shot(${JSON.stringify({ ...spec, bare: true })})`)) as Drawn;
    const only = onlyShots(flag('sizes') ? sizes : undefined, flag('states')?.split(','));
    const { captures, failed } = await runUxvSet(
      flag('scenes') ? scenes : SCENE_INDEX.map((scene) => scene.id),
      out,
      shoot,
      console.log,
      only,
    );
    console.log(`uxv 3D: ${captures.length} frames, ${failed.length} not drawn; ${out}`);
    assert(failed.length === 0, failed.map((entry) => `${entry.surface}: ${entry.reason}`).join('\n'));
  });
} else if (check) {
  mkdirSync(out, { recursive: true });
  assert(check === 'states' || check === 'colours', `--check states or --check colours, not ${check}`);
  await withWindow(false, check === 'states' ? checkStates : checkColours);
} else if (fps || openings) {
  const free = await fetch(`http://${HOST}:3000/`).then(
    () => false,
    () => true,
  );
  assert(free || software, 'Port 3000 is in use: the development window of the application needs it.');
  mkdirSync(out, { recursive: true });
  const watched = (body: (page: Cdp, card: readonly ClockSample[]) => Promise<void>, noLimit = uncapped, settle = true) =>
    withWindow(!software, (page) => withCardWatched((card) => body(page, card)), noLimit, settle);
  if (openings) {
    const opened: Array<Awaited<ReturnType<typeof measureOpening>>> = [];
    const result: Record<string, unknown> = { size: fpsSize.join('x'), seconds, opened };
    const file = join(out, 'openings.json');
    const keep = () => writeFileSync(file, JSON.stringify({ ...result, repeated }, null, 1));
    // Written after every opening and every scene: a run that stops keeps what it measured.
    try {
      await watched(async () => undefined, false); // the development server finds its modules here, and not under a measure
      console.log('  ms per frame: the median, and in brackets the slowest 5 %, which is what is judged against 12');
      for (const scene of scenes) {
        for (let n = 1; n <= openings; n++) {
          await watched(async (page, card) => void opened.push(await measureOpening(page, card, scene, n)), false, false);
          keep();
        }
        const high = opened.filter((one) => one.scene === scene && one.picked === 'high').length;
        console.log(`  ${scene}: high ${high} times of ${openings}`);
      }
      await watched((page, card) => measureRunning(page, card, result, keep), false);
      await watched((page, card) => measureFresh(page, card, result, keep), true);
    } finally {
      keep();
      console.log(`  ${repeated} loads or measures started again because the network of this machine changed`);
      console.log(`  ${file}`);
    }
  } else await watched(measureRates);
} else {
  mkdirSync(out, { recursive: true });
  if (catalogueMode) await withWindow(false, catalogue);
  else if (flag('concepts')) await withWindow(false, (page) => conceptSheet(page, resolve(flag('concepts')!)));
  else await withWindow(false, captures);
}
