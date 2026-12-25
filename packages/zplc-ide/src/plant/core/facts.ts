import type { FactValue, Quat, Vec3 } from '../contracts';
import type { ItemInfo } from './parts/items';

const CLOSING_MPS = 0.5; // itemsCollided: box to box contacts above this closing speed
const CELL_M = 1.5;
const TOUCH_M = 0.01;

interface Moving {
  id: string;
  p: Vec3;
  v: Vec3;
}

/** Counts new box to box contacts whose closing speed (read before the contact slowed them) is above 0.5 m/s. */
export function createContactTracker() {
  let touching = new Set<string>();
  let previous = new Map<string, Vec3>();
  return {
    /** Items in creation order, once per plant step. Returns the number of new fast contacts. */
    update(bodies: readonly Moving[], info: ReadonlyMap<string, ItemInfo>): number {
      const boxes = bodies.filter((b) => info.get(b.id)?.kind === 'item');
      const grid = new Map<string, Moving[]>(); // Map keeps insertion order
      for (const b of boxes) {
        const key = `${Math.floor(b.p[0] / CELL_M)},${Math.floor(b.p[2] / CELL_M)}`;
        const cell = grid.get(key);
        if (cell) cell.push(b);
        else grid.set(key, [b]);
      }
      const now = new Set<string>();
      let fast = 0;
      for (const b of boxes) {
        const cx = Math.floor(b.p[0] / CELL_M);
        const cz = Math.floor(b.p[2] / CELL_M);
        for (let dx = -1; dx <= 1; dx += 1) {
          for (let dz = -1; dz <= 1; dz += 1) {
            for (const o of grid.get(`${cx + dx},${cz + dz}`) ?? []) {
              if (o.id <= b.id) continue;
              const sa = info.get(b.id)!.size;
              const sb = info.get(o.id)!.size;
              const gap = [0, 1, 2].map((k) => Math.abs(b.p[k]! - o.p[k]!) - (sa[k]! + sb[k]!) / 2);
              if (gap.some((g) => g > TOUCH_M)) continue;
              const pair = `${b.id}|${o.id}`;
              now.add(pair);
              if (touching.has(pair)) continue;
              const va = previous.get(b.id) ?? b.v;
              const vb = previous.get(o.id) ?? o.v;
              const n = [0, 1, 2].map((k) => o.p[k]! - b.p[k]!);
              const norm = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
              const closing = [0, 1, 2].reduce((s, k) => s + ((va[k]! - vb[k]!) * n[k]!) / norm, 0);
              if (closing > CLOSING_MPS) fast += 1;
            }
          }
        }
      }
      touching = now;
      previous = new Map(boxes.map((b) => [b.id, b.v]));
      return fast;
    },
  };
}

const FLOOR_GAP_M = 0.01; // an item whose lowest point is this close to the floor plane (y = 0) touches it

/** The height of the lowest corner of a box of `size` with its centre at `p` and the rotation `q`. */
function lowestPoint(p: Vec3, q: Quat, size: Vec3): number {
  const [x, y, z, w] = q;
  const reach =
    Math.abs(2 * (x * y + z * w)) * size[0] + Math.abs(1 - 2 * (x * x + z * z)) * size[1] + Math.abs(2 * (y * z - x * w)) * size[2];
  return p[1] - reach / 2;
}

interface Body {
  id: string;
  p: Vec3;
  q: Quat;
}

/**
 * Whether the centre of `b` is inside the open box `crate`, read in the frame of the crate, so that a crate that leans still carries its
 * load. A crate whose opening faces down carries nothing: what is under it lies on the floor.
 */
function inCrate(b: Body, crate: Body, size: Vec3): boolean {
  const [x, y, z, w] = crate.q;
  const up = 1 - 2 * (x * x + z * z);
  if (up < -0.5) return false;
  const [dx, dy, dz] = [b.p[0] - crate.p[0], b.p[1] - crate.p[1], b.p[2] - crate.p[2]];
  const along = (1 - 2 * (y * y + z * z)) * dx + 2 * (x * y + z * w) * dy + 2 * (x * z - y * w) * dz;
  const height = 2 * (x * y - z * w) * dx + up * dy + 2 * (y * z + x * w) * dz;
  const across = 2 * (x * z + y * w) * dx + 2 * (y * z - x * w) * dy + (1 - 2 * (x * x + y * y)) * dz;
  return Math.abs(along) < size[0] / 2 && Math.abs(height) < size[1] / 2 && Math.abs(across) < size[2] / 2;
}

/**
 * Counts the dropped items (PLT-010): an item is dropped when it lands on the floor and no part holds it. Each one counts once, however
 * often it bounces. An item that has stood on the floor since it appeared has not landed, and one that rests on a pallet, on a part or on
 * another item does not touch the floor. One in a crate can come within a few millimetres of it, because the physics lets a loaded crate
 * sink up to 2 cm: the crate carries it, so it does not count until it leaves the crate. A pallet belongs on the floor: only one that
 * falls outside it counts, as an item does.
 */
export function createDropTracker() {
  const aloft = new Set<string>(); // seen clear of the floor and not dropped yet
  const dropped = new Set<string>();
  return {
    /** Every body, once per plant step, before the core takes away those below `lostY`. */
    update(bodies: readonly Body[], items: ReadonlyMap<string, ItemInfo>, held: (id: string) => boolean, lostY: number): void {
      const carried = (b: Body) =>
        bodies.some((c) => c.id !== b.id && items.get(c.id)?.tag === 'crate' && inCrate(b, c, items.get(c.id)!.size));
      for (const b of bodies) {
        const info = items.get(b.id);
        if (!info || dropped.has(b.id)) continue;
        if (b.p[1] < lostY) dropped.add(b.id);
        else if (info.kind === 'pallet') continue;
        else if (lowestPoint(b.p, b.q, info.size) > FLOOR_GAP_M) aloft.add(b.id);
        else if (aloft.has(b.id) && !held(b.id) && !carried(b)) dropped.add(b.id);
      }
    },
    count: () => dropped.size,
  };
}

export interface FactInputs {
  partFacts: readonly Readonly<Record<string, FactValue>>[];
  dropped: number;
  collided: number;
  items: ReadonlyMap<string, ItemInfo>;
  poses: ReadonlyMap<string, Vec3>;
  /**
   * The support tracker's facts (K5): itemsAssembled, stacked:pallet:<i>, layers:pallet:<i>. They come last, so older keys keep their
   * order.
   */
  support: Readonly<Record<string, number>>;
}

/** The plant facts (PLT-010). Names are API: scenarios and the text equivalent read them. */
export function buildFacts(input: FactInputs): Record<string, FactValue> {
  const merged: Record<string, FactValue> = Object.assign({}, ...input.partFacts);
  const sum = (prefix: string) =>
    Object.entries(merged).reduce((n, [k, v]) => (k.startsWith(prefix) && typeof v === 'number' ? n + v : n), 0);
  const out: Record<string, FactValue> = {
    itemsEmitted: sum('emitted:'),
    itemsRemoved: sum('delivered:'),
    itemsDropped: input.dropped,
    itemsCollided: input.collided,
    ...merged,
  };
  const seen: Record<string, number> = {};
  for (const [id, info] of input.items) {
    const kind = info.kind === 'pallet' ? 'pallet' : 'box';
    const p = input.poses.get(id);
    if (!p) continue;
    const index = (seen[kind] = (seen[kind] ?? -1) + 1);
    out[`position:${kind}:${index}`] = Math.round(p[0] * 1000) / 1000; // x along the line, metres
  }
  return Object.assign(out, input.support);
}
