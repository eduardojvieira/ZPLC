import type * as THREE_NS from 'three';
import type { BodyPose, PartView, PlantSceneFile, PlantSnapshot, Vec3 } from '../contracts';
import {
  aimCamera,
  cameraFromPreset,
  cameraPosition,
  firstViewCamera,
  fitCamera,
  FOV_DEG,
  orbitCamera,
  panCamera,
  zoomCamera,
  type Bounds,
  type CameraState,
} from './camera';
import { cartonMesh, type CartonMesh } from './carton';
import { NAIL_COLOUR, NAILS, palletNailMatrices, workpieceMesh } from './goods';
import { paletteFor, type Palette } from './displayModes';
import {
  crateWallMatrices,
  instanceMatrices,
  itemSkin,
  palletPieceMatrices,
  itemToneOf,
  OUTLINED_PARTS,
  partDecor,
  partShape,
  snapshotBounds,
  drawnPoints,
  type Decor,
  type ShapeSpec,
} from './geometry';
import { engravedTriangles } from './engraving';
import { hallLook, partColour, roleLook, type Role, type Skin } from './look';
import { LIGHT, openingView, sunDirection } from './opening';
import { createBatches, placeOf, samePlace, STILL, type Place } from './batches';
import { printsOf, type Footprint } from './floor';
import {
  beamHit,
  contextOf,
  partModel,
  planScene,
  showNames,
  type ModelContext,
  type Piece,
  type PieceShape,
  type Section,
} from './models';
import { rehearse } from './rehearsal';
import { chooseInitialQuality, lookFor, qualitySettings, type GpuProbe, type Look, type QualityLevel } from './quality';
import { createSurroundings } from './surroundings';
import { MAP_NAMES, textureUrl, TILE_M, type MapName } from './textures';

type Three = typeof THREE_NS;
export type ContextEvent = 'lost' | 'restored' | 'unavailable';

/**
 * Why the 3D view cannot be built (VIS-006): `unavailable` is the English text for logs and tests, `cause` names the catalogue
 * message the panel shows, `detail` is the error text of the graphics or loader failure, as thrown.
 */
export interface RendererUnavailable {
  unavailable: string;
  cause: 'noWebgl2' | 'noContext' | 'notLoaded';
  detail?: string;
}

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** Where a view looks from, and whether it is still the one that shows the whole scene by itself (VIS-002). */
export interface Viewpoint {
  camera: CameraState;
  fitted: boolean;
}

export interface PlantRenderer {
  readonly webgl2: boolean;
  setSnapshot(snapshot: PlantSnapshot): void;
  setQuality(level: QualityLevel): void;
  setCameraPreset(name: string): void;
  /** Shows the whole scene from the current viewing direction (VIS-002). Until a person moves the camera, a resize does the same. */
  fitScene?(): void;
  /** Colours of the floor, the parts and the items, and the flat high-contrast look (VIS-009, VIS-018). */
  setPalette?(palette: Palette): void;
  /** Off means preset changes jump instead of easing, and a running belt shows a still direction mark (reduced motion, VIS-009). */
  setCameraAnimation?(enabled: boolean): void;
  /** The orbit camera as it is now; the editor turns a pointer into a ground point with it (SCN-008). */
  cameraState(): CameraState;
  /** A translucent marker at a ground point while a part is dragged (SCN-008); null removes it. */
  setGhost?(position: readonly [number, number, number] | null): void;
  /** Resolves once every texture asked for so far has loaded or failed; a capture waits for it before it reads a frame. */
  ready?(): Promise<void>;
  /** The id of the part view under a pointer at normalised device coordinates (-1..1, y up), or null (VIS-003). */
  pick?(ndc: readonly [number, number]): string | null;
  /** Draws a box around one part view, or none (VIS-003: the part named on hover and on focus). */
  setHighlight?(id: string | null): void;
  /** Where a part view is on the canvas, as fractions of its width and height from the top left (its beam left out), or null. */
  boxOf?(id: string): readonly [left: number, top: number, right: number, bottom: number] | null;
  orbit(dxDeg: number, dyDeg: number): void;
  pan(dx: number, dz: number): void;
  zoom(factor: number): void;
  onContext(listener: (event: ContextEvent) => void): () => void;
  fps(): { current: number; p5: number };
  /** Draws `snapshot` now and gives what it cost in ms, the GPU's work included; null while the context is lost (PL-01). */
  measureFrame?(snapshot: PlantSnapshot, frames?: number): number | null;
  /** Where it looks from, or is moving to, for a renderer that takes its place. */
  viewpoint?(): Viewpoint;
  /** The graphics it draws on. */
  gpu?(): GpuProbe;
  resize(width: number, height: number): void;
  dispose(): void;
}

export interface RendererOptions {
  /** Aborted when the view closed while the renderer loaded: its canvas may belong to another renderer by then. */
  signal?: AbortSignal;
  quality?: QualityLevel;
  /** Where to look from at first; by default the scene's first camera, fitted. */
  viewpoint?: Viewpoint;
  /** The level to open with when `quality` is absent, asked with the graphics found (PL-01); by default medium, low on software. */
  initialQuality?(gpu: GpuProbe): QualityLevel;
  /** How long a lost context may stay lost before `unavailable` is reported. */
  restoreTimeoutMs?: number;
}

/** What a renderer draws beside the parts; without them (a stand-in for three in a test) there is no hall, no merging and no bevel. */
export interface RendererAddons {
  surroundings?: typeof createSurroundings;
  batches?: typeof createBatches;
  RoundedBoxGeometry?: new (width?: number, height?: number, depth?: number, segments?: number, radius?: number) => THREE_NS.BufferGeometry;
}

