/**
 * The 3D canvas of the plant panel: it owns the renderer and reports what VIS-006 names (no WebGL 2, a context lost and not
 * restored in 3 s, fewer than 30 frames per second for 5 s) so the panel can offer the schematic. With Automatic quality a view that
 * is too slow first goes down a level (`autoQuality.ts`, PL-01). It draws only while the
 * document is visible (spec 013 PLS-010): a hidden canvas gets no snapshot and no resize, and the renderer draws only when it
 * has something new, so no frame is made. The plant core and the session never depend on it (P14).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useT } from '../../i18n';
import type { PlantSceneFile, PlantSnapshot, ScenePart, Vec3 } from '../contracts';
import { catalogue as shippedCatalogue, type Catalogue } from '../core/catalogue';
import { dragPlan, pointerToGround, type DragPlan } from '../editor/pointer';
import type { SceneEditor } from '../editor/model';
import { prefersReducedMotion } from '../../theme/motion';
import { cameraKeyAction } from '../view/camera';
import { withCommands } from '../view/commands';
import { watchTanks } from '../view/tankWatch';
import { applyDisplayPrefs, type DisplayPrefs, type DisplayTarget } from '../view/displayModes';
import { qualitySettings, sceneIdentity, type QualityLevel } from '../view/quality';
import type { PlantRenderer, Viewpoint } from '../view/renderer';
import { announce } from '../../utils/announce';
import { createAutoQuality, type AutoQuality } from './autoQuality';
import type { PlantEngine } from './loadPlantEngine';
import { cardOf, cardText, type SignalSource } from './deviceCard';
import { PartCard } from './PartCard';
import { DEFAULT_TIMING, MIN_FPS, type CanvasFailure, type CanvasTiming, type SnapshotFeed } from './usePlantSession';

export interface PlantCanvasProps {
  engine: PlantEngine;
  scene: PlantSceneFile;
  feed: SnapshotFeed;
  visible: boolean;
  /** The level chosen in Preferences; `undefined` is Automatic, which measures (PL-01). */
  quality: QualityLevel | undefined;
  display: DisplayPrefs;
  label: string;
  /** The part whose control has the keyboard focus (operate panel): marked in the view with its card, like a hover (VIS-003). */
  focusedPart?: string;
  /** Where the card of a part reads its variables and commands (PL-21). */
  signals?: SignalSource;
  timing?: CanvasTiming;
  /** While a scene is edited (SCN-008): a drag that starts on a part moves it, as one undo step, and the pointer does not orbit. */
  edit?: { editor: SceneEditor; catalogue: Catalogue; onEdited(): void };
  /** The renderer once it exists, for the camera presets; undefined again when it is gone. */
  onRenderer(renderer: PlantRenderer | undefined): void;
  onFailure(failure: CanvasFailure | undefined): void;
}

// V1's renderer has no palette or camera animation yet; `applyDisplayPrefs` calls them only where they exist.
const show = (renderer: PlantRenderer, prefs: DisplayPrefs): void => applyDisplayPrefs(renderer as PlantRenderer & DisplayTarget, prefs);

// ponytail: while editing, a drag picks the nearest part origin within 1.5 m of the pointer's ground point (moving a part needs its
// scene entry, not the drawn view); the hover label below picks with the renderer's raycaster.
const PICK_M = 1.5;
/** A press that moves less than this many pixels is a click. */
const CLICK_PX = 4;
const NO_PROGRAM: SignalSource['ioMap'] = { inputs: [], outputs: [] };

/** Pixels the canvas has on screen at the high level: what a frame costs grows with them. */
const pixelsOf = (element: HTMLCanvasElement): number =>
  element.clientWidth * element.clientHeight * Math.min(globalThis.devicePixelRatio || 1, qualitySettings('high').pixelRatioCap) ** 2;

