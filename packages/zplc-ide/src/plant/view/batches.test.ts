import { describe, expect, it } from 'bun:test';
import * as THREE from 'three';
import { createBatches, MERGED_LAYER } from './batches';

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
  it('pieces of one material and shadow become one mesh, each in its place, and their own meshes stay for picking', () => {
    const { batches, material, pieces, build, drawn, world } = rig();
    for (const piece of pieces) batches.hold(piece, material, true);
    build();
    expect(drawn()).toHaveLength(1);
    const merged = drawn()[0]!;
    expect([merged.material, merged.castShadow, merged.receiveShadow]).toEqual([material, true, true]);
    merged.geometry.computeBoundingBox();
    expect(merged.geometry.boundingBox!.min.toArray()).toEqual([-0.5, 0, -0.5]);
    expect(merged.geometry.boundingBox!.max.toArray()).toEqual([6.5, 1, 0.5]);
    expect(merged.geometry.index!.count).toBe(3 * 36);
    expect(pieces.every((piece) => piece.parent === world && piece.visible && piece.layers.isEnabled(MERGED_LAYER))).toBe(true);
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
