import { describe, expect, it } from 'bun:test';
import * as THREE from 'three';
import { createBatches, MERGED_LAYER, placeOf, samePlace } from './batches';

const box = (x: number) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
  mesh.position.set(x, 0.5, 0);
  return mesh;
};
const camera = new THREE.PerspectiveCamera();

function rig() {
  const world = new THREE.Scene();
  const batches = createBatches(THREE, world);
  const material = new THREE.MeshStandardMaterial();
  const pieces = [box(0), box(3), box(6)];
  world.add(...pieces);
  for (const piece of pieces) piece.material = material;
  const build = () => {
    world.updateMatrixWorld(true);
    batches.build();
  };
  /** What the camera draws: the meshes on its layer. */
  const drawn = () => world.children.filter((o) => (o as THREE.Mesh).isMesh && o.layers.test(camera.layers)) as THREE.Mesh[];
  return { world, batches, material, pieces, build, drawn };
}

describe('PL-07 the pieces that stand still are drawn together', () => {
  it('a piece stands still when its place in the world does, whatever its part does: the column of a machine whose head moves', () => {
    const turned = (angle: number) => [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)] as const;
    const head = (x: number, angle: number) => ({ p: [x, 1, 0] as const, q: turned(angle) });
    const column = (x: number, angle: number) => {
      // Where the column stands, (2, 1, 0), in the frame of a head at x that is turned by `angle`.
      const d = 2 - x;
      return { at: [d * Math.cos(angle), 0, d * Math.sin(angle)] as const, yaw: -angle };
    };
    const first = placeOf(head(0, 0), column(0, 0));
    for (const [x, angle] of [
      [0.3, 0],
      [0.1 + 0.2, 0],
      [-1.7, 2.5],
      [0, 4],
    ] as const)
      expect(samePlace(first, placeOf(head(x, angle), column(x, angle)))).toBe(true);
    expect(samePlace(first, placeOf(head(0.3, 0), column(0, 0)))).toBe(false); // it went with the head
    expect(samePlace(first, placeOf(head(0, 0), { ...column(0, 0), yaw: 0.01 }))).toBe(false); // it turned where it stands
    expect(samePlace(first, placeOf(head(0, 0), { ...column(0, 0), at: [2, 0.0005, 0] }))).toBe(false);
  });

  it('pieces of one material and shadow become one mesh, each in its place, and their own meshes stay for picking', () => {
    const { batches, material, pieces, build, drawn } = rig();
    for (const piece of pieces) batches.hold(piece, material, true);
    build();
    expect(drawn()).toHaveLength(1);
    const merged = drawn()[0]!;
    expect([merged.material, merged.castShadow, merged.receiveShadow]).toEqual([material, true, true]);
    merged.geometry.computeBoundingBox();
    expect(merged.geometry.boundingBox!.min.toArray()).toEqual([-0.5, 0, -0.5]);
    expect(merged.geometry.boundingBox!.max.toArray()).toEqual([6.5, 1, 0.5]);
    expect(merged.geometry.index!.count).toBe(3 * 36);
    expect(pieces.every((piece) => piece.visible && piece.layers.isEnabled(MERGED_LAYER))).toBe(true);
  });

  it('three does not walk the pieces that are merged, and they can still be picked where they are', () => {
    const { batches, material, pieces, build, world } = rig();
    const walked = () => {
      const seen = new Set<THREE.Object3D>();
      for (const piece of pieces) piece.updateMatrixWorld = () => void seen.add(piece); // once for each picture, reflection and frame
      world.updateMatrixWorld();
      const drawn = new Set<THREE.Object3D>();
      world.traverseVisible((o) => void drawn.add(o));
      return pieces.map((piece) => seen.has(piece) || drawn.has(piece));
    };
    for (const piece of pieces) batches.hold(piece, material, true);
    build();
    expect(walked()).toEqual([false, false, false]);
    const ray = new THREE.Raycaster(new THREE.Vector3(3, 5, 0), new THREE.Vector3(0, -1, 0));
    ray.layers.enableAll();
    const hit = ray.intersectObject(world, true).map(({ object }) => object);
    expect(hit).toContain(pieces[1]!);
    batches.release(pieces[1]!);
    expect(pieces[1]!.parent).toBe(world);
    expect(walked()).toEqual([false, true, false]);
    // High contrast draws outlines that hang from the pieces: then all of them are walked again.
    batches.open(true);
    expect(walked()).toEqual([true, true, true]);
    batches.open(false);
    expect(walked()).toEqual([false, true, false]);
  });

  it('a piece that moves leaves the merged mesh and draws by itself; the rest stay merged', () => {
    const { batches, material, pieces, build, drawn } = rig();
    for (const piece of pieces) batches.hold(piece, material, true);
    build();
    batches.release(pieces[2]!);
    build();
    expect(drawn()).toHaveLength(2);
    expect(drawn()).toContain(pieces[2]!);
    const merged = drawn().find((mesh) => mesh !== pieces[2])!;
    merged.geometry.computeBoundingBox();
    expect(merged.geometry.boundingBox!.max.x).toBe(3.5);
  });

  it('a merged piece is measured where it is, also after its part has moved under it: the card and the mark of a device read it', () => {
    const { batches, material, pieces, build, world } = rig();
    const part = new THREE.Group();
    part.position.set(10, 0, 0);
    part.add(pieces[0]!, pieces[1]!);
    world.add(part);
    for (const piece of pieces) batches.hold(piece, material, true);
    build();
    const middle = () => new THREE.Box3().setFromObject(pieces[1]!).getCenter(new THREE.Vector3()).x;
    world.updateMatrixWorld(true);
    expect(middle()).toBeCloseTo(13, 9);
    part.position.x = 12;
    pieces[1]!.position.x = 1; // it stands where it stood
    world.updateMatrixWorld(true);
    expect(middle()).toBeCloseTo(13, 9);
  });

  it('nothing is merged again while nothing changes, and a piece alone in its material is not merged', () => {
    const { batches, material, pieces, build, drawn } = rig();
    batches.hold(pieces[0]!, material, true);
    build();
    expect(drawn()).toEqual(pieces);
    for (const piece of pieces) batches.hold(piece, material, true);
    build();
    const [merged] = drawn();
    for (const piece of pieces) batches.hold(piece, material, true);
    build();
    expect(drawn()).toEqual([merged!]);
  });

  it('a turned piece keeps its faces turned, and texture coordinates and shading go with it', () => {
    const { batches, material, pieces, build, drawn } = rig();
    pieces[1]!.rotation.y = Math.PI / 2;
    for (const piece of pieces) {
      const n = piece.geometry.getAttribute('position').count;
      piece.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.25), 3));
      batches.hold(piece, material, false);
    }
    build();
    const g = drawn()[0]!.geometry;
    const normal = new THREE.Vector3().fromBufferAttribute(pieces[1]!.geometry.getAttribute('normal'), 0);
    const turned = new THREE.Vector3().fromBufferAttribute(g.getAttribute('normal'), 24);
    expect(turned.distanceTo(normal.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2))).toBeLessThan(1e-6);
    expect(g.getAttribute('color').getX(30)).toBe(0.25);
    expect(g.getAttribute('uv').count).toBe(72);
  });

  it('disposes what it made', () => {
    const { batches, material, pieces, build, drawn } = rig();
    for (const piece of pieces) batches.hold(piece, material, true);
    build();
    let disposed = 0;
    drawn()[0]!.geometry.addEventListener('dispose', () => (disposed += 1));
    batches.dispose();
    expect(disposed).toBe(1);
  });
});
