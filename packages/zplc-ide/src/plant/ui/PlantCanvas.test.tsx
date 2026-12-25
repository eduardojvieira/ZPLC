import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { StrictMode } = await import('react');
const { PlantCanvas } = await import('./PlantCanvas');
const { createSceneEditor } = await import('../editor/model');
const { catalogue: shippedCatalogue, createCatalogue } = await import('../core/catalogue');
const { MEMORY_MAP } = await import('../../runtime/debugAdapter');
const { announcementsSnapshot } = await import('../../utils/announce');
const { PART_TEXT } = await import('../text/machineText');
const { FRAME_BUDGET_MS, PLANT_QUALITY_STORAGE_KEY } = await import('../view/quality');
const { UI_TICK_MS } = await import('./usePlantSession');
import type { PartDefinition, PlantSceneFile, PlantSnapshot, ScenePart } from '../contracts';
import type { PlantEngine } from './loadPlantEngine';
import type { PlantRenderer, RendererOptions } from '../view/renderer';
import type { QualityLevel } from '../view/quality';
import type { SignalSource } from './deviceCard';
import type { SnapshotFeed } from './usePlantSession';

const conveyor: PartDefinition = {
  id: 'conveyor',
  family: 'conveyors',
  names: { en: 'Conveyor', es: 'Cinta' },
  config: {},
  signals: (p: ScenePart) => [{ name: `${p.name}.run`, direction: 'command', type: 'BOOL' }],
  actions: [],
  snapPoints: () => [],
  doc: { en: '', es: '' },
};
const cat = createCatalogue([conveyor]);
const scene: PlantSceneFile = { schemaVersion: 1, name: 'Edit', parts: [], cameras: [] };
// Looking straight down at the origin: a pointer at the centre of a 100 x 100 canvas is the ground point (0, 0, 0).
const CAMERA = { target: [0, 0, 0] as [number, number, number], azimuthDeg: 0, polarDeg: 1, distance: 10 };

function rig() {
  const log: string[] = [];
  const ghosts: unknown[] = [];
  const fake: PlantRenderer = {
    webgl2: true,
    setSnapshot: () => undefined,
    setQuality: () => undefined,
    setCameraPreset: () => undefined,
    cameraState: () => CAMERA,
    setGhost: (position) => void ghosts.push(position),
    orbit: () => void log.push('orbit'),
    pan: () => undefined,
    zoom: () => undefined,
    onContext: () => () => undefined,
    fps: () => ({ current: 60, p5: 60 }),
    resize: () => undefined,
    dispose: () => undefined,
  };
  const engine = { loadRenderer: async () => fake } as unknown as PlantEngine;
  const feed: SnapshotFeed = { latest: () => undefined, subscribe: () => () => undefined, count: () => 0 };
  const editor = createSceneEditor(cat, scene);
  editor.place('c1', 'conveyor', [0, 0, 0]);
  const edited: number[] = [];
  const mount = async () => {
    dom.render(
      <PlantCanvas
        engine={engine}
        scene={scene}
        feed={feed}
        visible
        quality={undefined}
        display={{ mode: 'light', reducedMotion: false }}
        label="canvas"
        edit={{ editor, catalogue: cat, onEdited: () => void edited.push(editor.state().past) }}
        onRenderer={() => undefined}
        onFailure={() => undefined}
      />,
    );
    await dom.settle();
    const canvas = document.querySelector<HTMLCanvasElement>('[data-plant-canvas]')!;
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    return canvas;
  };
  return { log, ghosts, editor, edited, mount };
}
// Pointer position as a canvas pixel; (50, 50) is the centre.
const at = (x: number, y: number) => ({ clientX: x, clientY: y, pointerId: 1 });

