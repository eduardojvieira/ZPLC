/**
 * Page side of scripts/plant/capture.ts: draws one scene in one state, display mode, quality level and size and returns the frame as
 * a PNG data URL, composes labelled contact sheets, and measures the frame rate of a scene left running. See stage.ts for the method.
 */
import { Color } from 'three';
import type { CameraPreset, PlantSceneFile } from '../../src/plant/contracts';
import type { DisplayMode } from '../../src/plant/view/displayModes';
import { chooseInitialQuality, measureQuality, type QualityLevel } from '../../src/plant/view/quality';
import { paceOf, PHASES, sampleCost, slowest5, median, type Cost, type Pace, type Spread } from './frameCost';
import { singles } from './singles';
import { draw, frames, openStage, partRect, pngOf, type Rect, type Stage } from './stage';

export interface ShotSpec {
  /** A shipped scene by id, or a scene file of the capture's own (a fixture such as sensorKinds.scene.json). */
  scene: string | PlantSceneFile;
  quality: QualityLevel;
  mode: DisplayMode;
  width: number;
  height: number;
  reducedMotion?: boolean;
  /** A state the scene is put in before the frame is taken (see STATES); 'rest' leaves it as it loads. */
  state: string;
  /** A part view whose projected box is returned with the frame, for a close-up on a contact sheet. */
  focus?: string;
  /** A camera of the capture's own, added as a preset of the scene in the page (the file does not change); default the fitted view. */
  camera?: Omit<CameraPreset, 'name'>;
  /** Also returns the frame without the hall and the floor, on one plain colour that no part has: what the scene itself covers. */
  bare?: boolean;
}

const pulse = async (stage: Stage, signal: string) => {
  stage.core.apply({ [signal]: true });
  await stage.run(50, 5);
  stage.core.apply({ [signal]: false });
};
/** Every boolean command of the scene whose name ends with `.run`: its belts. */
const beltsOf = (stage: Stage) => stage.core.signals.filter((s) => s.direction === 'command' && /\.run$/.test(s.name)).map((s) => s.name);
const runBelts = (stage: Stage, on: boolean) => stage.core.apply(Object.fromEntries(beltsOf(stage).map((n) => [n, on])));
const emitters = (stage: Stage) => stage.core.signals.filter((s) => s.direction === 'command' && /\.emit$/.test(s.name)).map((s) => s.name);

/**
 * The states a capture can ask for. Those of belt-to-sensor follow the lesson: a box is emitted onto the belt, the belt carries it
 * into the diffuse sensor's beam. Generic states work on any scene: its belts run, its emitters emit once.
 */
export const STATES: Readonly<Record<string, (stage: Stage) => Promise<void>>> = {
  rest: async () => undefined,
  /** Belts running with an item on the way: the look of a scene at work. */
  working: async (s) => {
    for (const e of emitters(s)) await pulse(s, e);
    runBelts(s, true);
    await s.run(1200, 20);
  },
  /**
   * Every axis and rod of the scene away from rest, at positions that only the scene decides: each analogue setpoint at its own
   * mid-stroke value, each boolean command on (a pusher out, a fork raised) except the `Right` ones and the emitters. For the pictures
   * that show the geometry of a piece whose size follows an axis is the same before and after a change of how it is kept.
   */
  axes: async (s) => {
    const commands = s.core.signals.filter((c) => c.direction === 'command');
    const value = (c: { name: string; type: string }, i: number) => (c.type === 'BOOL' ? !/Right$|\.emit$/.test(c.name) : 0.45 + 0.07 * i);
    s.core.apply(Object.fromEntries(commands.map((c, i) => [c.name, value(c, i)])));
    await s.run(1500, 20);
  },
  /** The belt has run and stopped, its box still on the way (pair with `running`, same instant). */
  stopped: async (s) => {
    await STATES.working!(s);
    runBelts(s, false);
    await s.run(10, 5);
  },
  running: async (s) => STATES.working!(s),
  /** belt-to-sensor: the box short of the beam, belt stopped. */
  clear: async (s) => {
    await pulse(s, 'Emitter1.emit');
    runBelts(s, true);
    await s.run(1600, 20);
    runBelts(s, false);
    await s.run(400, 20);
  },
  /** belt-to-sensor: the box in the beam, belt stopped. */
  detecting: async (s) => {
    await pulse(s, 'Emitter1.emit');
    runBelts(s, true);
    for (let t = 0; t < 8000 && s.core.sense()['EyeFar.detect'] !== true; t += 20) await s.run(20, 20);
    await s.run(150, 5);
    runBelts(s, false);
    await s.run(400, 20);
  },
  released: async () => undefined,
  /** SR-03, colour-separation: the infeed runs until a red and a blue workpiece are both on the line, whatever its seed draws. */
  'red-and-blue': async (s) => {
    const both = () => ['red', 'blue'].every((colour) => s.core.snapshot().items.some((item) => item.colour === colour));
    s.core.apply({ 'Infeed.run': true });
    for (let t = 0; t < 28_000 && !both(); t += 1000) await s.run(1000, 20);
    if (!both()) throw new Error('no red and blue item on the line after 28 s');
    await s.run(2000, 20); // the last one moves clear of the emitter
    s.core.apply({ 'Infeed.run': false });
  },
  /** XR-21: one lamp of every stack light lit, the others off (lamp-red, lamp-amber, lamp-green). */
  ...Object.fromEntries(
    (['red', 'amber', 'green'] as const).map((colour) => [
      `lamp-${colour}`,
      async (s: Stage) => {
        s.core.apply(Object.fromEntries(s.core.signals.filter((c) => c.name.endsWith(`.${colour}`)).map((c) => [c.name, true])));
        await s.run(50, 5);
      },
    ]),
  ),
  pressed: async (s) => {
    s.core.operate('StartButton.pressed', true);
    await s.run(10, 5);
  },
};