/** Lays the picture the canvas holds over it and fades it out, so a change of level is not a flash. */
function fadeFrom(element: HTMLCanvasElement): void {
  const still = document.createElement('canvas');
  const picture = still.getContext('2d');
  if (!picture || !still.animate) return;
  [still.width, still.height] = [element.width, element.height];
  picture.drawImage(element, 0, 0);
  still.className = 'pointer-events-none absolute inset-0 h-full w-full';
  still.setAttribute('aria-hidden', 'true');
  element.after(still);
  const done = () => still.remove();
  still.animate({ opacity: [1, 0] }, { duration: 500, easing: 'ease-in-out' }).finished.then(done, done);
}

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** The scene part a drawn view belongs to: the same id, or `<part id>-<view>` for a secondary view (a gantry's frame). */
const partOfView = (scene: PlantSceneFile, id: string) => scene.parts.find((p) => p.id === id || id.startsWith(`${p.id}-`));

export function PlantCanvas(props: PlantCanvasProps) {
  const { engine, scene, feed, quality, timing = DEFAULT_TIMING } = props;
  const { t, locale } = useT();
  const canvas = useRef<HTMLCanvasElement>(null);
  // The part under the pointer; else the part whose control has the focus; else the one chosen with a click or the keyboard.
  const [hovered, setHovered] = useState<string | undefined>();
  const [selected, setSelected] = useState<{ of: PlantSceneFile; id: string } | undefined>();
  const card = useRef<HTMLDivElement>(null);
  // Bumped when a renderer is ready, so a part focused before it existed is marked once it does.
  const [rendererReady, setRendererReady] = useState(0);
  const shown = hovered ?? props.focusedPart ?? (selected?.of === scene ? selected.id : undefined);
  const live = useRef<PlantRenderer | undefined>(undefined);
  const auto = useRef<AutoQuality | undefined>(undefined);
  // Counted up to draw on a new canvas: what a graphics context was made with cannot change.
  const [generation, setGeneration] = useState(0);
  const viewpoint = useRef<Viewpoint | undefined>(undefined);
  const refocus = useRef(false);
  // What the effects read without restarting the renderer.
  const visible = useRef(props.visible);
  const callbacks = useRef(props);
  // Declared before the other effects, so each of them reads the props of this render.
  useEffect(() => {
    callbacks.current = props;
    visible.current = props.visible;
  });
  // What is drawn also shows what the program told each part, and what the level says of the valves of a tank (PL-23): the plant
  // publishes neither.
  const asTold = useMemo(() => {
    const signalDefs = scene.parts.flatMap((part) => shippedCatalogue.get(part.part)?.signals(part) ?? []);
    const watch = watchTanks(scene);
    return (snapshot: PlantSnapshot) => watch(withCommands(snapshot, signalDefs, callbacks.current.signals?.commands() ?? {}));
  }, [scene]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    if (refocus.current) element.focus({ preventScroll: true }); // the canvas it takes the place of had the keyboard
    refocus.current = false;
    let disposed = false;
    const closed = new AbortController();
    let renderer: PlantRenderer | undefined;
    const cleanups: Array<() => void> = [];
    const automatic = createAutoQuality({
      scene: sceneIdentity(scene),
      parts: scene.parts.length,
      chosen: () => callbacks.current.quality,
      flat: () => callbacks.current.display.mode === 'high-contrast',
      pixels: () => (visible.current && !document.hidden ? pixelsOf(element) : 0),
      snapshot: () => {
        const latest = feed.latest();
        return latest && asTold(latest);
      },
      settle: () => {
        if (!callbacks.current.display.reducedMotion && !prefersReducedMotion()) fadeFrom(element);
      },
      reopen: () => {
        viewpoint.current = live.current?.viewpoint?.();
        refocus.current = document.activeElement === element;
        setGeneration((n) => n + 1);
      },
      storage: storage(),
    });
    auto.current = automatic;
    const from = viewpoint.current;
    viewpoint.current = undefined;
    cleanups.push(() => automatic.stop());
    void engine
      .loadRenderer(element, scene, {
        ...(quality ? { quality } : { initialQuality: automatic.initialQuality }),
        ...(from ? { viewpoint: from } : {}),
        restoreTimeoutMs: timing.lostMs,
        signal: closed.signal,
      })
      .then((result) => {
        if (disposed) {
          // It draws and holds its frame loop on a canvas that another renderer may already own.
          if (!('unavailable' in result)) result.dispose();
          return;
        }
        if ('unavailable' in result) {
          callbacks.current.onFailure({ kind: 'unavailable', cause: result.cause, ...(result.detail ? { detail: result.detail } : {}) });
          return;
        }
        renderer = result;
        live.current = result;
        setRendererReady((n) => n + 1);
        callbacks.current.onRenderer(result);
        show(result, callbacks.current.display);
        // The canvas got its size while three.js loaded, and no resize comes until it changes again.
        if (visible.current && element.clientWidth > 0 && element.clientHeight > 0)
          result.resize(element.clientWidth, element.clientHeight);
        const initial = feed.latest();
        if (initial && visible.current) result.setSnapshot(asTold(initial));
        automatic.attach(result);
        cleanups.push(
          feed.subscribe((snapshot) => {
            const told = asTold(snapshot); // also out of sight: it follows the level from one snapshot to the next
            if (visible.current) result.setSnapshot(told);
          }),
        );
        let lostTimer: ReturnType<typeof setTimeout> | undefined;
        cleanups.push(() => clearTimeout(lostTimer));
        cleanups.push(
          result.onContext((event) => {
            clearTimeout(lostTimer);
            if (event === 'lost') lostTimer = setTimeout(() => callbacks.current.onFailure({ kind: 'lost' }), timing.lostMs);
            else if (event === 'unavailable') callbacks.current.onFailure({ kind: 'lost' });
          }),
        );
        // Slow frames: the rate is judged only in a window in which the plant gave the renderer enough snapshots to draw at the
        // minimum rate, since a scan interval of 100 ms alone draws ten frames a second on any graphics.
        let slowSince: number | undefined;
        let seen = feed.count();
        const sampler = setInterval(() => {
          automatic.tick();
          const arrived = feed.count() - seen;
          seen = feed.count();
          const { p5 } = result.fps();
          const judged = visible.current && arrived >= MIN_FPS * (timing.sampleMs / 1000) && p5 > 0;
          if (!judged || p5 >= MIN_FPS) {
            slowSince = undefined;
            return;
          }
          slowSince ??= Date.now();
          if (Date.now() - slowSince < timing.slowMs) return;
          if (automatic.slow()) slowSince = undefined;
          else callbacks.current.onFailure({ kind: 'slow' });
        }, timing.sampleMs);
        cleanups.push(() => clearInterval(sampler));
      });
    return () => {
      disposed = true;
      closed.abort();
      cleanups.forEach((cleanup) => cleanup());
      renderer?.dispose();
      live.current = undefined;
      callbacks.current.onRenderer(undefined);
    };
    // The renderer is rebuilt for another scene or engine, and for a quality change only when its canvas cannot draw it (`reopen`).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, scene, feed, generation]);

  useEffect(() => {
    if (live.current) auto.current?.chosenChanged();
  }, [quality]);
  useEffect(() => {
    if (live.current) show(live.current, props.display);
  }, [props.display.mode, props.display.reducedMotion]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Back on screen: draw the state the plant reached while the document was hidden, at the size it has now.
    const renderer = live.current;
    const element = canvas.current;
    if (!props.visible || !renderer || !element) return;
    if (element.clientWidth > 0 && element.clientHeight > 0) renderer.resize(element.clientWidth, element.clientHeight);
    const snapshot = feed.latest();
    if (snapshot) renderer.setSnapshot(asTold(snapshot));
  }, [props.visible, feed, asTold]);
  useEffect(() => {
    const element = canvas.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (visible.current && element.clientWidth > 0 && element.clientHeight > 0)
        live.current?.resize(element.clientWidth, element.clientHeight);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [generation]);

  useEffect(() => {
    const renderer = live.current;
    renderer?.setHighlight?.(shown ?? null);
  }, [shown, rendererReady]);
  const shownPart = shown ? partOfView(scene, shown) : undefined;
  const boxOf = useCallback(() => (shown ? (live.current?.boxOf?.(shown) ?? null) : null), [shown]);
  const read = (part: ScenePart) =>
    cardOf(part, {
      catalogue: props.edit?.catalogue ?? shippedCatalogue,
      map: props.signals?.map,
      ioMap: props.signals?.ioMap ?? NO_PROGRAM,
      snapshot: feed.latest(),
      commands: props.signals?.commands() ?? {},
      locale: locale === 'es' ? 'es' : 'en',
    });

  /** Enter goes from device to device, in the order of the scene, and says each one (PL-21). */
  const step = (by: 1 | -1) => {
    const count = scene.parts.length;
    if (count === 0) return;
    const now = shown ? scene.parts.findIndex((p) => p === partOfView(scene, shown)) : by > 0 ? -1 : 0;
    const next = scene.parts[(now + by + count) % count]!;
    setHovered(undefined);
    setSelected({ of: scene, id: next.id });
    announce(cardText(read(next), t));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      return step(event.shiftKey ? -1 : 1);
    }
    if (event.key === 'Escape' && selected) {
      event.preventDefault();
      return setSelected(undefined);
    }
    if ((event.key === 'PageDown' || event.key === 'PageUp') && card.current) {
      event.preventDefault();
      // A little less than a page, so the last line read is still there.
      const page = Math.max(40, card.current.clientHeight - 60);
      card.current.scrollTop = Math.max(0, card.current.scrollTop + (event.key === 'PageDown' ? page : -page));
      return;
    }
    const action = cameraKeyAction(event.key, event.shiftKey);
    const renderer = live.current;
    if (!action || !renderer) return;
    event.preventDefault();
    if (action.kind === 'orbit') renderer.orbit(action.dxDeg, action.dyDeg);
    else if (action.kind === 'zoom') renderer.zoom(action.factor);
    else renderer.pan(action.dx, action.dz);
  };
  /** The card scrolls, so Tab stops at it too: the keys of the view work there, but for the arrows, which scroll it. */
  const onCardKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key.startsWith('Arrow')) return;
    // This card goes, and the focus with it: it returns to the view.
    if (event.key === 'Enter' || event.key === 'Escape') canvas.current?.focus();
    onKeyDown(event);
  };
  // Pointer: drag orbits, wheel zooms (VIS-002); the keyboard path above is the equivalent. While editing, a drag that starts
  // within PICK_M of a part moves that part instead (SCN-008); the numeric fields of the editor remain the pointer-free path.
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);
  const part = useRef<DragPlan | null>(null);
  const ground = (event: PointerEvent<HTMLCanvasElement>): Vec3 | null => {
    const renderer = live.current;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!renderer || rect.width <= 0 || rect.height <= 0) return null;
    const ndc: [number, number] = [
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -(((event.clientY - rect.top) / rect.height) * 2 - 1),
    ];
    return pointerToGround(ndc, renderer.cameraState(), rect.width / rect.height);
  };
  const endPart = (commit: boolean) => {
    const plan = part.current;
    if (!plan) return;
    part.current = null;
    live.current?.setGhost?.(null);
    if (!commit) return plan.cancel();
    try {
      plan.commit();
      callbacks.current.edit?.onEdited();
    } catch {
      // The plant started while the part was held: the editor refused the move, so the scene is unchanged.
    }
  };
  const startPart = (event: PointerEvent<HTMLCanvasElement>): boolean => {
    const edit = callbacks.current.edit;
    if (!edit || edit.editor.state().running) return false;
    const hit = ground(event);
    if (!hit) return false;
    let best: { id: string; d: number } | undefined;
    for (const p of edit.editor.state().scene.parts) {
      const d = Math.hypot(p.position[0] - hit[0], p.position[2] - hit[2]);
      if (d <= PICK_M && (!best || d < best.d)) best = { id: p.id, d };
    }
    if (!best) return false;
    part.current = dragPlan(edit.editor, best.id, edit.catalogue);
    event.currentTarget.setPointerCapture?.(event.pointerId);
    return true;
  };
  const hover = (event: PointerEvent<HTMLCanvasElement>): string | undefined => {
    const renderer = live.current;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!renderer?.pick || rect.width <= 0 || rect.height <= 0) return undefined;
    const ndc: [number, number] = [
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -(((event.clientY - rect.top) / rect.height) * 2 - 1),
    ];
    const id = renderer.pick(ndc) ?? undefined;
    setHovered(id);
    return id;
  };
  return (
    <div className="relative h-full min-h-64 w-full">
      <canvas
        key={generation}
        ref={canvas}
        data-plant-canvas
        tabIndex={0}
        role="img"
        aria-label={props.edit ? props.label : `${props.label} ${t('plant.card.keys')}`}
        className="h-full min-h-64 w-full touch-none bg-[var(--color-surface-800)]"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && part.current) {
            event.preventDefault();
            endPart(false);
          } else onKeyDown(event);
        }}
        onPointerDown={(event) => {
          if (startPart(event)) return;
          drag.current = { x: event.clientX, y: event.clientY, moved: 0 };
        }}
        onPointerMove={(event) => {
          if (part.current) {
            const hit = ground(event);
            if (!hit) return;
            try {
              part.current.move(hit);
              live.current?.setGhost?.(part.current.preview()?.position ?? hit);
            } catch {
              endPart(false);
            }
            return;
          }
          if (!drag.current) return hover(event);
          const [dx, dy] = [event.clientX - drag.current.x, event.clientY - drag.current.y];
          live.current?.orbit(dx * 0.4, dy * 0.4);
          drag.current = { x: event.clientX, y: event.clientY, moved: drag.current.moved + Math.hypot(dx, dy) };
        }}
        onPointerUp={(event) => {
          endPart(true);
          // A click, not an orbit: the card of the device stays until another one, the floor or Escape.
          if (drag.current && drag.current.moved < CLICK_PX) {
            const id = hover(event);
            setSelected(id ? { of: scene, id } : undefined);
          }
          drag.current = null;
        }}
        onPointerCancel={() => {
          endPart(false);
          drag.current = null;
        }}
        onPointerLeave={() => setHovered(undefined)}
        onWheel={(event) => live.current?.zoom(event.deltaY < 0 ? 1.1 : 1 / 1.1)}
      />
      {shown && shownPart && (
        <PartCard
          key={shown} // another device: its card is read from the top
          part={shownPart}
          shown={shown}
          onKeyDown={onCardKey}
          read={read}
          boxOf={boxOf}
          kept={selected?.of === scene && selected.id === shown}
          element={card}
        />
      )}
    </div>
  );
}
