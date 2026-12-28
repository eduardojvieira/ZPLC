/**
 * The name plates as they are read from where a scene opens (PL-20). A plate is made with letters of one size: right beside a machine, too
 * small across a large scene or in the small view of a lesson. So a plate that faces who looks gets letters as tall as its own distance
 * asks for, as far as there is room round it; and one that something hides goes to where it is seen, when what carries it has another
 * place for it. It is worked out once, from the scene at rest and the strokes of what moves. Pure.
 */
import type { PartView, Vec3 } from '../../contracts';
import { blocks, depthOf, grown, solidsOf, type Solid } from './clearance';
import { box, conjugate, pieceExtent, rotate, type NameFit, type Piece } from './shared';

/** Who looks at a scene when it opens: from where, how many pixels tall their picture is, and how many degrees it sees from top to foot. */
export interface Onlooker {
  at: Vec3;
  pixels: number;
  fovDeg: number;
}

/** How tall capitals are asked for, in pixels; the tallest they are made, in metres, or it would be a poster; and the steps down from it. */
const LETTERS = { pixels: 9, tallest: 0.05, step: 0.004 } as const;
/** The room round a plate that grows, and how much of one must be seen for it to stay where it is. */
const ROUND = 0.008;
const SEEN = 0.75;
/** How far from a plate anything is that it may meet when it grows. */
const NEAR = 0.4;

const PLATE = /^tag-([a-z]+)$/;
const OF_PLATE = /^tag-([a-z]+)(-text(-\d)?|-screw-[ab]|-backing)?$/;
type Place = Pick<NameFit, 'along' | 'up' | 'stem'>;
const STILL: Place = { along: 0, up: 0, stem: 0 };

const HOLDER = /^tag-(stay|stem|arm|drop|body)/;
/** The way a plate runs in the world: along x (0) or along z (2). */
const across = ({ min, max }: Solid): 0 | 2 => (max[0] - min[0] >= max[2] - min[2] ? 0 : 2);
/** Where a plate is looked at, to tell how much of it is seen: from one end to the other, high and low. */
const pointsOf = ({ min, max }: Solid): Vec3[] =>
  Array.from({ length: 24 }, (_, k) => (k + 0.5) / 24).flatMap((u) =>
    [0.2, 0.35, 0.5, 0.65, 0.8].map((v): Vec3 => [
      min[0] + u * (max[0] - min[0]),
      min[1] + v * (max[1] - min[1]),
      min[2] + u * (max[2] - min[2]),
    ]),
  );

/** The plates of a part are its pale boxes: a stay, an arm or a stem is of steel. */
const plateOf = ({ slot, role }: Piece): string | undefined => (role === 'plate' ? PLATE.exec(slot)?.[1] : undefined);

/** The pieces of a part with its plates as `fits` has them. */
export function withNames(pieces: Piece[], fits: ReadonlyMap<string, NameFit>): Piece[] {
  const plates = new Map<string, Piece>();
  for (const p of pieces) {
    const id = plateOf(p);
    if (id !== undefined && fits.has(id)) plates.set(id, p);
  }
  if (plates.size === 0) return pieces;
  return pieces.flatMap((p) => {
    // The body between the two signs of a post goes with the one that is read.
    const id = !p.slot.startsWith('tag-') ? undefined : p.slot === 'tag-body' ? [...plates.keys()][0] : OF_PLATE.exec(p.slot)?.[1];
    const plate = id === undefined ? undefined : plates.get(id);
    if (!plate) {
      // What holds a plate to its post goes down the post with it, when it went farther than it grew.
      const down = p.slot.startsWith('tag-stay-') ? (fits.get(p.slot.slice('tag-stay-'.length))?.up ?? 0) : 0;
      return [down < -0.05 ? { ...p, at: [p.at[0], p.at[1] + down, p.at[2]] } : p];
    }
    const { scale, along, up, stem } = fits.get(id!)!;
    const q = plate.q ?? ([0, 0, 0, 1] as const);
    const [x, y, z] = rotate(conjugate(q), [p.at[0] - plate.at[0], p.at[1] - plate.at[1], p.at[2] - plate.at[2]]);
    const [dx, dy, dz] = rotate(q, [x * scale + along, y * scale + up, z]);
    const at: Vec3 = [plate.at[0] + dx, plate.at[1] + dy, plate.at[2] + dz];
    const { shape } = p;
    if (shape.kind === 'text') return [{ ...p, at, shape: { ...shape, height: shape.height * scale } }];
    if (shape.kind !== 'box') return [{ ...p, at }];
    const size: Vec3 = [shape.size[0] * scale, shape.size[1] * scale, shape.size[2]];
    const larger: Piece = { ...p, at, shape: { ...shape, size } };
    if (p !== plate || stem === 0) return [larger];
    // One that went over its machine stands on a stem.
    const [ox, , oz] = rotate(q, [0, 0, -0.003]);
    const foot: Vec3 = [plate.at[0] + ox, plate.at[1] + stem / 2, plate.at[2] + oz];
    return [larger, { ...p, slot: `tag-stem-${id}`, role: 'steel', shape: box([0.014, stem, 0.003], 0), at: foot }];
  });
}