/** The stage as it stands, drawn without what surrounds the scene (surroundings.ts names its materials) and without the floor. */
async function withoutHall(stage: Stage): Promise<ImageData> {
  const world = stage.spy.world!;
  world.traverse((o) => {
    const { material } = o as { material?: { name?: string } };
    if (['hall', 'line', 'contact', 'floor'].includes(material?.name ?? '')) o.visible = false;
  });
  // The hall sets the haze of each frame while it is drawn, and looks at its own group, not at each side.
  world.fog = null;
  for (const o of world.children) if (o.type === 'Group' && o.children.every((c) => !c.visible)) o.visible = false;
  world.background = new Color(0xff00ff);
  return draw(stage);
}

/** Draws one frame and returns it as a PNG data URL with the size it was drawn at, and the box of the focused part. */
export async function shot(spec: ShotSpec): Promise<{ png: string; bare?: string; width: number; height: number; rect?: Rect }> {
  const stage = await openStage(spec.scene, spec);
  try {
    const state = STATES[spec.state];
    if (!state) throw new Error(`unknown state ${spec.state}`);
    await state(stage);
    if (spec.camera) {
      stage.scene.cameras.push({ name: 'capture', ...spec.camera });
      stage.renderer.setCameraAnimation?.(false); // jump to it; the state has already moved the bands
      stage.renderer.setCameraPreset('capture');
      stage.renderer.setCameraAnimation?.(!spec.reducedMotion); // without motion the belts carry their still marks
    }
    const image = await draw(stage);
    const rect = spec.focus ? partRect(stage, spec.focus) : null;
    const png = pngOf(image);
    const bare = spec.bare ? { bare: pngOf(await withoutHall(stage)) } : {};
    return { png, ...bare, width: image.width, height: image.height, ...(rect ? { rect } : {}) };
  } finally {
    stage.dispose();
  }
}

export interface SheetCell {
  png: string;
  label: string;
  /** Only this part of the frame, enlarged (a close-up of one part). */
  crop?: Rect;
}

/** A contact sheet: each frame scaled into a cell of a grid, with its label above it, on a dark ground. */
export async function sheet(title: string, cells: SheetCell[], columns: number, cell: { w: number; h: number }): Promise<string> {
  const pad = 12;
  const head = 22;
  const rows = Math.ceil(cells.length / columns);
  const canvas = document.createElement('canvas');
  canvas.width = columns * (cell.w + pad) + pad;
  canvas.height = 40 + rows * (cell.h + head + pad) + pad;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#1e1e1e';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = '#ffffff';
  g.font = 'bold 18px sans-serif';
  g.fillText(title, pad, 28);
  g.font = 'bold 13px sans-serif';
  for (const [i, c] of cells.entries()) {
    const x = pad + (i % columns) * (cell.w + pad);
    const y = 40 + Math.floor(i / columns) * (cell.h + head + pad);
    g.fillStyle = '#ffffff';
    g.fillText(c.label, x, y + 15);
    const image = new Image();
    image.src = c.png;
    await image.decode();
    const src = c.crop ?? { x: 0, y: 0, w: image.width, h: image.height };
    const scale = Math.min(cell.w / src.w, cell.h / src.h);
    const [w, h] = [src.w * scale, src.h * scale];
    g.drawImage(image, src.x, src.y, src.w, src.h, x + (cell.w - w) / 2, y + head + (cell.h - h) / 2, w, h);
  }
  return canvas.toDataURL('image/png');
}