describe('PL-01 the automatic quality of the 3D canvas', () => {
  const GPU = { webgl2: true, rendererString: 'AMD Radeon Graphics', maxTextureSize: 16384 };
  /** A canvas of 800 by 450 on a machine that draws a frame of each level in `cost` ms. */
  const open = async (name: string, cost: Record<QualityLevel, number>, quality?: QualityLevel, reducedMotion = false) => {
    const seen = {
      options: [] as RendererOptions[],
      canvases: [] as unknown[],
      levels: [] as QualityLevel[],
      sizes: [] as number[][],
      failures: [] as unknown[],
    };
    const state = { level: 'low' as QualityLevel, measured: 0, p5: 60, scans: 0 };
    const snapshot = { timeMs: 0, scans: 0, parts: [], items: [], facts: {} } as PlantSnapshot;
    const fake = {
      webgl2: true,
      gpu: () => GPU,
      viewpoint: () => ({ camera: CAMERA, fitted: false }),
      setSnapshot: () => undefined,
      setQuality: (level: QualityLevel) => {
        state.level = level;
        seen.levels.push(level);
      },
      measureFrame: (_: unknown, frames = 1) => ((state.measured += frames), cost[state.level] * frames),
      onContext: () => () => undefined,
      fps: () => ({ current: state.p5, p5: state.p5 }),
      resize: (width: number, height: number) => void seen.sizes.push([width, height]),
      dispose: () => undefined,
    } as unknown as PlantRenderer;
    const engine = {
      loadRenderer: async (canvas: unknown, _scene: unknown, options: RendererOptions) => {
        seen.options.push(options);
        seen.canvases.push(canvas);
        state.level = options.quality ?? options.initialQuality!(GPU);
        return fake;
      },
    } as unknown as PlantEngine;
    const feed: SnapshotFeed = { latest: () => snapshot, subscribe: () => () => undefined, count: () => (state.scans += 60) };
    const named = { ...scene, name };
    const element = (chosen: QualityLevel | undefined) => (
      <PlantCanvas
        engine={engine}
        scene={named}
        feed={feed}
        visible
        quality={chosen}
        display={{ mode: 'light', reducedMotion }}
        label="canvas"
        timing={{ lostMs: 40, slowMs: 60, sampleMs: 20 }}
        onRenderer={() => undefined}
        onFailure={(failure) => void seen.failures.push(failure)}
      />
    );
    const view = dom.render(element(quality));
    await dom.settle();
    const choose = (next: QualityLevel | undefined) => view.rerender(element(next));
    return { ...seen, state, choose, close: () => view.unmount() };
  };
  const kept = () =>
    (JSON.parse(localStorage.getItem(PLANT_QUALITY_STORAGE_KEY) ?? '{"scenes":[]}') as { scenes: { scene: string; level: string }[] })
      .scenes;
  const FAST = { low: 2, medium: 4, high: 6 };
  const size = { width: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth'), height: null as unknown };
  beforeEach(() => {
    localStorage.removeItem(PLANT_QUALITY_STORAGE_KEY);
    size.height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 800 });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 450 });
  });
  afterEach(() => {
    for (const [name, was] of [
      ['clientWidth', size.width],
      ['clientHeight', size.height],
    ] as const)
      if (was) Object.defineProperty(HTMLElement.prototype, name, was as PropertyDescriptor);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
  });

  it('a renderer that arrives draws at the size the canvas has, is measured there, and the result is kept', async () => {
    const v = await open('Measured', { ...FAST, high: FRAME_BUDGET_MS * 2 });
    expect(v.options[0]).not.toHaveProperty('quality');
    expect(v.sizes).toEqual([[800, 450]]);
    const medium = { scene: expect.stringMatching(/^Measured#/), level: 'medium' };
    await dom.waitFor(() => expect(kept()).toMatchObject([medium]), { timeout: 5000 });
    expect(v.levels).toEqual(['medium']);
    expect(v.failures).toEqual([]);
  });

  it('a level chosen in Preferences is not measured; Automatic chosen while the view is open is, at once', async () => {
    const v = await open('Chosen', FAST, 'low');
    expect(v.options[0]).toMatchObject({ quality: 'low' });
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect([v.state.measured, v.levels, kept()]).toEqual([0, [], []]);
    // The canvas opened at low can never have antialiasing, so Automatic, which starts at high, takes a new one.
    const before = document.querySelector('canvas')!;
    before.focus();
    v.choose(undefined);
    await dom.waitFor(() => expect(kept()).toMatchObject([{ scene: expect.stringMatching(/^Chosen#/), level: 'high' }]), { timeout: 5000 });
    expect(v.options).toHaveLength(2);
    expect(v.options[0]).not.toHaveProperty('viewpoint');
    expect(document.querySelector('canvas')).not.toBe(before);
    expect(document.activeElement).toBe(document.querySelector('canvas')); // the keyboard stays on the view
    expect(v.options[1]).not.toHaveProperty('quality');
    expect(v.options[1]).toMatchObject({ viewpoint: { camera: CAMERA, fitted: false } });
    expect(v.canvases[1]).not.toBe(v.canvases[0]);
    expect(document.querySelectorAll('[data-plant-canvas]')).toHaveLength(1);
    expect(document.querySelector('[data-plant-canvas]')).toBe(v.canvases[1] as Element);
    expect(v.levels).toEqual([]);
  });

  it('VIS-009 a level that changes by itself fades in, and with reduced motion, of the view or of the system, it does not', async () => {
    const proto = HTMLCanvasElement.prototype as unknown as Record<string, unknown>;
    const was = { getContext: proto.getContext, animate: proto.animate, matchMedia: window.matchMedia };
    let fades = 0;
    proto.getContext = () => ({ drawImage: () => undefined });
    proto.animate = () => ((fades += 1), { finished: Promise.resolve() });
    const system = (reduce: boolean) =>
      (window.matchMedia = ((query: string) => ({ matches: reduce && query.includes('reduced-motion') })) as typeof window.matchMedia);
    try {
      const seen: number[] = [];
      for (const [name, reduced, asked] of [
        ['Fades', false, false],
        ['Still view', true, false],
        ['Still system', false, true],
      ] as const) {
        fades = 0;
        system(asked);
        const v = await open(name, { ...FAST, high: FRAME_BUDGET_MS * 2 }, undefined, reduced);
        await dom.waitFor(() => expect(v.levels).toEqual(['medium']), { timeout: 5000 });
        seen.push(fades);
        v.close();
      }
      expect(seen).toEqual([1, 0, 0]);
    } finally {
      Object.assign(proto, { getContext: was.getContext, animate: was.animate });
      window.matchMedia = was.matchMedia;
    }
  });

  it('VIS-006 too slow while running steps down a level at a time, and the schematic is offered only at low', async () => {
    const v = await open('Slow', FAST);
    await dom.waitFor(() => expect(kept()).toHaveLength(1), { timeout: 5000 });
    v.state.p5 = 12;
    await dom.waitFor(() => expect(v.levels).toEqual(['medium']));
    expect(v.failures).toEqual([]);
    await dom.waitFor(() => expect(v.failures).toContainEqual({ kind: 'slow' }));
    expect(v.levels).toEqual(['medium', 'low']);
  });

  it('VIS-006 a level chosen in Preferences is never stepped down: the schematic is offered', async () => {
    const v = await open('Chosen and slow', FAST, 'high');
    v.state.p5 = 12;
    await dom.waitFor(() => expect(v.failures).toContainEqual({ kind: 'slow' }));
    expect(v.levels).toEqual([]);
  });
});

describe('the renderer of the 3D canvas', () => {
  it('VIS-006 a renderer that arrives after the view was closed is disposed, and nobody is told of it', async () => {
    const told: unknown[] = [];
    let disposals = 0;
    const late = { dispose: () => void disposals++ } as unknown as PlantRenderer;
    let arrive: (renderer: PlantRenderer) => void = () => undefined;
    const engine = { loadRenderer: () => new Promise((resolve) => (arrive = resolve)) } as unknown as PlantEngine;
    const feed: SnapshotFeed = { latest: () => undefined, subscribe: () => () => undefined, count: () => 0 };
    const view = dom.render(
      <PlantCanvas
        engine={engine}
        scene={scene}
        feed={feed}
        visible
        quality={undefined}
        display={{ mode: 'light', reducedMotion: false }}
        label="canvas"
        onRenderer={(renderer) => void (renderer && told.push(renderer))}
        onFailure={() => undefined}
      />,
    );
    view.unmount();
    arrive(late);
    await dom.settle();
    expect({ disposals, told }).toEqual({ disposals: 1, told: [] });
  });

  it('VIS-006 in StrictMode the late first renderer is told to stop and is the only one disposed, whichever arrives first', async () => {
    for (const order of [
      [0, 1],
      [1, 0],
    ]) {
      const disposed: number[] = [];
      const told: unknown[] = [];
      const calls: Array<{ signal: AbortSignal | undefined; arrive(renderer: PlantRenderer): void }> = [];
      const made = [0, 1].map(
        (n) => ({ dispose: () => void disposed.push(n), setSnapshot() {}, onContext: () => () => undefined }) as unknown as PlantRenderer,
      );
      const engine = {
        loadRenderer: (_canvas: unknown, _scene: unknown, options: { signal?: AbortSignal }) =>
          new Promise((resolve) => calls.push({ signal: options.signal, arrive: resolve })),
      } as unknown as PlantEngine;
      const feed: SnapshotFeed = { latest: () => undefined, subscribe: () => () => undefined, count: () => 0 };
      const view = dom.render(
        <StrictMode>
          <PlantCanvas
            engine={engine}
            scene={scene}
            feed={feed}
            visible
            quality={undefined}
            display={{ mode: 'light', reducedMotion: false }}
            label="canvas"
            onRenderer={(renderer) => void (renderer && told.push(renderer))}
            onFailure={() => undefined}
          />
        </StrictMode>,
      );
      expect(calls.map((call) => call.signal?.aborted)).toEqual([true, false]);
      for (const n of order) {
        calls[n]!.arrive(made[n]!);
        await dom.settle();
      }
      expect({ order, disposed, told: told.map((r) => made.indexOf(r as PlantRenderer)) }).toEqual({ order, disposed: [0], told: [1] });
      view.unmount();
    }
  });
});

describe('pointer placement on the 3D canvas (SCN-008, SCN-010, SCN-014)', () => {
  it('SCN-008 a drag that starts on a part moves it with one editor.move to the snapped position, and one undo step', async () => {
    const r = rig();
    const canvas = await r.mount();
    const past = r.editor.state().past;
    dom.fireEvent.pointerDown(canvas, at(50, 50));
    dom.fireEvent.pointerMove(canvas, at(60, 50));
    dom.fireEvent.pointerMove(canvas, at(70, 50));
    expect(r.ghosts.at(-1)).not.toBeNull();
    expect(r.editor.state().scene.parts[0]!.position).toEqual([0, 0, 0]); // nothing is committed while the pointer is down
    dom.fireEvent.pointerUp(canvas, at(70, 50));
    const moved = r.editor.state().scene.parts[0]!.position;
    expect(moved[0]).toBeGreaterThan(0);
    expect(moved[0] % 0.25).toBeCloseTo(0, 6); // on the grid
    expect(r.editor.state().past).toBe(past + 1);
    expect(r.ghosts.at(-1)).toBeNull();
    expect(r.edited).toEqual([past + 1]);
    r.editor.undo();
    expect(r.editor.state().scene.parts[0]!.position).toEqual([0, 0, 0]);
  });

  it('SCN-008 Escape cancels the drag and leaves the scene unchanged', async () => {
    const r = rig();
    const canvas = await r.mount();
    const past = r.editor.state().past;
    dom.fireEvent.pointerDown(canvas, at(50, 50));
    dom.fireEvent.pointerMove(canvas, at(70, 50));
    dom.fireEvent.keyDown(canvas, { key: 'Escape' });
    dom.fireEvent.pointerUp(canvas, at(70, 50));
    expect(r.editor.state().past).toBe(past);
    expect(r.editor.state().scene.parts[0]!.position).toEqual([0, 0, 0]);
    expect(r.ghosts.at(-1)).toBeNull();
  });

  it('SCN-008 pointercancel cancels the drag', async () => {
    const r = rig();
    const canvas = await r.mount();
    dom.fireEvent.pointerDown(canvas, at(50, 50));
    dom.fireEvent.pointerMove(canvas, at(70, 50));
    dom.fireEvent.pointerCancel(canvas, at(70, 50));
    expect(r.editor.state().past).toBe(1);
    expect(r.editor.state().scene.parts[0]!.position).toEqual([0, 0, 0]);
  });

  it('SCN-008 no part is dragged while the plant runs', async () => {
    const r = rig();
    const canvas = await r.mount();
    r.editor.setRunning(true);
    dom.fireEvent.pointerDown(canvas, at(50, 50));
    dom.fireEvent.pointerMove(canvas, at(70, 50));
    dom.fireEvent.pointerUp(canvas, at(70, 50));
    expect(r.editor.state().scene.parts[0]!.position).toEqual([0, 0, 0]);
    expect(r.ghosts.length).toBe(0);
  });

  it('SCN-008 the camera does not orbit during a part drag, and still orbits from empty floor', async () => {
    const r = rig();
    const canvas = await r.mount();
    dom.fireEvent.pointerDown(canvas, at(50, 50));
    dom.fireEvent.pointerMove(canvas, at(70, 50));
    dom.fireEvent.pointerUp(canvas, at(70, 50));
    expect(r.log).toEqual([]);
    dom.fireEvent.pointerDown(canvas, at(95, 95)); // far from every part
    dom.fireEvent.pointerMove(canvas, at(90, 95));
    dom.fireEvent.pointerUp(canvas, at(90, 95));
    expect(r.log).toEqual(['orbit']);
  });
});

await import('../core/plantCore'); // registers the shipped parts, whose signals the hover label names

describe('the part under the pointer and the focused part (VIS-003)', () => {
  const belt: ScenePart = { id: 'b1', part: 'belt', name: 'Belt1', position: [0, 0.5, 0], rotationYDeg: 0, config: {} };
  const shipped: PlantSceneFile = { schemaVersion: 1, name: 'Hover', parts: [belt, { ...belt, id: 'b2', name: 'Belt2' }], cameras: [] };
  function hoverRig(of = shipped) {
    const highlights: Array<string | null> = [];
    const picks: Array<readonly [number, number]> = [];
    const orbits: Array<readonly [number, number]> = [];
    const drawn: PlantSnapshot[] = [];
    let send: (snapshot: PlantSnapshot) => void = () => undefined;
    const fake: PlantRenderer = {
      webgl2: true,
      setSnapshot: (snapshot) => void drawn.push(snapshot),
      setQuality: () => undefined,
      setCameraPreset: () => undefined,
      cameraState: () => CAMERA,
      orbit: (dx, dy) => void orbits.push([dx, dy]),
      pan: () => undefined,
      zoom: () => undefined,
      onContext: () => () => undefined,
      fps: () => ({ current: 60, p5: 60 }),
      resize: () => undefined,
      dispose: () => undefined,
      // The belt fills the left half of the canvas.
      pick: (ndc) => (picks.push(ndc), ndc[0] < 0 ? 'b1' : null),
      setHighlight: (id) => void highlights.push(id),
      boxOf: () => [0.1, 0.4, 0.4, 0.6],
    };
    const engine = { loadRenderer: async () => fake } as unknown as PlantEngine;
    let latest: PlantSnapshot | undefined;
    let show = async (): Promise<void> => undefined;
    const feed: SnapshotFeed = { latest: () => latest, subscribe: (listener) => ((send = listener), () => undefined), count: () => 0 };
    const written: Record<string, boolean> = {};
    const signals = {
      map: { signals: { 'Belt1.run': { direction: 'command', type: 'BOOL', point: 'Main.BeltRun' } } },
      ioMap: { inputs: [], outputs: [{ path: 'Main.BeltRun', type: 'BOOL', address: MEMORY_MAP.opi.baseAddress, size: 1, bitOffset: 3 }] },
      commands: () => written,
    } as unknown as SignalSource;
    const canvasOf = (focusedPart?: string, visible = true) => (
      <PlantCanvas
        engine={engine}
        scene={of}
        feed={feed}
        visible={visible}
        quality={undefined}
        display={{ mode: 'light', reducedMotion: false }}
        label="canvas"
        {...(focusedPart ? { focusedPart } : {})}
        signals={signals}
        onRenderer={() => undefined}
        onFailure={() => undefined}
      />
    );
    const mount = async (focusedPart?: string, visible = true) => {
      const { rerender } = dom.render(canvasOf(focusedPart, visible));
      show = async () => {
        rerender(canvasOf(focusedPart, true));
        await dom.settle();
      };
      await dom.settle();
      const canvas = document.querySelector<HTMLCanvasElement>('[data-plant-canvas]')!;
      canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
      return canvas;
    };
    const label = () => document.querySelector<HTMLElement>('[data-plant-part-label]');
    return {
      ...{ highlights, picks, orbits, drawn, mount, label, written },
      send: (snapshot: PlantSnapshot) => send(snapshot),
      /** What the plant had published before the view opened. */
      publish: (snapshot: PlantSnapshot) => void (latest = snapshot),
      /** Back on the screen. */
      show: () => show(),
    };
  }
  const beltPose = {
    id: 'b1',
    part: 'belt',
    kind: 'box' as const,
    size: [1, 0.1, 0.5] as const,
    p: [0, 0.5, 0] as const,
    q: [0, 0, 0, 1] as const,
  };
  const snapshot: PlantSnapshot = {
    ...{ timeMs: 0, scans: 0, items: [], facts: {} },
    parts: [{ id: 'b1', part: 'belt', name: 'Belt1', pose: beltPose, state: { speedMps: 0 }, signals: {} }],
  };

  it('PL-23 the first picture of a view that opens has what the program told each part before', async () => {
    const r = hoverRig();
    r.publish(snapshot);
    r.written['Belt1.run'] = true;
    await r.mount();
    expect(r.drawn.length).toBeGreaterThan(0);
    for (const { parts } of r.drawn) expect(parts[0]!.signals).toEqual({ 'Belt1.run': true });
  });

  it('PL-23 so has the picture of a view that comes back on the screen', async () => {
    const hidden = hoverRig();
    hidden.publish(snapshot);
    await hidden.mount(undefined, false);
    expect(hidden.drawn).toEqual([]);
    hidden.written['Belt1.run'] = true;
    await hidden.show();
    expect(hidden.drawn.length).toBeGreaterThan(0);
    for (const { parts } of hidden.drawn) expect(parts[0]!.signals).toEqual({ 'Belt1.run': true });
  });

  it('PL-23 the view is given what the program told each part last, which the plant itself does not publish', async () => {
    const r = hoverRig();
    await r.mount();
    r.send(snapshot);
    expect(r.drawn.at(-1)!.parts[0]!.signals).toEqual({ 'Belt1.run': false });
    r.written['Belt1.run'] = true;
    r.send(snapshot);
    expect(r.drawn.at(-1)!.parts[0]!.signals).toEqual({ 'Belt1.run': true });
    expect(snapshot.parts[0]!.signals).toEqual({}); // what the facts and the cues are read from
  });

  const tank: ScenePart = { ...belt, id: 't1', part: 'tank', name: 'Tank1', position: [0, 0, 0], config: { variant: 'digital' } };
  /** Half full with both valves shut, at `timeMs`: what the plant publishes does not say that they are. */
  const halfFull = (timeMs: number): PlantSnapshot => {
    const pose = { ...beltPose, id: 't1', part: 'tank', size: [0.4, 1, 0.25] as const };
    const state = { level: 0.5, heightM: 1, fraction: 0.5, spilling: false };
    return { ...snapshot, timeMs, parts: [{ id: 't1', part: 'tank', name: 'Tank1', pose, state, signals: {} }] };
  };

  it('PL-23 the view is told what the level of a tank says of its valves', async () => {
    const r = hoverRig({ ...shipped, parts: [tank] });
    await r.mount();
    r.send(halfFull(0));
    expect(r.drawn.at(-1)!.parts[0]!.state).toMatchObject({ level: 0.5, inletOpen: 0, outletOpen: 0 });
  });

  it('PL-23 a tank is followed also while the view is out of sight, so that it is known when it comes back', async () => {
    const r = hoverRig({ ...shipped, parts: [tank] });
    await r.mount(undefined, false);
    for (let ms = 0; ms <= 5000; ms += 100) {
      r.publish(halfFull(ms));
      r.send(halfFull(ms));
    }
    expect(r.drawn).toEqual([]);
    await r.show();
    expect(r.drawn.at(-1)!.parts[0]!.state).toMatchObject({ inletOpen: 0, outletOpen: 0 });
  });

  it('VIS-003 a pointer over a part marks it and shows its card, with its name and signals; leaving the part removes both', async () => {
    const r = hoverRig();
    const canvas = await r.mount();
    expect(r.label()).toBeNull();
    dom.fireEvent.pointerMove(canvas, at(20, 50));
    await dom.settle();
    expect(r.picks.at(-1)![0]).toBeCloseTo(-0.6, 9);
    expect(r.picks.at(-1)![1]).toBeCloseTo(0, 9);
    // The card took the place of a label that said "Belt1 · signals: Belt1.run" (PL-21).
    expect(r.label()?.textContent).toContain('Belt1');
    expect(r.label()?.querySelector('[data-plant-card-signal]')?.getAttribute('data-plant-card-signal')).toBe('run');
    expect(r.label()?.dataset.plantPartLabel).toBe('b1');
    expect(r.highlights.at(-1)).toBe('b1');
    dom.fireEvent.pointerMove(canvas, at(80, 50)); // empty floor
    await dom.settle();
    expect(r.label()).toBeNull();
    expect(r.highlights.at(-1)).toBeNull();
    dom.fireEvent.pointerMove(canvas, at(20, 50));
    dom.fireEvent.pointerLeave(canvas, at(20, 50));
    await dom.settle();
    expect(r.label()).toBeNull();
  });

  it('VIS-003 the part whose control has the keyboard focus is marked and named without a pointer', async () => {
    const r = hoverRig();
    await r.mount('b1');
    await dom.settle();
    expect(r.label()?.textContent).toContain('Belt1');
    expect(r.label()?.querySelector('[data-plant-card-signal="run"]')).not.toBeNull();
    expect(r.highlights.at(-1)).toBe('b1');
  });

  it('PL-21 the card says what the device is and, of its signal, the variable, the address, the direction and the value now', async () => {
    const r = hoverRig();
    await r.mount('b1');
    const text = () => r.label()?.textContent ?? '';
    expect(text()).toContain(PART_TEXT.belt!.plant.en);
    expect(text()).toContain('Main.BeltRun · %QX0.3');
    expect(text()).toContain(dom.t('plant.card.command'));
    expect(text()).toContain(dom.t('signal.cue.unknown')); // the program has not written it yet
    r.written['Belt1.run'] = true;
    await dom.waitFor(() => expect(text()).toContain('TRUE'));
    r.written['Belt1.run'] = false;
    await dom.waitFor(() => expect(text()).toContain('FALSE'));
  });

  it('PL-21 a click on a device keeps its card when the pointer goes; the floor or Escape closes it, and an orbit does not', async () => {
    const r = hoverRig();
    const canvas = await r.mount();
    const press = async (from: ReturnType<typeof at>, to = from) => {
      dom.fireEvent.pointerDown(canvas, from);
      if (to !== from) dom.fireEvent.pointerMove(canvas, to);
      dom.fireEvent.pointerUp(canvas, to);
      dom.fireEvent.pointerLeave(canvas, to);
      await dom.settle();
    };
    await press(at(20, 50));
    expect(r.label()?.dataset.plantPartLabel).toBe('b1');
    await press(at(80, 50), at(60, 50)); // an orbit
    expect(r.label()?.dataset.plantPartLabel).toBe('b1');
    await press(at(80, 50));
    expect(r.label()).toBeNull();
    await press(at(20, 50));
    dom.fireEvent.keyDown(canvas, { key: 'Escape' });
    await dom.settle();
    expect(r.label()).toBeNull();
    expect(r.highlights.at(-1)).toBeNull();
  });

  it('PL-21 Enter on the view goes from device to device without a pointer and says each one to a screen reader', async () => {
    const r = hoverRig();
    const canvas = await r.mount();
    expect(canvas.getAttribute('aria-label')).toContain(dom.t('plant.card.keys'));
    const order: Array<string | undefined> = [];
    for (const shiftKey of [false, false, false, true]) {
      dom.fireEvent.keyDown(canvas, { key: 'Enter', shiftKey });
      await dom.settle();
      order.push(r.label()?.dataset.plantPartLabel);
    }
    expect(order).toEqual(['b1', 'b2', 'b1', 'b2']); // round the scene, and back
    expect(announcementsSnapshot().polite.message).toContain(`Belt2, ${shippedCatalogue.get('belt')!.names.en}.`);
    expect(announcementsSnapshot().polite.message).toContain(PART_TEXT.belt!.plant.en);
  });

  /** Gives the card, once it is open, a content of `scrollHeight` in a view of 256 px, and waits for the card to look again. */
  const cardOf = async (r: ReturnType<typeof hoverRig>, scrollHeight: number) => {
    const card = r.label()!;
    Object.defineProperties(card, {
      scrollHeight: { configurable: true, value: scrollHeight },
      clientHeight: { configurable: true, value: 256 },
    });
    await new Promise((done) => setTimeout(done, 2 * UI_TICK_MS));
    await dom.settle();
    return card;
  };

  it('PL-21 the card of another device is read from its top', async () => {
    const r = hoverRig();
    const canvas = await r.mount();
    dom.fireEvent.keyDown(canvas, { key: 'Enter' });
    await dom.settle();
    (await cardOf(r, 900)).scrollTop = 300;
    dom.fireEvent.keyDown(canvas, { key: 'Enter' });
    await dom.settle();
    expect([r.label()?.dataset.plantPartLabel, r.label()?.scrollTop]).toEqual(['b2', 0]);
  });

  // It scrolls, so Tab stops at it: there it must say what it is, and the keys of the view must still work.
  it('PL-21 Tab reaches a card that scrolls, which has a role, a name and the keys of the view', async () => {
    const r = hoverRig();
    const canvas = await r.mount();
    dom.fireEvent.keyDown(canvas, { key: 'Enter' });
    await dom.settle();
    const first = await cardOf(r, 900);
    expect([first.getAttribute('role'), first.tabIndex]).toEqual(['group', 0]);
    expect(first.getAttribute('aria-label')).toBe(`Belt1, ${shippedCatalogue.get('belt')!.names.en}`);
    first.focus();
    dom.fireEvent.keyDown(first, { key: 'PageDown' });
    expect(first.scrollTop).toBeGreaterThan(150);
    // But for the arrows: there they scroll the card, and on the view they turn the camera.
    dom.fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(r.orbits).toHaveLength(0);
    dom.fireEvent.keyDown(canvas, { key: 'ArrowDown' });
    expect(r.orbits).toHaveLength(1);
    dom.fireEvent.keyDown(first, { key: 'Enter' });
    await dom.settle();
    expect([r.label()?.dataset.plantPartLabel, document.activeElement === canvas]).toEqual(['b2', true]);
    const second = await cardOf(r, 900);
    second.focus();
    dom.fireEvent.keyDown(second, { key: 'Escape' });
    await dom.settle();
    expect([r.label(), document.activeElement === canvas]).toEqual([null, true]);
  });

  it('PL-21 a card taller than the view stays in it, says that there is more, and scrolls, also with the keyboard', async () => {
    const r = hoverRig();
    const canvas = await r.mount();
    const tall = (scrollHeight: number) => cardOf(r, scrollHeight);
    // A pointer that goes over a device: the card does not take the pointer from the view, and says how to read the rest.
    dom.fireEvent.pointerMove(canvas, at(20, 50));
    await dom.settle();
    const hovered = await tall(900);
    expect(hovered.className).toContain('max-h-full');
    expect(hovered.className).toContain('pointer-events-none');
    expect(hovered.textContent).toContain(dom.t('plant.card.moreHover'));
    // The device chosen: its card scrolls.
    dom.fireEvent.pointerLeave(canvas, at(20, 50));
    await dom.settle();
    dom.fireEvent.keyDown(canvas, { key: 'Enter' });
    await dom.settle();
    const kept = await tall(900);
    expect(kept.className).toContain('overflow-y-auto');
    expect(kept.className).not.toContain('pointer-events-none');
    expect(kept.textContent).toContain(dom.t('plant.card.more'));
    dom.fireEvent.keyDown(canvas, { key: 'PageDown' });
    expect(kept.scrollTop).toBeGreaterThan(150);
    dom.fireEvent.keyDown(canvas, { key: 'PageUp' });
    expect(kept.scrollTop).toBe(0);
    // It lies on the edge of the card, over its margin; and it is not itself what is still below.
    const line = kept.querySelector<HTMLElement>('[data-plant-card-more]')!;
    expect(line.className).toContain('-bottom-3');
    Object.defineProperty(line, 'offsetHeight', { configurable: true, value: 40 });
    // The browser counts the line in the height of what scrolls for as long as it is there.
    Object.defineProperty(kept, 'scrollHeight', { configurable: true, get: () => (line.isConnected ? 256 + 40 : 256) });
    await new Promise((done) => setTimeout(done, 2 * UI_TICK_MS));
    await dom.settle();
    expect(line.isConnected).toBe(false);
    // One that fits says nothing of it, and an orbit goes on through it.
    const short = await tall(200);
    expect(short.className).toContain('pointer-events-none');
    expect(short.hasAttribute('tabindex')).toBe(false); // nothing to do there: Tab goes past it
    expect(short.textContent).not.toContain(dom.t('plant.card.more'));
  });

  it('VIS-003 a drag still orbits and does not pick', async () => {
    const r = hoverRig();
    const canvas = await r.mount();
    dom.fireEvent.pointerDown(canvas, at(20, 50));
    const before = r.picks.length;
    dom.fireEvent.pointerMove(canvas, at(30, 50));
    dom.fireEvent.pointerUp(canvas, at(30, 50));
    expect(r.picks.length).toBe(before);
  });
});