/** Context loss and restoration (VIS-006). `preventDefault` on the loss lets the browser restore the context. */
export function watchContext(
  canvas: Pick<HTMLCanvasElement, 'addEventListener' | 'removeEventListener'>,
  emit: (event: ContextEvent) => void,
  restoreTimeoutMs = 3000,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onLost = (e: Event): void => {
    e.preventDefault();
    emit('lost');
    clearTimeout(timer);
    timer = setTimeout(() => emit('unavailable'), restoreTimeoutMs);
  };
  const onRestored = (): void => {
    clearTimeout(timer);
    emit('restored');
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  return () => {
    clearTimeout(timer);
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
  };
}

/** Frame timing over a sliding window: current rate and the rate of the slowest 5 % of frames. */
export function createFrameStats(window = 120): { frame(nowMs: number): void; fps(): { current: number; p5: number } } {
  const deltas: number[] = [];
  let last: number | null = null;
  return {
    frame(nowMs) {
      if (last !== null && nowMs > last) {
        deltas.push(nowMs - last);
        if (deltas.length > window) deltas.shift();
      }
      last = nowMs;
    },
    fps() {
      if (deltas.length === 0) return { current: 0, p5: 0 };
      const sorted = [...deltas].sort((a, b) => a - b);
      const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0;
      const mean = deltas.reduce((a, b) => a + b, 0) / deltas.length;
      return { current: 1000 / mean, p5: 1000 / p95 };
    },
  };
}

function buildGeometry(THREE: Three, spec: ShapeSpec): THREE_NS.BufferGeometry {
  switch (spec.shape) {
    case 'box':
      return new THREE.BoxGeometry(...spec.size);
    case 'cylinder': {
      const g = new THREE.CylinderGeometry(spec.radius, spec.radius, spec.length, 16);
      g.rotateZ(Math.PI / 2); // axis along X, like the belt it belongs to
      return g;
    }
    case 'curve': {
      const a = (spec.angleDeg * Math.PI) / 180;
      const shape = new THREE.Shape();
      shape.absarc(0, 0, spec.outerRadius, 0, a, false);
      shape.absarc(0, 0, spec.innerRadius, a, 0, true);
      const g = new THREE.ExtrudeGeometry(shape, { depth: spec.height, bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      g.translate(0, -spec.height / 2, 0); // centred on the pose, like the box it replaces
      return g;
    }
  }
}

function goodsGeometry(THREE: Three, { position, normal, colour, index }: CartonMesh): THREE_NS.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  // Each side of the board holds its own piece of the texture, as a unit of the box holds one tile.
  projectUv(THREE, g);
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** How much light reaches the faces inside the slots of a profile: a slot reads as a dark groove, as on a real profile (VIS-014). */
const RECESS_SHADE = 0.3;

/**
 * Vertex colours for an extrusion still in three's frame (section in x and y, ends first): the side faces that lie inside the box
 * of the section are dark, the outer faces and the two ends in full. A material draws them when its `vertexColors` is on.
 */
function shadeRecesses(THREE: Three, g: THREE_NS.BufferGeometry, section: Section): void {
  const pos = g.getAttribute('position');
  if (!pos) return;
  const a = Math.max(...section.map((p) => Math.abs(p[0])));
  const b = Math.max(...section.map((p) => Math.abs(p[1])));
  const ends = g.groups[0]?.count ?? 0;
  const colour = new Float32Array(pos.count * 3).fill(1);
  for (let i = ends; i < pos.count; i++)
    if (Math.min(a - Math.abs(pos.getX(i)), b - Math.abs(pos.getY(i))) > 1e-6) colour.fill(RECESS_SHADE, 3 * i, 3 * i + 3);
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
}

/** The geometry of a piece of a composed model; `sharp` drops the bevel (the outline of high contrast follows the plain box). */
export function pieceGeometry(THREE: Three, addons: RendererAddons, shape: PieceShape, sharp = false): THREE_NS.BufferGeometry {
  if (shape.kind === 'box') {
    const [w, h, d] = shape.size;
    const bevel = Math.min(shape.bevel, w / 2.5, h / 2.5, d / 2.5);
    return !sharp && bevel > 0 && addons.RoundedBoxGeometry
      ? new addons.RoundedBoxGeometry(w, h, d, 2, bevel)
      : new THREE.BoxGeometry(w, h, d);
  }
  if (shape.kind === 'extrusion') {
    // three extrudes the outline (x, y) along +z; turned so the section's (a, b) lies across the axis as `Section` says.
    const outline = new THREE.Shape();
    shape.section.forEach(([a, b], i) => (i === 0 ? outline.moveTo(a, b) : outline.lineTo(a, b)));
    const g = new THREE.ExtrudeGeometry(outline, { depth: shape.length, bevelEnabled: false });
    if (shape.recessDark) shadeRecesses(THREE, g, shape.section);
    g.translate(0, 0, -shape.length / 2);
    if (shape.axis === 'x') g.rotateY(-Math.PI / 2);
    else if (shape.axis === 'y') g.rotateX(Math.PI / 2);
    return g;
  }
  if (shape.kind === 'tube') {
    const path = new THREE.CatmullRomCurve3(
      shape.points.map((p) => new THREE.Vector3(...p)),
      false,
      'catmullrom',
      0.35,
    );
    return new THREE.TubeGeometry(path, Math.min(48, shape.points.length * 6), shape.radius, 7);
  }
  if (shape.kind === 'text') {
    const g = new THREE.BufferGeometry();
    const position = engravedTriangles(shape.text, shape.height);
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.computeVertexNormals();
    return g;
  }
  const g = new THREE.CylinderGeometry(shape.radius, shape.radius, shape.length, shape.sides ?? (shape.radius < 0.02 ? 12 : 28));
  if (shape.axis === 'x') g.rotateZ(Math.PI / 2);
  else if (shape.axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}

/**
 * Texture coordinates in metres from the position and the facing of each vertex (a box projection), so a texture keeps its scale on
 * a piece of any size; the repeat of each texture set turns metres into tiles.
 */
function projectUv(THREE: Three, g: THREE_NS.BufferGeometry): void {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  if (!pos || !nor) return;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const [nx, ny, nz] = [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))];
    const [u, v] = ny >= nx && ny >= nz ? [pos.getX(i), pos.getZ(i)] : nx >= nz ? [pos.getZ(i), pos.getY(i)] : [pos.getX(i), pos.getY(i)];
    uv[2 * i] = u;
    uv[2 * i + 1] = v;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Fraction of the remaining distance a preset change covers each frame while camera animation is on. */
const EASE = 0.2;
const near = (a: CameraState, b: CameraState): boolean =>
  Math.abs(a.azimuthDeg - b.azimuthDeg) < 0.05 &&
  Math.abs(a.polarDeg - b.polarDeg) < 0.05 &&
  Math.abs(a.distance - b.distance) < 0.005 &&
  a.target.every((v, i) => Math.abs(v - (b.target[i] ?? 0)) < 0.005);
const easeToward = (a: CameraState, b: CameraState): CameraState => ({
  azimuthDeg: a.azimuthDeg + (b.azimuthDeg - a.azimuthDeg) * EASE,
  polarDeg: a.polarDeg + (b.polarDeg - a.polarDeg) * EASE,
  distance: a.distance + (b.distance - a.distance) * EASE,
  target: a.target.map((v, i) => v + ((b.target[i] ?? 0) - v) * EASE) as unknown as CameraState['target'],
});

/** Pushes filled faces back a little so the outline drawn on them (VIS-009) does not flicker. */
const NO_Z_FIGHT = { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 } as const;

/** Colours of the boxes drawn inside a part: the liquid, and each lamp lit and dark. Shape differs too (VIS-003). */
const DECOR_COLORS: Readonly<Record<string, number>> = {
  'fill:true': 0x2563eb,
  'red:true': 0xef4444,
  'red:false': 0x7f1d1d,
  'amber:true': 0xf59e0b,
  'amber:false': 0x78350f,
  'green:true': 0x22c55e,
  'green:false': 0x14532d,
  'jaw:true': 0xe5e7eb,
};

/**
 * The light of the scene (PL-02): the intensities with the room the machines reflect and without it (the low level), so that the levels
 * of one display mode are about as bright. Where the one key light stands is up to the opening view (`sunDirection`).
 */
const LIGHTS = {
  flat: { hemi: Math.PI, sun: 0, sky: 0xffffff, ground: 0xffffff },
  light: {
    environment: { hemi: 0.1, sun: 2.2, sky: 0xffffff, ground: 0x8a8f98, environment: 0.6 },
    plain: { hemi: 1.5, sun: 1.9, sky: 0xffffff, ground: 0x7d828a },
  },
  dark: {
    environment: { hemi: 0.1, sun: 1, sky: 0xdfe8ff, ground: 0x596070, environment: 0.3 },
    plain: { hemi: 0.95, sun: 0.95, sky: 0xdfe8ff, ground: 0x596070 },
  },
} as const;
/** Where the haze starts and ends, in metres from the camera, until the hall is placed (surroundings.ts). */
const FOG = { near: 18, far: 70 } as const;
/** How soft the edge of a shadow is, in metres, and the least size of a texel of its map. */
const SHADOW = { edge: 0.03, texel: 0.005 } as const;

function gpuOf(gl: WebGL2RenderingContext): GpuProbe {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const rendererString = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return { webgl2: true, rendererString, maxTextureSize: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) };
}

function probeGpu(): GpuProbe | null {
  if (typeof document === 'undefined') return null;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { webgl2: false, rendererString: '', maxTextureSize: 0 };
    const found = gpuOf(gl);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return found;
  } catch {
    return { webgl2: false, rendererString: '', maxTextureSize: 0 };
  }
}

/** The mean linear colour of an image (its base colour), so a tint can aim at a colour whatever the texture's own colour is. */
function meanColour(image: unknown, out: THREE_NS.Color): void {
  if (typeof document === 'undefined' || !image) return;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.drawImage(image as CanvasImageSource, 0, 0, 32, 32);
  const data = context.getImageData(0, 0, 32, 32).data;
  const linear = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  let [r, g, b] = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) {
    r += linear(data[i]!);
    g += linear(data[i + 1]!);
    b += linear(data[i + 2]!);
  }
  const n = data.length / 4;
  out.setRGB(r / n, g / n, b / n);
}

/**
 * Gives a material its maps. Three compiles a map into the shader only when the material is updated, and the maps of a set load in
 * any order: each one that comes or goes asks for the update, or the last to load (a roughness) would be missing from the picture.
 */