/**
 * What Automatic quality (PL-01) picks for a scene on this machine, and what a frame cost at each level it tried, in ms at the slowest
 * 5 % of the frames the product's own measure judged, on a canvas laid out like the one of `frameRate`. A software renderer is not
 * measured by the application, which draws low on it: `picked` says so, and `level` is only what the measure would have said.
 */
export async function automaticLevel(
  scene: string,
  width: number,
  height: number,
): Promise<{ picked: QualityLevel | undefined; level: QualityLevel | undefined; costMs: Partial<Record<QualityLevel, number>> }> {
  const stage = await openStage(scene, { quality: 'high', mode: 'light', width, height, fullWindow: true });
  try {
    await stage.renderer.ready?.();
    const snapshot = stage.core.snapshot();
    const judged: Partial<Record<QualityLevel, number[]>> = {};
    let current: QualityLevel = 'high';
    const level = await measureQuality(
      {
        setLevel: (next) => stage.renderer.setQuality((current = next)),
        draw: (frames) => stage.renderer.measureFrame!(snapshot, frames),
        nextFrame: () => frames(1).then(() => true),
        judged: (ms) => (judged[current] ??= []).push(ms),
      },
      'high',
    );
    const software = chooseInitialQuality(stage.renderer.gpu!()) === 'low';
    return {
      picked: software ? 'low' : level,
      level,
      costMs: Object.fromEntries(Object.entries(judged).map(([name, all]) => [name, slowest5(all)])),
    };
  } finally {
    stage.dispose();
  }
}

/**
 * Sixty frames drawn one at a time in a scene that just opened, the same again at once, and again after the card had nothing to do for
 * two seconds: whether a frame of the first measure costs more because the scene is new, or because the card is asleep.
 */
export async function freshAndAgain(
  scene: string,
  width: number,
  height: number,
): Promise<Record<'opened' | 'again' | 'rested', { ms: Spread; from: number; to: number }>> {
  const stage = await openStage(scene, { quality: 'high', mode: 'light', width, height, fullWindow: true });
  try {
    await stage.renderer.ready?.();
    const snapshot = stage.core.snapshot();
    const now = () => performance.timeOrigin + performance.now();
    const take = async () => {
      const from = now();
      const ms = await singles(() => stage.renderer.measureFrame!(snapshot));
      return { ms: { median: median(ms), slow: slowest5(ms) }, from, to: now() };
    };
    const opened = await take();
    const again = await take();
    await new Promise((resolve) => setTimeout(resolve, 2000));
    return { opened, again, rested: await take() };
  } finally {
    stage.dispose();
  }
}

export interface RunningCost {
  calls: Spread;
  /** The card's own time for a frame (a timer query), or null where the browser does not give it. */
  card: Spread | null;
  interval: Spread;
  from: number;
  to: number;
}
export interface FrameCosts {
  /** The frames of the first measure and its variants (frameCost.ts), by phase. */
  phases: Record<string, Cost>;
  /** Frames drawn one per animation frame and never waited for, as a view that runs does, at the pace of the window. */
  running: RunningCost;
}