/** Where a hidden plate may go: along the bar of a gate, along the post of a stop, over a pusher, on a stem, or over a stack light. */
function placesOf(view: PartView, pieces: readonly Piece[], plate: Piece): Place[] {
  const [half, high] = plate.shape.kind === 'box' ? [plate.shape.size[0] / 2, plate.shape.size[1] / 2] : [0, 0];
  if (view.part === 'emitter') {
    const bar = pieces.find(({ slot }) => slot === 'gate-bar');
    const room = bar ? pieceExtent(bar)[2] - half : 0;
    return [0.4, -0.4, 0.7, -0.7, 1, -1].map((share) => ({ ...STILL, along: share * room }));
  }
  // The posts of a stop go down to the floor: its plate may be to one side of its own, and lower.
  if (view.part === 'stop-blade')
    return [0, -0.06, -0.12, -0.18, -0.24].flatMap((up) => [0, 0.055, -0.055].map((along) => ({ along, up, stem: 0 }))).slice(1);
  if (view.part !== 'pusher' && view.part !== 'stack-light') return [];
  const solid = pieces.filter(({ slot, visible }) => visible && !slot.startsWith('tag') && slot !== 'plate');
  const up = Math.max(...solid.map((p) => p.at[1] + pieceExtent(p)[1])) + high - plate.at[1];
  return [view.part === 'pusher' ? { along: 0, up: up + 0.012, stem: up } : { along: 0, up, stem: 0 }];
}