export function setMaps(m: THREE_NS.MeshStandardMaterial, maps: Partial<Record<MapName, THREE_NS.Texture>> | null): void {
  const next = {
    map: maps?.basecolor ?? null,
    normalMap: maps?.normal ?? null,
    roughnessMap: maps?.roughness ?? null,
    metalnessMap: maps?.metalness ?? null,
  };
  if ((Object.keys(next) as (keyof typeof next)[]).some((key) => next[key] !== m[key])) m.needsUpdate = true;
  Object.assign(m, next);
}

interface TextureSet {
  /** The maps whose image has loaded; a map that failed to load is left out, so the surface falls back to its plain colour. */
  maps: Partial<Record<MapName, THREE_NS.Texture>>;
  /** Mean linear colour of the base colour map; white until it has loaded. */
  mean: THREE_NS.Color;
  loaded: boolean;
}

interface ItemLayer {
  skin: ReturnType<typeof itemSkin>;
  material: THREE_NS.MeshStandardMaterial;
  geometry: THREE_NS.BufferGeometry;
  mesh: THREE_NS.InstancedMesh;
  capacity: number;
  items: BodyPose[];
  outline?: THREE_NS.InstancedMesh;
}

interface PartEntry {
  object: THREE_NS.Object3D;
  /** The shape key of a single-shape part, or 'model' for a composed one. */
  key: string;
  decor: Map<string, THREE_NS.Mesh>;
  pieces: Map<string, THREE_NS.Mesh>;
}

interface RoleMaterial {
  material: THREE_NS.MeshStandardMaterial;
  role: Role;
  part: string;
  /** The belt whose band this material draws: its maps are its own, so they scroll with that belt. */
  owner?: string;
}

/**
 * Builds the renderer on `canvas`. Never throws for a missing GPU: it returns `{ unavailable }` so the core, the session and grading
 * keep running (VIS-006). `three` is injected so this module has no static runtime dependency on it; `loadRenderer` imports it lazily.
 */
