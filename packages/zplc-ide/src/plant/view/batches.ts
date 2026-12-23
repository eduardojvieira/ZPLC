/**
 * The pieces that stand still, drawn together (PL-07). A machine is hundreds of small pieces of a few materials, and what a frame costs
 * is the number of times something is drawn, twice with shadows. So every piece that has not moved since it appeared is merged with the
 * others of its material into one mesh; the first time it moves, hides or changes, it leaves the merged mesh for good and draws by
 * itself. The piece's own mesh stays in the scene either way, on a layer the camera does not draw: picking, bounds and outlines read it.
 */
import type * as THREE_NS from 'three';

type Three = typeof THREE_NS;

/** The layer of the pieces that are drawn as part of a merged mesh. */
export const MERGED_LAYER = 1;

interface Batch {
  material: THREE_NS.Material;
  castShadow: boolean;
  members: Set<THREE_NS.Mesh>;
  mesh: THREE_NS.Mesh | undefined;
  stale: boolean;
}

export interface Batches {
  /** The piece stands still and is drawn with others of its material and shadow. */
  hold(mesh: THREE_NS.Mesh, material: THREE_NS.Material, castShadow: boolean): void;
  /** The piece draws by itself from now on. */
  release(mesh: THREE_NS.Mesh): void;
  /** Merges again whatever changed; before a frame. */
  build(): void;
  /** The attributes of the pieces changed (they got texture coordinates): every merged mesh is made again. */
  refresh(): void;
  dispose(): void;
}

const ATTRIBUTES = ['position', 'normal', 'uv', 'color'] as const;

/** One geometry of the pieces in the place each has in the world; null when a piece lacks what the first one has. */
export function mergePieces(THREE: Three, meshes: readonly THREE_NS.Mesh[]): THREE_NS.BufferGeometry | null {
  const parts = meshes.map((mesh) => ({ geometry: mesh.geometry, matrix: mesh.matrixWorld }));
  const names = ATTRIBUTES.filter((name) => parts[0]?.geometry.getAttribute(name));
  if (names.length === 0 || parts.some(({ geometry }) => names.some((name) => !geometry.getAttribute(name)))) return null;
  const vertices = parts.reduce((sum, { geometry }) => sum + geometry.getAttribute('position').count, 0);
  const indices = parts.reduce((sum, { geometry }) => sum + (geometry.index?.count ?? geometry.getAttribute('position').count), 0);
  const merged = new THREE.BufferGeometry();
  const index = new Uint32Array(indices);
  const out = Object.fromEntries(names.map((name) => [name, new Float32Array(vertices * (name === 'uv' ? 2 : 3))]));
  const normalMatrix = new THREE.Matrix3();
  const v = new THREE.Vector3();
  let [first, at] = [0, 0];
  for (const { geometry, matrix } of parts) {
    const count = geometry.getAttribute('position').count;
    normalMatrix.getNormalMatrix(matrix);
    for (const name of names) {
      const from = geometry.getAttribute(name);
      const to = out[name]!;
      for (let i = 0; i < count; i++) {
        if (name === 'uv') {
          to[(first + i) * 2] = from.getX(i);
          to[(first + i) * 2 + 1] = from.getY(i);
          continue;
        }
        v.set(from.getX(i), from.getY(i), from.getZ(i));
        if (name === 'position') v.applyMatrix4(matrix);
        else if (name === 'normal') v.applyMatrix3(normalMatrix).normalize();
        to[(first + i) * 3] = v.x;
        to[(first + i) * 3 + 1] = v.y;
        to[(first + i) * 3 + 2] = v.z;
      }
    }
    if (geometry.index) for (let i = 0; i < geometry.index.count; i++) index[at++] = first + geometry.index.getX(i);
    else for (let i = 0; i < count; i++) index[at++] = first + i;
    first += count;
  }
  for (const name of names) merged.setAttribute(name, new THREE.BufferAttribute(out[name]!, name === 'uv' ? 2 : 3));
  merged.setIndex(new THREE.BufferAttribute(index, 1));
  return merged;
}

export function createBatches(THREE: Three, world: THREE_NS.Object3D): Batches {
  const batches = new Map<THREE_NS.Material, { [shadow: string]: Batch }>();
  const of = new Map<THREE_NS.Mesh, Batch>();
  const all = function* () {
    for (const pair of batches.values()) yield* Object.values(pair);
  };
  const drop = (batch: Batch): void => {
    if (!batch.mesh) return;
    world.remove(batch.mesh);
    batch.mesh.geometry.dispose();
    batch.mesh = undefined;
  };
  return {
    hold(mesh, material, castShadow) {
      const now = of.get(mesh);
      if (now && now.material === material && now.castShadow === castShadow) return;
      if (now) this.release(mesh);
      const pair = batches.get(material) ?? {};
      batches.set(material, pair);
      const batch = (pair[String(castShadow)] ??= { material, castShadow, members: new Set(), mesh: undefined, stale: true });
      batch.members.add(mesh);
      batch.stale = true;
      of.set(mesh, batch);
    },
    release(mesh) {
      const batch = of.get(mesh);
      if (!batch) return;
      batch.members.delete(mesh);
      batch.stale = true;
      of.delete(mesh);
      mesh.layers.set(0);
    },
    refresh() {
      for (const batch of all()) batch.stale = true;
    },
    build() {
      for (const batch of all()) {
        if (!batch.stale) continue;
        batch.stale = false;
        drop(batch);
        const members = [...batch.members];
        for (const mesh of members) mesh.updateWorldMatrix(true, false);
        // One piece alone gains nothing from being merged.
        const geometry = members.length > 1 ? mergePieces(THREE, members) : null;
        for (const mesh of members) mesh.layers.set(geometry ? MERGED_LAYER : 0);
        if (!geometry) continue;
        batch.mesh = new THREE.Mesh(geometry, batch.material);
        batch.mesh.castShadow = batch.castShadow;
        batch.mesh.receiveShadow = true;
        world.add(batch.mesh);
      }
    },
    dispose() {
      for (const batch of all()) drop(batch);
      batches.clear();
      of.clear();
    },
  };
}