/** What a frame of a scene costs at the high level on this machine, taken apart. Times of phases are milliseconds since the epoch. */
export async function frameCosts(scene: string, width: number, height: number): Promise<FrameCosts> {
  const stage = await openStage(scene, { quality: 'high', mode: 'light', width, height, fullWindow: true });
  try {
    await stage.renderer.ready?.();
    const snapshot = stage.core.snapshot();
    const gl = stage.spy.gl.getContext() as WebGL2RenderingContext;
    // The renderer waits for the card by reading a pixel, before and after a frame: here its own read does nothing and this one waits.
    const read = gl.readPixels.bind(gl) as (...of: unknown[]) => void;
    gl.readPixels = () => undefined;
    const pixel = new Uint8Array(4);
    const now = () => performance.timeOrigin + performance.now();
    const until = async (ms: number) => {
      while (now() < ms) await new Promise((resolve) => setTimeout(resolve, Math.max(0, ms - now() - 1)));
    };
    const submit = () => void stage.renderer.measureFrame!(snapshot);
    const wait = () => read(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    const port = { now, until, submit, wait, nextFrame: () => frames(1) };
    const phases: Record<string, Cost> = {};
    for (const phase of PHASES) phases[phase.name] = await sampleCost(port, phase);

    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
    const spread = (all: number[]): Spread => ({ median: median(all), slow: slowest5(all) });
    const run = async (): Promise<RunningCost> => {
      await until(now() + 500);
      const [calls, interval, queries]: [number[], number[], WebGLQuery[]] = [[], [], []];
      let from = now();
      let last: number | undefined;
      const start = now();
      for (let warm = true; calls.length < 120;) {
        await frames(1);
        const at = now();
        if (warm && at - start > 500) [warm, last, from] = [false, undefined, at];
        const query = !warm && timer ? gl.createQuery() : null;
        if (query) gl.beginQuery(timer!.TIME_ELAPSED_EXT, query);
        submit();
        if (query) gl.endQuery(timer!.TIME_ELAPSED_EXT);
        if (!warm) {
          calls.push(now() - at);
          if (last !== undefined) interval.push(at - last);
          if (query) queries.push(query);
        }
        last = at;
      }
      const to = now();
      const card: number[] = [];
      for (const deadline = now() + 3000; queries.length > 0 && now() < deadline; await frames(1))
        while (queries.length > 0 && gl.getQueryParameter(queries[0]!, gl.QUERY_RESULT_AVAILABLE)) {
          card.push(Number(gl.getQueryParameter(queries[0]!, gl.QUERY_RESULT)) / 1e6);
          gl.deleteQuery(queries.shift()!);
        }
      const whole = card.length === calls.length && !gl.getParameter(timer!.GPU_DISJOINT_EXT);
      return { calls: spread(calls), card: whole ? spread(card) : null, interval: spread(interval), from, to };
    };
    return { phases, running: await run() };
  } finally {
    stage.dispose();
  }
}

/**
 * The frame rate of a scene left working for `seconds`, drawn on a canvas laid out at its full size: every animation frame the plant
 * advances by the time that passed (in steps of 5 ms) and hands its snapshot to the renderer, so every frame is drawn. The belts run
 * and the emitters emit once a second. Returns the frame times the renderer itself measured and the GPU it ran on.
 */
export async function frameRate(
  scene: string,
  quality: QualityLevel,
  seconds: number,
  width: number,
  height: number,
): Promise<{ gpu: string; frames: number; mean: number; p5: number; current: number; from: number; to: number; pace: Pace }> {
  const stage = await openStage(scene, { quality, mode: 'light', width, height, fullWindow: true });
  try {
    await stage.renderer.ready?.();
    runBelts(stage, true);
    const gl = stage.spy.gl.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    const idle: number[] = [];
    while (idle.length < 60) idle.push(await new Promise<number>((resolve) => requestAnimationFrame(resolve)));
    let last = performance.now();
    let sinceEmit = 0;
    const times: number[] = [];
    const end = last + seconds * 1000 + 3000;
    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        const step = Math.max(5, Math.min(50, Math.round((now - last) / 5) * 5));
        last = now;
        sinceEmit += step;
        if (sinceEmit >= 1000) {
          sinceEmit = 0;
          stage.core.apply(Object.fromEntries(emitters(stage).map((n) => [n, true])));
        } else if (sinceEmit >= 50) stage.core.apply(Object.fromEntries(emitters(stage).map((n) => [n, false])));
        stage.core.advance(step);
        stage.publish();
        if (now > end - seconds * 1000) times.push(now); // the first 3 s warm up: shaders compile, textures upload
        (window as unknown as { __fpsFrames: number }).__fpsFrames = times.length;
        if (now < end) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    await frames(2);
    const deltas = times.slice(1).map((t, i) => t - times[i]!);
    const sorted = [...deltas].sort((a, b) => a - b);
    const mean = deltas.reduce((a, b) => a + b, 0) / Math.max(1, deltas.length);
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
    const to = performance.timeOrigin + performance.now();
    return {
      gpu,
      frames: times.length,
      mean: 1000 / mean,
      p5: p95 > 0 ? 1000 / p95 : 0,
      current: stage.renderer.fps().current,
      from: to - seconds * 1000,
      to,
      pace: paceOf(times, idle),
    };
  } finally {
    stage.dispose();
  }
}