export function createRenderer(
  canvas: HTMLCanvasElement,
  scene: PlantSceneFile,
  options: RendererOptions,
  THREE: Three,
  addons: RendererAddons = {},
): PlantRenderer | RendererUnavailable {
  const probe = options.quality ? null : probeGpu();
  if (probe && !probe.webgl2) return { unavailable: 'WebGL 2 is not available', cause: 'noWebgl2' };
  const unmeasured = (gpu: GpuProbe): QualityLevel => (chooseInitialQuality(gpu) === 'low' ? 'low' : 'medium');
  let quality: QualityLevel = options.quality ?? (probe ? (options.initialQuality ?? unmeasured)(probe) : 'medium');

  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', { antialias: qualitySettings(quality).antialias, powerPreference: 'high-performance' });
  } catch {
    gl = null;
  }
  if (!gl) return { unavailable: 'WebGL 2 is not available', cause: 'noWebgl2' };

  let renderer: THREE_NS.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, context: gl });
  } catch (error) {
    const detail = errorText(error);
    return { unavailable: `The graphics context could not be created: ${detail}`, cause: 'noContext', detail };
  }

  let palette: Palette = paletteFor({ mode: 'light', reducedMotion: false });
  let look: Look = lookFor(quality, palette.mode);
  const world = new THREE.Scene();
  world.background = new THREE.Color(palette.floor);
  world.fog = new THREE.Fog(palette.floor, FOG.near, FOG.far);
  const camera = new THREE.PerspectiveCamera(FOV_DEG, 16 / 9, 0.1, 1000);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x9ca3af, 1.1);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(6, 12, 8);
  world.add(hemi, sun);
  // Drawn first and never in the depth buffer, which cannot tell it from what lies a hair over it. What a part has under it, as a stop
  // that a person sets too low, is hidden by a plane that is not seen, 30 mm down: clear of all that lies on the floor, from anywhere.
  const floorGeometry = new THREE.PlaneGeometry(200, 200);
  const floorMaterial = new THREE.MeshStandardMaterial({ color: palette.floor, roughness: 0.9 });
  floorMaterial.name = 'floor';
  floorMaterial.depthWrite = false;
  const floor = new THREE.Mesh(floorGeometry, floorMaterial);
  floor.renderOrder = -10;
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const groundMaterial = new THREE.MeshBasicMaterial();
  groundMaterial.colorWrite = false;
  groundMaterial.depthWrite = true;
  const ground = new THREE.Mesh(floorGeometry, groundMaterial);
  ground.renderOrder = -9;
  ground.position.z = -0.03;
  floor.add(ground);
  world.add(floor);
  const surroundings = addons.surroundings?.(THREE, renderer, world, floor);
  const batches = addons.batches?.(THREE, world);

  // Textures (VIS-015): one set per surface, loaded the first time a textured look needs it; each map scales in metres.
  const textureSets = new Map<Skin, TextureSet>();
  const pending = new Set<Promise<void>>();
  const uvReady = new WeakSet<THREE_NS.BufferGeometry>();
  const withUv = (g: THREE_NS.BufferGeometry): void => {
    if (uvReady.has(g)) return;
    projectUv(THREE, g);
    uvReady.add(g);
  };
  const maxAnisotropy = (): number => Math.min(look.anisotropy, renderer.capabilities?.getMaxAnisotropy?.() ?? 1);
  const textureSet = (skin: Skin): TextureSet | null => {
    const existing = textureSets.get(skin);
    if (existing) return existing;
    if (!textureUrl(skin, 'basecolor')) return null;
    const set: TextureSet = { maps: {}, mean: new THREE.Color(1, 1, 1), loaded: false };
    const loader = new THREE.TextureLoader();
    for (const name of MAP_NAMES) {
      const url = textureUrl(skin, name);
      if (!url) continue;
      const loaded = new Promise<void>((resolve) => {
        const done = (texture?: THREE_NS.Texture): void => {
          if (texture) set.maps[name] = texture;
          if (texture && name === 'basecolor') {
            meanColour(texture.image, set.mean);
            set.loaded = true;
          }
          if (!disposed) {
            paintAll();
            dirty = true;
          }
          resolve();
        };
        const texture = loader.load(url, done, undefined, () => done());
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        // Texture coordinates are metres (projectUv), the floor's included: one tile per TILE_M metres.
        texture.repeat.set(1 / TILE_M[skin], 1 / TILE_M[skin]);
        if (name === 'basecolor') texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = maxAnisotropy();
      });
      pending.add(loaded);
      void loaded.then(() => pending.delete(loaded));
    }
    textureSets.set(skin, set);
    return set;
  };
  /** The colour that, multiplied by the texture, gives `hex` on average. */
  const tinted = (hex: number, set: TextureSet | null): THREE_NS.Color => {
    const c = new THREE.Color(hex);
    if (!set) return c;
    return c.setRGB(c.r / Math.max(set.mean.r, 0.01), c.g / Math.max(set.mean.g, 0.01), c.b / Math.max(set.mean.b, 0.01));
  };
  // A belt's band scrolls its own copies of the rubber maps (a copy shares the image, not the offset).
  const bandMaps = new Map<string, Partial<Record<MapName, THREE_NS.Texture>>>();
  const bandMapsOf = (owner: string, set: TextureSet): Partial<Record<MapName, THREE_NS.Texture>> => {
    const maps = bandMaps.get(owner) ?? {};
    bandMaps.set(owner, maps);
    for (const [name, texture] of Object.entries(set.maps) as [MapName, THREE_NS.Texture][])
      if (!maps[name]) {
        const copy = texture.clone();
        copy.needsUpdate = true;
        maps[name] = copy;
      }
    return maps;
  };

  // Items: one instanced mesh per surface (cartons, boards, plastic workpieces, metal), each scaled per item.
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const makeLayer = (skin: ItemLayer['skin']): ItemLayer => {
    const material = new THREE.MeshStandardMaterial({
      roughness: skin === 'cardboard' || skin === 'carton' ? 0.85 : skin === 'metal' ? 0.35 : 0.45,
      ...NO_Z_FIGHT,
    });
    // Cartons and workpieces have a shape of their own, whose shades multiply the colour of the item.
    const made = skin === 'cardboard' || !THREE.BufferGeometry ? null : skin === 'carton' ? cartonMesh() : workpieceMesh(skin);
    material.vertexColors = made !== null;
    material.normalScale?.set(0.35, 0.35);
    material.name = `item:${skin}`;
    // A unit box whose faces each hold one tile of the texture, rounded when the add-on is there.
    const geometry =
      made !== null ? goodsGeometry(THREE, made) : addons.RoundedBoxGeometry ? new addons.RoundedBoxGeometry(1, 1, 1, 2, 0.04) : unitBox;
    const mesh = new THREE.InstancedMesh(geometry, material, 64);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = 0;
    world.add(mesh);
    return { skin, material, geometry, mesh, capacity: 64, items: [] };
  };
  const layers: ItemLayer[] = [makeLayer('carton'), makeLayer('cardboard'), makeLayer('plastic'), makeLayer('metal')];
  const cardboard = layers[1]!;
  // The four wall bars of every crate (an item drawn open, VIS-003): cardboard, matrices from `crateWallMatrices`.
  let wallCapacity = 16;
  let walls = new THREE.InstancedMesh(unitBox, cardboard.material, wallCapacity);
  walls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  walls.frustumCulled = false;
  walls.castShadow = true;
  walls.count = 0;
  world.add(walls);
  let wallOutline: THREE_NS.InstancedMesh | undefined;
  let crates: BodyPose[] = [];
  // A pallet is eight more bars of the same mesh (five deck boards, three runners), after the crates' walls; after all pallets, the heads
  // of their nails.
  let pallets: BodyPose[] = [];

  const partEntries = new Map<string, PartEntry>();
  const decorMaterials = new Map<string, THREE_NS.MeshStandardMaterial>();
  const decorMaterial = (d: Decor): THREE_NS.MeshStandardMaterial => {
    const key = `${d.tone}:${d.lit}`;
    let m = decorMaterials.get(key);
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color: DECOR_COLORS[key] ?? 0x9ca3af, roughness: 0.5 });
      decorMaterials.set(key, m);
    }
    return m;
  };
  const partMaterials = new Map<string, THREE_NS.MeshStandardMaterial>();
  const geometries = new Map<string, THREE_NS.BufferGeometry>();
  const geometryFor = (spec: ShapeSpec, key: string): THREE_NS.BufferGeometry => {
    let g = geometries.get(key);
    if (!g) {
      g = buildGeometry(THREE, spec);
      geometries.set(key, g);
    }
    return g;
  };
  const pieceGeometries = new Map<string, THREE_NS.BufferGeometry>();
  const pieceGeometryFor = (shape: PieceShape, key: string): THREE_NS.BufferGeometry => {
    let g = pieceGeometries.get(key);
    if (!g) {
      g = pieceGeometry(THREE, addons, shape);
      pieceGeometries.set(key, g);
    }
    return g;
  };
  /**
   * A piece whose size follows an axis (a gantry slide, a fork, a rod) has a new shape at every position, so a cache that only
   * adds would grow with the steps. After each snapshot the entries no mesh holds any more are disposed; the cache then holds at
   * most one geometry per mesh, and the picture is the same, as every shape is still built as before.
   */
  const evictUnused = <T extends { dispose(): void }>(cache: Map<string, T>, inUse: ReadonlySet<string>): void => {
    for (const [key, g] of cache)
      if (!inUse.has(key)) {
        g.dispose();
        cache.delete(key);
      }
  };
  const evictGeometries = (): void => {
    const shapes = new Set<string>();
    const pieces = new Set<string>();
    for (const entry of partEntries.values())
      if (entry.key === 'model') for (const mesh of entry.pieces.values()) pieces.add((mesh.userData as { key: string }).key);
      else shapes.add(entry.key);
    evictUnused(geometries, shapes);
    evictUnused(pieceGeometries, pieces);
  };
  const glass = (part: string) => part === 'tank' || part === 'machining-centre';
  const paintPart = (part: string, m: THREE_NS.MeshStandardMaterial): void => {
    const set = look.textures && !glass(part) ? textureSet('painted-steel') : null;
    m.color.copy(tinted(partColour(part, palette), set));
    m.metalness = look.environment ? 0.15 : 0;
    m.roughness = 0.6;
    setMaps(m, set?.maps ?? null);
  };
  const materialFor = (part: string): THREE_NS.MeshStandardMaterial => {
    let m = partMaterials.get(part);
    if (!m) {
      const see = glass(part) ? { transparent: true, opacity: 0.3, depthWrite: false } : {};
      m = new THREE.MeshStandardMaterial({ color: partColour(part, palette), roughness: 0.6, ...NO_Z_FIGHT, ...see });
      m.name = `part:${part}`;
      paintPart(part, m);
      partMaterials.set(part, m);
    }
    return m;
  };
  const roleMaterials = new Map<string, RoleMaterial>();
  const paintRole = (entry: RoleMaterial): void => {
    const rl = roleLook(entry.role, entry.part, palette);
    const m = entry.material;
    m.roughness = rl.roughness;
    m.metalness = look.environment ? rl.metalness : 0;
    if (m.transparent !== rl.opacity < 1) m.needsUpdate = true;
    m.transparent = rl.opacity < 1;
    m.opacity = rl.opacity;
    m.depthWrite = rl.opacity >= 1;
    if (rl.glow) {
      m.color.set(0x000000);
      m.emissive.set(rl.colour);
      setMaps(m, null);
      return;
    }
    m.emissive.set(0x000000);
    m.normalScale?.set(rl.relief, rl.relief);
    const set = look.textures && rl.skin ? textureSet(rl.skin) : null;
    m.color.copy(tinted(rl.colour, set));
    setMaps(m, set && entry.owner && set.loaded ? bandMapsOf(entry.owner, set) : (set?.maps ?? null));
  };
  /** `recessDark`: the material draws the vertex colours of a slotted profile (`shadeRecesses`); a piece without them uses another. */
  const roleMaterial = (role: Role, part: string, owner?: string, recessDark = false): THREE_NS.MeshStandardMaterial => {
    const name = owner ? `${role}:${part}:${owner}` : `${role}:${part}`;
    const key = recessDark ? `${name}:recess` : name;
    let entry = roleMaterials.get(key);
    if (!entry) {
      const material = new THREE.MeshStandardMaterial({ roughness: 0.6, ...NO_Z_FIGHT });
      material.name = name;
      material.vertexColors = recessDark;
      entry = { material, role, part, ...(owner ? { owner } : {}) };
      paintRole(entry);
      roleMaterials.set(key, entry);
    }
    return entry.material;
  };

  let camState: CameraState =
    options.viewpoint?.camera ?? firstViewCamera(scene.cameras[0] ?? { name: 'default', position: [6, 6, 8], target: [0, 0, 0] });
  let goal: CameraState | null = null; // a preset the camera is still easing toward
  // The first view and a resize show the whole scene (VIS-002) until a person moves the camera or chooses another named preset.
  let sceneBounds: Bounds | null = null;
  /** The parts at rest: what a part draws because of its neighbours is worked out from them, once, and never from the moment. */
  let atRest: readonly PartView[] = [];
  /** The corners of what the scene drew when it opened: the view is fitted to them. */
  let scenePoints: Vec3[] = [];
  let autoFit = options.viewpoint?.fitted ?? true;
  let animate = true;
  // Outlines (VIS-009): built lazily, only while the palette has an outline colour.
  let lineMaterial: THREE_NS.LineBasicMaterial | undefined;
  let wireMaterial: THREE_NS.MeshBasicMaterial | undefined;
  const edges = new Map<string, THREE_NS.BufferGeometry>();
  const outlined = new Map<THREE_NS.Mesh, { line: THREE_NS.LineSegments; key: string }>();
  // How far the band of each belt has travelled (VIS-016), driven by the plant's own clock so a paused plant stands still.
  const travel = new Map<string, number>();
  let lastTimeMs: number | null = null;
  let highlightId: string | null = null;
  let highlight: THREE_NS.Box3Helper | undefined;

  const itemTexture = (skin: ItemLayer['skin']): TextureSet | null =>
    skin === 'metal' ? null : textureSet(skin === 'carton' ? 'cardboard' : skin);
  const paintItems = (): void => {
    for (const layer of layers) {
      const set = look.textures ? itemTexture(layer.skin) : null;
      const toneOf = (item: BodyPose) => (layer.skin === 'carton' ? palette.carton : itemToneOf(item, palette));
      layer.items.forEach((item, i) => layer.mesh.setColorAt(i, tinted(toneOf(item), set)));
      if (layer.mesh.instanceColor) layer.mesh.instanceColor.needsUpdate = true;
    }
    // The crate's walls take the crate's own tone.
    const set = look.textures ? textureSet('cardboard') : null;
    let w = 0;
    for (const crate of crates) {
      const tone = tinted(itemToneOf(crate, palette), set);
      for (let k = 0; k < 4; k++) walls.setColorAt(w++, tone);
    }
    for (const pallet of pallets) {
      const tone = tinted(itemToneOf(pallet, palette), set);
      for (let k = 0; k < 8; k++) walls.setColorAt(w++, tone);
    }
    const iron = tinted(NAIL_COLOUR, set);
    for (let k = 0; k < pallets.length * NAILS; k++) walls.setColorAt(w++, iron);
    if (walls.instanceColor) walls.instanceColor.needsUpdate = true;
  };
  /** Sealed concrete (hallLook), its finish given by the surroundings; in high contrast the plain floor of the palette. */
  const paintFloor = (): void => {
    const h = hallLook(palette);
    if (h && look.textures) withUv(floorGeometry);
    floorMaterial.color.set(h?.floor ?? palette.floor);
    floorMaterial.roughness = h && look.environment ? h.roughness : 0.9;
    floorMaterial.envMapIntensity = look.reflection ? 0.55 : 0.8; // what it mirrors is not counted twice
  };
  /** Colours, surfaces and maps of everything drawn, for the current palette and look. */
  const paintAll = (): void => {
    if (look.textures) {
      pieceGeometries.forEach(withUv);
      geometries.forEach(withUv);
    }
    paintFloor();
    partMaterials.forEach((m, part) => paintPart(part, m));
    roleMaterials.forEach(paintRole);
    for (const layer of layers) {
      setMaps(layer.material, look.textures ? (itemTexture(layer.skin)?.maps ?? null) : null);
      // Bare metal shines under the environment; a flat or low look keeps the plain tone.
      if (layer.skin === 'metal') layer.material.metalness = look.environment ? 0.8 : 0;
    }
    paintItems();
  };

  let width = canvas.width || 1280;
  let height = canvas.height || 720;
  const fitted = (from: CameraState): CameraState => (sceneBounds ? fitCamera(from, scenePoints, width / height) : from);
  /** The view the scene opens with (PL-05), once what it draws is known. */
  let opening: CameraState | null = null;
  let eye: Vec3 | undefined;
  const placeSurroundings = (): void => {
    if (sceneBounds) surroundings?.fit(sceneBounds, fitted(opening ?? camState).distance);
  };
  let dirty = true;
  let disposed = false;
  let paused = false;
  let raf = 0;
  let stats = createFrameStats();
  const listeners = new Set<(event: ContextEvent) => void>();

  /** The key light stands where the opening view asks for it, and its shadow covers the scene's bounds. */
  const fitShadow = (): void => {
    if (!sceneBounds) return;
    const c = [0, 1, 2].map((i) => (sceneBounds!.min[i]! + sceneBounds!.max[i]!) / 2) as [number, number, number];
    const r = Math.max(1, Math.hypot(...[0, 1, 2].map((i) => sceneBounds!.max[i]! - sceneBounds!.min[i]!)) / 2);
    const from = sunDirection(opening ?? camState, sceneBounds);
    sun.position.set(c[0] + from[0] * r * 2, c[1] + from[1] * r * 2, c[2] + from[2] * r * 2);
    sun.target.position.set(...c);
    if (!sun.target.parent) world.add(sun.target);
    if (!look.shadows) return;
    const cam = sun.shadow.camera;
    [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far] = [-r, r, r, -r, 0.1, r * 6];
    cam.updateProjectionMatrix();
    // A small scene gets a smaller map: a texel finer than the edge is soft would only make the edge hard.
    const size = Math.max(512, Math.min(look.shadowMapSize, 2 ** Math.ceil(Math.log2((2 * r) / SHADOW.texel))));
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    sun.shadow.radius = Math.max(1.5, SHADOW.edge / ((2 * r) / size));
  };

  /** Raised by whatever changes how every part is drawn: the look, and the marks on what runs. */
  let lookNow = 0;
  /** The parts of the last snapshot that are drawn as parts, and the look they were drawn with. */
  let latest: { views: readonly PartView[]; snapshot: PlantSnapshot; look: number } | undefined;
  /** Lights, tone mapping, colour space, shadows, environment and maps for the quality level and display mode (VIS-015). */
  const applyLook = (): void => {
    lookNow++;
    look = lookFor(quality, palette.mode);
    renderer.toneMapping = look.toneMapping === 'filmic' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = 1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = look.shadows;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    sun.castShadow = look.shadows;
    if (look.shadows) {
      sun.shadow.mapSize.set(look.shadowMapSize, look.shadowMapSize);
      sun.shadow.bias = -0.0004;
      sun.shadow.normalBias = 0.02;
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      fitShadow();
    }
    const mode = LIGHTS[palette.mode === 'dark' ? 'dark' : 'light'];
    const lights = look.flat ? LIGHTS.flat : look.environment ? mode.environment : mode.plain;
    hemi.color.set(lights.sky);
    hemi.groundColor.set(lights.ground);
    hemi.intensity = lights.hemi;
    sun.intensity = lights.sun;
    world.environment = (look.environment && surroundings?.environment()) || null;
    world.environmentIntensity = 'environment' in lights ? lights.environment : 1;
    // The hall is lost in a light haze (PL-04); high contrast has one plain colour.
    const haze = hallLook(palette)?.haze ?? palette.floor;
    world.background = new THREE.Color(haze);
    world.fog?.color.set(haze);
    surroundings?.applyLook(look, palette);
    for (const maps of [...[...textureSets.values()].map((set) => set.maps), ...bandMaps.values()])
      for (const texture of Object.values(maps))
        if (texture && texture.anisotropy !== maxAnisotropy()) {
          texture.anisotropy = maxAnisotropy();
          texture.needsUpdate = true;
        }
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, look.pixelRatioCap));
    renderer.setSize(width, height, false);
    paintAll();
    batches?.refresh();
    const recompile = (m: THREE_NS.Material) => {
      m.needsUpdate = true;
    };
    recompile(floorMaterial);
    layers.forEach((l) => recompile(l.material));
    partMaterials.forEach(recompile);
    roleMaterials.forEach((e) => recompile(e.material));
    decorMaterials.forEach(recompile);
    dirty = true;
  };
  applyLook();

  const stopWatching = watchContext(
    canvas,
    (event) => {
      paused = event === 'lost' || event === 'unavailable';
      if (event === 'restored' && surroundings) {
        // The room the machines reflect lived in the lost context: make it again.
        surroundings.restore();
        applyLook();
      }
      dirty = true;
      listeners.forEach((l) => l(event));
    },
    options.restoreTimeoutMs,
  );

  const placeCamera = (): void => {
    aimCamera(camera, camState, width, height);
  };
  const draw = (): void => {
    dirty = false;
    if (goal) {
      camState = animate && !near(camState, goal) ? easeToward(camState, goal) : goal;
      if (camState === goal) goal = null;
      else dirty = true;
    }
    // A look that changed while the plant stands still shows at once: no snapshot comes to draw the parts again.
    if (latest && latest.look !== lookNow) {
      latest.look = lookNow;
      for (const view of latest.views) drawPart(view, latest.snapshot);
      applyOutlines();
    }
    placeCamera();
    batches?.build();
    surroundings?.prepare(camera, camState.distance, width, height);
    // The shadows are those of the reflection just drawn, if there is one: they are cast once a frame.
    const shadows = renderer.shadowMap;
    if (look.reflection && surroundings) shadows.autoUpdate = false;
    renderer.render(world, camera);
    shadows.autoUpdate = true;
  };
  const frame = (now: number): void => {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    if (paused || !dirty) return;
    draw();
    stats.frame(now);
  };
  raf = requestAnimationFrame(frame);

  /** The meshes of a part that high contrast outlines (VIS-009): every piece of a composed sensor, the single shape of the others. */
  const outlineTargets = (): Array<{ mesh: THREE_NS.Mesh; key: string; geometry: () => THREE_NS.BufferGeometry }> => {
    const out: Array<{ mesh: THREE_NS.Mesh; key: string; geometry: () => THREE_NS.BufferGeometry }> = [];
    for (const entry of partEntries.values()) {
      const part = (entry.object.userData as { part?: string }).part;
      if (!part || !OUTLINED_PARTS.has(part)) continue;
      if (entry.key === 'model')
        for (const mesh of entry.pieces.values()) {
          const { shape, slot } = mesh.userData as { shape: PieceShape; slot: string };
          // An outline as thick as its strokes would hide a name, and fill the digits of a readout.
          if (shape.kind === 'text' || /^(digit|point|code)-/.test(slot)) continue;
          const key = `piece:${JSON.stringify(shape)}`;
          out.push({ mesh, key, geometry: () => new THREE.EdgesGeometry(pieceGeometry(THREE, addons, shape, true), 30) });
        }
      else {
        const mesh = entry.object as THREE_NS.Mesh;
        out.push({ mesh, key: entry.key, geometry: () => new THREE.EdgesGeometry(mesh.geometry) });
      }
    }
    return out;
  };

  /** Sensors and blades get edge lines; items get a wireframe pass that shares the item matrices (one extra draw call per layer). */
  const applyOutlines = (): void => {
    const colour = palette.outline;
    batches?.open(colour !== null);
    if (colour === null) {
      for (const [mesh, o] of outlined) mesh.remove(o.line);
      outlined.clear();
      for (const layer of layers) {
        if (layer.outline) world.remove(layer.outline);
        delete layer.outline;
      }
      if (wallOutline) world.remove(wallOutline);
      wallOutline = undefined;
      return;
    }
    lineMaterial ??= new THREE.LineBasicMaterial({ color: colour });
    wireMaterial ??= new THREE.MeshBasicMaterial({ color: colour, wireframe: true });
    lineMaterial.color.set(colour);
    wireMaterial.color.set(colour);
    const targets = outlineTargets();
    const keep = new Set(targets.map((t) => t.mesh));
    for (const [mesh, o] of outlined)
      if (!keep.has(mesh)) {
        mesh.remove(o.line);
        outlined.delete(mesh);
      }
    for (const target of targets) {
      const current = outlined.get(target.mesh);
      if (current?.key === target.key) continue;
      if (current) target.mesh.remove(current.line);
      let g = edges.get(target.key);
      if (!g) {
        g = target.geometry();
        edges.set(target.key, g);
      }
      const line = new THREE.LineSegments(g, lineMaterial);
      target.mesh.add(line);
      outlined.set(target.mesh, { line, key: target.key });
    }
    evictUnused(edges, new Set([...outlined.values()].map((o) => o.key)));
    for (const layer of layers) {
      if (!layer.outline && layer.mesh.count > 0) {
        layer.outline = new THREE.InstancedMesh(unitBox, wireMaterial, layer.capacity);
        layer.outline.instanceMatrix = layer.mesh.instanceMatrix;
        layer.outline.frustumCulled = false;
        world.add(layer.outline);
      }
      if (layer.outline) layer.outline.count = layer.mesh.count;
    }
    if (!wallOutline && walls.count > 0) {
      wallOutline = new THREE.InstancedMesh(unitBox, wireMaterial, wallCapacity);
      wallOutline.instanceMatrix = walls.instanceMatrix;
      wallOutline.frustumCulled = false;
      world.add(wallOutline);
    }
    if (wallOutline) wallOutline.count = walls.count;
  };

  const growLayer = (layer: ItemLayer, needed: number): void => {
    while (layer.capacity < needed) layer.capacity *= 2;
    world.remove(layer.mesh);
    if (layer.outline) world.remove(layer.outline);
    delete layer.outline; // applyOutlines rebuilds it on the new buffer
    layer.mesh.dispose();
    layer.mesh = new THREE.InstancedMesh(layer.geometry, layer.material, layer.capacity);
    layer.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    layer.mesh.frustumCulled = false;
    layer.mesh.castShadow = true;
    layer.mesh.receiveShadow = true;
    world.add(layer.mesh);
  };

  const growWalls = (needed: number): void => {
    while (wallCapacity < needed) wallCapacity *= 2;
    world.remove(walls);
    if (wallOutline) world.remove(wallOutline);
    wallOutline = undefined;
    walls.dispose();
    walls = new THREE.InstancedMesh(unitBox, cardboard.material, wallCapacity);
    walls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    walls.frustumCulled = false;
    walls.castShadow = true;
    world.add(walls);
  };

  const loose = new WeakSet<THREE_NS.Mesh>();
  const lastPiece = new WeakMap<THREE_NS.Mesh, Piece>();
  /** Where each piece that has never moved was first seen: one that only changes its look (a lamp) is merged again with its new kind. */
  const firstPlace = new WeakMap<THREE_NS.Mesh, Place>();

  /** What stands low enough over the floor to darken it (floor.ts). */
  const footprints = (): Footprint[] => {
    const out: Footprint[] = [];
    const v = new THREE.Vector3();
    for (const entry of partEntries.values()) {
      entry.object.updateMatrixWorld(true);
      for (const mesh of entry.pieces.values()) {
        const p = lastPiece.get(mesh);
        if (!p?.visible || !mesh.castShadow) continue;
        out.push(
          ...printsOf(p, (at) =>
            v
              .set(...at)
              .applyMatrix4(mesh.matrixWorld)
              .toArray(),
          ),
        );
      }
    }
    return out;
  };

  const removeEntry = (id: string): void => {
    const entry = partEntries.get(id);
    if (!entry) return;
    for (const mesh of entry.pieces.values()) batches?.release(mesh);
    world.remove(entry.object);
    partEntries.delete(id);
    drawn.delete(id);
  };

  /** A part drawn as its single shape (the kinds that have no composed model yet), with the boxes drawn inside it. */
  const drawShape = (view: PartView): void => {
    const spec = partShape(view);
    const key = JSON.stringify(spec);
    let entry = partEntries.get(view.id);
    if (entry?.key === 'model') removeEntry(view.id);
    entry = partEntries.get(view.id);
    if (!entry) {
      const mesh = new THREE.Mesh(geometryFor(spec, key), materialFor(view.part));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { part: view.part, id: view.id };
      if (look.textures) withUv(mesh.geometry);
      world.add(mesh);
      entry = { object: mesh, key, decor: new Map(), pieces: new Map() };
      partEntries.set(view.id, entry);
    } else if (entry.key !== key) {
      (entry.object as THREE_NS.Mesh).geometry = geometryFor(spec, key);
      if (look.textures) withUv((entry.object as THREE_NS.Mesh).geometry);
      entry.key = key;
    }
    entry.object.position.set(...view.pose.p);
    entry.object.quaternion.set(...view.pose.q);
    // Boxes inside the part (the tank's liquid, the stack light's lamps): created once, then only moved and recoloured.
    for (const d of partDecor(view)) {
      let box = entry.decor.get(d.slot);
      if (!box) {
        box = new THREE.Mesh(unitBox, decorMaterial(d));
        entry.object.add(box);
        entry.decor.set(d.slot, box);
      }
      box.material = decorMaterial(d);
      box.visible = d.size[1] > 0;
      box.scale.set(...d.size);
      box.position.set(...d.centre);
    }
  };

  /** A part drawn as its composed model (VIS-014): one mesh per piece, moved, shown or hidden as the state changes (VIS-016). */
  const drawModel = (view: PartView, pieces: readonly Piece[], all: boolean): void => {
    let entry = partEntries.get(view.id);
    if (entry && entry.key !== 'model') removeEntry(view.id);
    entry = partEntries.get(view.id);
    const isNew = !entry;
    if (!entry) {
      const group = new THREE.Group();
      group.userData = { part: view.part, id: view.id };
      world.add(group);
      entry = { object: group, key: 'model', decor: new Map(), pieces: new Map() };
      partEntries.set(view.id, entry);
    }
    entry.object.position.set(...view.pose.p);
    entry.object.quaternion.set(...view.pose.q);
    const shown = new Set<string>();
    for (const piece of pieces) {
      shown.add(piece.slot);
      const there = entry.pieces.get(piece.slot);
      if (!all && there && lastPiece.get(there) === piece) continue; // the very piece that is there
      const key = JSON.stringify(piece.shape);
      const recessDark = piece.shape.kind === 'extrusion' && piece.shape.recessDark === true;
      const material = roleMaterial(
        piece.role,
        view.part,
        piece.role === 'band' || piece.role === 'bandRun' ? view.id : undefined,
        recessDark,
      );
      let mesh = entry.pieces.get(piece.slot);
      const before = mesh && lastPiece.get(mesh);
      let changed = !isNew && (!before || before.visible !== piece.visible || (mesh!.userData as { key: string }).key !== key);
      if (!mesh) {
        mesh = new THREE.Mesh(pieceGeometryFor(piece.shape, key), material);
        entry.object.add(mesh);
        entry.pieces.set(piece.slot, mesh);
      } else if ((mesh.userData as { key?: string }).key !== key) mesh.geometry = pieceGeometryFor(piece.shape, key);
      if (look.textures) withUv(mesh.geometry);
      mesh.userData = { slot: piece.slot, key, shape: piece.shape };
      mesh.material = material;
      mesh.position.set(...piece.at);
      // In three the Euler angles and the quaternion are one rotation, so each branch leaves no trace of the other.
      if (piece.q) mesh.quaternion.set(...piece.q);
      else {
        mesh.rotation.x = 0;
        mesh.rotation.y = piece.yaw;
        mesh.rotation.z = 0;
      }
      mesh.visible = piece.visible;
      mesh.castShadow = roleLook(piece.role, view.part, palette).castShadow;
      mesh.receiveShadow = true;
      lastPiece.set(mesh, piece);
      if (!loose.has(mesh)) {
        const place = placeOf(view.pose, piece);
        const first = firstPlace.get(mesh);
        if (!first) firstPlace.set(mesh, place);
        else changed ||= !samePlace(first, place);
      }
      // What has moved, or is seen through, draws by itself; the rest is merged with others of its material (batches.ts).
      if (changed) loose.add(mesh);
      if (loose.has(mesh) || !piece.visible || material.transparent) batches?.release(mesh);
      else batches?.hold(mesh, material, mesh.castShadow);
    }
    for (const [slot, mesh] of entry.pieces)
      if (!shown.has(slot)) {
        mesh.visible = false;
        batches?.release(mesh);
      }
    // The band's own maps scroll with it: the texture moves as far as the band has travelled.
    const band = bandMaps.get(view.id);
    if (band)
      for (const texture of Object.values(band)) if (texture) texture.offset.x = -(travel.get(view.id) ?? 0) / TILE_M['rubber-belt'];
  };

  /** What each part was drawn from last. Most of a scene is the same from one step of the plant to the next, and is not looked at again. */
  interface Drawn {
    view: PartView;
    context: ModelContext;
    travel: number;
    spot: number | null;
    look: number;
  }
  const drawn = new Map<string, Drawn>();
  const same = (a: Readonly<Record<string, unknown>>, b: Readonly<Record<string, unknown>>): boolean => {
    if (a === b) return true;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => Object.is(a[key], b[key]));
  };
  const samePose = ({ pose: a }: PartView, { pose: b }: PartView): boolean =>
    a === b || (['p', 'q', 'size'] as const).every((key) => a[key].every((v, i) => v === b[key][i]));
  const drawPart = (view: PartView, snapshot: PlantSnapshot): void => {
    const last = drawn.get(view.id);
    const travelled = travel.get(view.id) ?? 0;
    const hit = view.part === 'sensor' ? beamHit(view, snapshot.items) : null;
    const [spot, spotColour] = [hit?.at ?? null, hit?.item.colour];
    const as =
      last?.look === lookNow &&
      last.spot === spot &&
      last.context.spotColour === spotColour &&
      samePose(last.view, view) &&
      same(last.view.state, view.state) &&
      same(last.view.signals, view.signals);
    if (as && last.travel === travelled) return;
    const context = as
      ? { ...last.context, travel: travelled }
      : {
          ...contextOf(view, atRest, travelled),
          now: snapshot.parts,
          scenePart: scene.parts.find((p) => p.id === view.id) ?? null,
          eye,
          stillMarks: !animate || palette.outline !== null,
          spot,
          spotColour,
          kept: {},
        };
    drawn.set(view.id, { view, context, travel: travelled, spot, look: lookNow });
    const pieces = partModel(view, context);
    if (pieces) drawModel(view, pieces, !as);
    else drawShape(view);
  };

  /** The body of a part: its pieces that are there, without its light and the paint on it. */
  const bodyOf = ({ object, pieces }: PartEntry): THREE_NS.Object3D[] => {
    const body = [...pieces].filter(([slot, mesh]) => mesh.visible && !LIGHT.test(slot)).map(([, mesh]) => mesh);
    return body.length > 0 ? body : [object];
  };
  const placeHighlight = (): void => {
    if (highlight) {
      world.remove(highlight);
      highlight.dispose();
      highlight = undefined;
    }
    const entry = highlightId ? partEntries.get(highlightId) : undefined;
    if (!entry) return;
    entry.object.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const object of bodyOf(entry)) box.expandByObject(object);
    highlight = new THREE.Box3Helper(box, palette.outline ?? 0xf59e0b);
    world.add(highlight);
  };

  /** Returns once the GPU has done everything asked of it: a pixel cannot be read before the frame it belongs to is drawn. */
  const pixel = new Uint8Array(4);
  const waitForGpu = (): void => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);

  let ghost: THREE_NS.Mesh | undefined;
  const api: PlantRenderer = {
    webgl2: true,
    gpu: () => probe ?? gpuOf(gl),
    viewpoint: () => ({ camera: goal ?? camState, fitted: autoFit }),
    measureFrame(snapshot, frames = 1) {
      if (disposed || paused) return null;
      waitForGpu(); // an earlier frame's work is not this one's
      const from = performance.now();
      for (let i = 0; i < frames; i++) {
        api.setSnapshot(snapshot);
        draw();
      }
      waitForGpu();
      const ms = performance.now() - from;
      // A lost context answers at once and says so before its event arrives: that cost is nobody's.
      return gl.isContextLost() ? null : ms;
    },
    cameraState: () => camState,
    setGhost(position) {
      if (disposed) return;
      if (position && !ghost) {
        ghost = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color: 0x2563eb, transparent: true, opacity: 0.45 }));
        ghost.scale.set(1, 0.5, 1);
        world.add(ghost);
      }
      if (ghost) {
        ghost.visible = position !== null;
        if (position) ghost.position.set(position[0], 0.25, position[2]);
      }
      dirty = true;
    },
    setSnapshot(snapshot) {
      if (disposed) return;
      const now = typeof snapshot.timeMs === 'number' ? snapshot.timeMs : null;
      const dt = now !== null && lastTimeMs !== null ? Math.min(1, Math.max(0, (now - lastTimeMs) / 1000)) : 0;
      lastTimeMs = now;
      for (const layer of layers) layer.items = [];
      for (const item of snapshot.items)
        if (item.kind !== 'pallet') layers.find((layer) => layer.skin === itemSkin(item))!.items.push(item);
      for (const layer of layers) {
        if (layer.items.length > layer.capacity) growLayer(layer, layer.items.length);
        instanceMatrices(layer.items, layer.mesh.instanceMatrix.array as Float32Array);
        layer.mesh.count = layer.items.length;
        layer.mesh.instanceMatrix.needsUpdate = true;
      }
      crates = snapshot.items.filter((i) => i.tag === 'crate');
      pallets = snapshot.items.filter((i) => i.kind === 'pallet');
      const bars = crates.length * 4 + pallets.length * (8 + NAILS);
      if (bars > wallCapacity) growWalls(bars);
      const barMatrices = walls.instanceMatrix.array as Float32Array;
      crateWallMatrices(crates, barMatrices);
      palletPieceMatrices(pallets, barMatrices.subarray(crates.length * 64));
      palletNailMatrices(pallets, barMatrices.subarray(crates.length * 64 + pallets.length * 128));
      walls.count = bars;
      walls.instanceMatrix.needsUpdate = true;
      paintItems();

      const first = !sceneBounds;
      if (!sceneBounds) {
        const rest = rehearse(scene) ?? { ...snapshot, strokes: [], goods: 0, crates: [] };
        atRest = rest.parts;
        planScene(atRest, rest.strokes);
        sceneBounds = snapshotBounds(rest);
        scenePoints = drawnPoints(rest);
        if (sceneBounds) opening = openingView(rest, sceneBounds, width / height, scene.cameras[0]);
        if (opening) {
          const [azimuth, polar] = [opening.azimuthDeg, opening.polarDeg].map((degrees) => (degrees * Math.PI) / 180) as [number, number];
          eye = [Math.sin(azimuth), 1 / Math.tan(polar), Math.cos(azimuth)];
          showNames(atRest, eye, { at: cameraPosition(fitted(opening)), pixels: height, fovDeg: FOV_DEG });
        }
        if (autoFit) {
          camState = fitted(goal ?? (options.viewpoint ? camState : (opening ?? camState)));
          goal = null;
        }
        fitShadow();
        placeSurroundings();
      }
      const ids = [...partEntries.keys()].join();
      // A part whose item is in the snapshot too (a pallet, a fixed crate) is drawn as the item: it can move, and carries the item's
      // colour.
      const itemIds = new Set(snapshot.items.map((item) => item.id));
      const seen = new Set<string>();
      const known = snapshot.parts.filter((view) => !itemIds.has(view.id));
      for (const view of known) {
        seen.add(view.id);
        const speed = typeof view.state.speedMps === 'number' ? view.state.speedMps : 0;
        if (animate && speed !== 0 && dt > 0) travel.set(view.id, (travel.get(view.id) ?? 0) + speed * dt);
        drawPart(view, snapshot);
      }
      latest = { views: known, snapshot, look: lookNow };
      for (const id of [...partEntries.keys()]) if (!seen.has(id)) removeEntry(id);
      evictGeometries();
      if (sceneBounds && surroundings && (first || ids !== [...partEntries.keys()].join())) surroundings.shade(footprints(), sceneBounds);
      applyOutlines();
      if (highlightId) placeHighlight();
      dirty = true;
    },
    setQuality(level) {
      // ponytail: antialiasing is a context attribute and cannot change on a live canvas; it applies at creation.
      quality = level;
      stats = createFrameStats(); // the rate of the old level says nothing about the new one
      applyLook();
    },
    setCameraPreset(name) {
      const preset = scene.cameras.find((c) => c.name === name);
      if (preset) {
        // The first preset is the one the scene opens with, so it is fitted like the first view; the others keep their authored framing.
        autoFit = preset === scene.cameras[0];
        goal = autoFit ? fitted(opening ?? firstViewCamera(preset)) : cameraFromPreset(preset);
        if (!animate) camState = goal;
        dirty = true;
      }
    },
    fitScene() {
      if (disposed || !sceneBounds) return;
      autoFit = true;
      goal = fitted(goal ?? camState);
      if (!animate) camState = goal;
      dirty = true;
    },
    orbit(dx, dy) {
      goal = null;
      autoFit = false;
      camState = orbitCamera(camState, dx, dy);
      dirty = true;
    },
    pan(dx, dz) {
      goal = null;
      autoFit = false;
      camState = panCamera(camState, dx, dz);
      dirty = true;
    },
    zoom(factor) {
      goal = null;
      autoFit = false;
      camState = zoomCamera(camState, factor);
      dirty = true;
    },
    setPalette(next) {
      if (disposed) return;
      palette = next;
      applyLook();
      applyOutlines();
      if (highlightId) placeHighlight();
      dirty = true;
    },
    setCameraAnimation(enabled) {
      if (enabled !== animate) lookNow++; // still marks on what runs
      animate = enabled;
      if (!enabled && goal) camState = goal;
      if (!enabled) goal = null;
      dirty = true;
    },
    ready: () => Promise.all([...pending]).then(() => undefined),
    pick(ndc) {
      if (disposed) return null;
      placeCamera();
      camera.updateMatrixWorld();
      const raycaster = new THREE.Raycaster();
      raycaster.layers.enableAll(); // the pieces drawn merged keep their own meshes on another layer
      raycaster.setFromCamera(new THREE.Vector2(ndc[0], ndc[1]), camera);
      const shown = (o: THREE_NS.Object3D | null): boolean => !o || ((o.visible || o.name === STILL) && shown(o.parent));
      for (const hit of raycaster.intersectObjects(
        [...partEntries.values()].map((e) => e.object),
        true,
      )) {
        if (!shown(hit.object) || (hit.object as THREE_NS.LineSegments).isLineSegments) continue;
        let o: THREE_NS.Object3D | null = hit.object;
        while (o && !(o.userData as { id?: string }).id) o = o.parent;
        if (o) return (o.userData as { id: string }).id;
      }
      return null;
    },
    setHighlight(id) {
      if (disposed || id === highlightId) return;
      highlightId = id;
      placeHighlight();
      dirty = true;
    },
    boxOf(id) {
      const entry = partEntries.get(id);
      if (disposed || !entry) return null;
      placeCamera();
      camera.updateMatrixWorld();
      entry.object.updateMatrixWorld(true);
      const [x, y]: [number[], number[]] = [[], []];
      const [box, corner] = [new THREE.Box3(), new THREE.Vector3()];
      for (const object of bodyOf(entry)) {
        box.setFromObject(object);
        for (let i = 0; i < 8; i++) {
          corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
          if (corner.applyMatrix4(camera.matrixWorldInverse).z >= 0) continue; // behind the eye
          corner.applyMatrix4(camera.projectionMatrix);
          x.push((corner.x + 1) / 2);
          y.push((1 - corner.y) / 2);
        }
      }
      return x.length > 0 ? [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)] : null;
    },
    onContext(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    fps: () => stats.fps(),
    resize(w, h) {
      width = Math.max(1, Math.floor(w));
      height = Math.max(1, Math.floor(h));
      renderer.setSize(width, height, false);
      if (autoFit && sceneBounds) {
        camState = fitted(goal ?? camState);
        goal = null;
      }
      placeSurroundings();
      dirty = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      stopWatching();
      listeners.clear();
      geometries.forEach((g) => g.dispose());
      pieceGeometries.forEach((g) => g.dispose());
      edges.forEach((g) => g.dispose());
      lineMaterial?.dispose();
      wireMaterial?.dispose();
      partMaterials.forEach((m) => m.dispose());
      roleMaterials.forEach((e) => e.material.dispose());
      decorMaterials.forEach((m) => m.dispose());
      for (const set of textureSets.values()) for (const texture of Object.values(set.maps)) texture?.dispose();
      for (const maps of bandMaps.values()) for (const texture of Object.values(maps)) texture?.dispose();
      surroundings?.dispose();
      batches?.dispose();
      highlight?.dispose();
      (ghost?.material as THREE_NS.Material | undefined)?.dispose();
      floorGeometry.dispose();
      floorMaterial.dispose();
      groundMaterial.dispose();
      for (const layer of layers) {
        layer.mesh.dispose();
        layer.material.dispose();
        if (layer.geometry !== unitBox) layer.geometry.dispose();
      }
      unitBox.dispose();
      walls.dispose();
      renderer.dispose();
    },
  };
  return api;
}

/** What the product draws with, beside three's own add-on. */
export const ADDONS: RendererAddons = { surroundings: createSurroundings, batches: createBatches };

/** Loads three and its add-ons on demand (the only reach into them) and builds the renderer. */
export async function loadRenderer(
  canvas: HTMLCanvasElement,
  scene: PlantSceneFile,
  options: RendererOptions = {},
): Promise<PlantRenderer | RendererUnavailable> {
  try {
    const [THREE, { RoundedBoxGeometry }] = await Promise.all([
      import('three'),
      import('three/examples/jsm/geometries/RoundedBoxGeometry.js'),
    ]);
    // Two renderers on one canvas share one GL context: making the late one leaves that context in a state the other does not know of.
    if (options.signal?.aborted) return { unavailable: 'The 3D view was closed before it loaded', cause: 'notLoaded' };
    return createRenderer(canvas, scene, options, THREE, { RoundedBoxGeometry, ...ADDONS });
  } catch (error) {
    const detail = errorText(error);
    return { unavailable: `The 3D view could not be loaded: ${detail}`, cause: 'notLoaded', detail };
  }
}