/** How each plate of a scene is shown to `who`, by part and by plate; one that is right as it is made is not in it. */
export function fitNames(
  parts: readonly PartView[],
  strokes: readonly PartView[],
  piecesOf: (view: PartView) => Piece[],
  who: Onlooker,
): Map<string, Map<string, NameFit>> {
  const out = new Map<string, Map<string, NameFit>>();
  const models = new Map(parts.map((view) => [view.id, piecesOf(view)]));
  const stands = new Map(parts.map((view) => [view.id, solidsOf(view, models.get(view.id)!)]));
  const moving = strokes.flatMap((view) => solidsOf(view, piecesOf(view)).filter(({ slot }) => !slot.startsWith('tag')));
  const perMetre = who.pixels / (2 * Math.tan((who.fovDeg * Math.PI) / 360));
  // An emitter stands for what feeds the line, and is no machine of it: its name takes the room that the others leave.
  for (const view of [...parts].sort((a, b) => Number(a.part === 'emitter') - Number(b.part === 'emitter'))) {
    const pieces = models.get(view.id)!;
    const fits = new Map<string, NameFit>();
    for (const plate of pieces) {
      const id = plateOf(plate);
      const letters = id === undefined ? undefined : pieces.find(({ slot }) => slot === `${plate.slot}-text`)?.shape;
      if (id === undefined || letters?.kind !== 'text' || plate.shape.kind !== 'box') continue;
      const [half, high] = [plate.shape.size[0] / 2, plate.shape.size[1] / 2];
      const solidOf = (fit: NameFit): Solid => solidsOf(view, withNames([plate], new Map([[id, fit]])))[0]!;
      const made = solidOf({ ...STILL, scale: 1 });
      const middle = made.min.map((v, i) => (v + made.max[i]!) / 2) as unknown as Vec3;
      const to = who.at.map((v, i) => v - middle[i]!) as unknown as Vec3;
      // Where they are, and where they are when they look down on it from 15 and from 30 degrees higher.
      const eyes = [0, 0.35, 0.8].map((rise): Vec3 => [who.at[0], who.at[1] + rise * Math.hypot(...to), who.at[2]]);
      const face = rotate(view.pose.q, rotate(plate.q ?? [0, 0, 0, 1], [0, 0, 1]));
      if (face[0] * to[0] + face[1] * to[1] + face[2] * to[2] <= 0) continue; // they see its back
      const others = [...stands].flatMap(([other, solids]) => (other === view.id ? [] : solids));
      const own = stands.get(view.id)!.filter(({ slot }) => !slot.startsWith('tag'));
      const region = grown(made, NEAR);
      const round = [...others, ...moving].filter((solid) => depthOf(region, solid) > 0);
      const mine = own.filter((solid) => depthOf(region, solid) > 0);
      // Of all that stands there, what can be between it and one of those places.
      const between = eyes.map((eye) => [...others, ...own].filter((solid) => blocks(middle, eye, grown(solid, NEAR))));
      /** The share of it that is seen from there, past the other machines and its own. */
      const seen = (at: Solid, from = 0): number => {
        const points = pointsOf(at);
        return points.filter((point) => !between[from]!.some((solid) => blocks(point, eyes[from]!, solid))).length / points.length;
      };
      // One that is before another name must hide no more of it when it grows; from higher up, a twentieth of it at the most.
      const names = others.filter(({ slot }) => PLATE.test(slot) && !HOLDER.test(slot)).map(pointsOf);
      const behind = eyes.map((eye) => names.filter((points) => blocks(points[points.length >> 1]!, eye, grown(region, NEAR))));
      const leaves = (at: Solid, before: Solid): boolean =>
        eyes.every((eye, i) =>
          behind[i]!.every(
            (points) =>
              points.filter((point) => blocks(point, eye, at) && !blocks(point, eye, before)).length <= (i === 0 ? 0 : points.length / 20),
          ),
        );
      // The name of a bin is on its wall, and never sticks out past it.
      const widest =
        view.part === 'remover'
          ? Math.max(...own.map(({ min, max }) => (across(made) === 0 ? max[0] - min[0] : max[2] - min[2])))
          : Infinity;
      // It may bite into what it bites into as it is made, a bracket or a rail, and into nothing more.
      const clear = (at: Solid, before: Solid): boolean =>
        round.every((solid) => depthOf(grown(at, ROUND), solid) <= Math.max(0, depthOf(grown(before, ROUND), solid)) + 1e-6) &&
        mine.every((solid) => depthOf(at, solid) <= Math.max(0, depthOf(before, solid)) + 1e-6);
      let place = STILL;
      if (seen(made) < SEEN)
        place =
          placesOf(view, pieces, plate)
            .map((other) => ({ other, at: solidOf({ ...other, scale: 1 }) }))
            .filter(({ at }) => seen(at) >= SEEN && [...others, ...moving].every((solid) => depthOf(at, solid) <= 0))
            .sort((a, b) => seen(b.at) - seen(a.at))[0]?.other ?? STILL;
      const start = solidOf({ ...place, scale: 1 });
      const shown = eyes.map((_, from) => (from === 0 ? seen(start) : Math.min(0.98, seen(start, from))));
      const largest = Math.min(LETTERS.tallest, (LETTERS.pixels * Math.hypot(...to)) / perMetre) / letters.height;
      const larger = (): NameFit | undefined => {
        for (let scale = largest; scale > 1.05; scale -= LETTERS.step / letters.height)
          for (const y of [0, -1, 1])
            for (const x of [0, 1, -1]) {
              const next = { ...place, scale, along: place.along + x * (scale - 1) * half, up: place.up + y * (scale - 1) * high };
              const at = solidOf(next);
              const inSight = () => leaves(at, start) && shown.every((share, from) => seen(at, from) >= share);
              if (2 * half * scale <= widest && clear(at, start) && inSight()) return next;
            }
        return place === STILL ? undefined : { ...place, scale: 1 };
      };
      const fit = larger();
      if (fit) fits.set(id, fit);
    }
    if (fits.size === 0) continue;
    // The sign of a post is lettered on both faces of one body: its back goes where its front does.
    if (pieces.some(({ slot }) => slot === 'tag-body'))
      for (const [id, fit] of [...fits]) fits.set(id === 'front' ? 'back' : 'front', { ...fit, along: -fit.along });
    out.set(view.id, fits);
    stands.set(view.id, solidsOf(view, withNames(pieces, fits)));
  }
  return out;
}
