/**
 * The name plates as they are read from where a scene opens (PL-20). A plate is made with letters of one size: right beside a machine, too
 * small across a large scene or in the small view of a lesson. So a plate that faces who looks gets letters as tall as its own distance
 * asks for, as far as there is room round it; and one that something hides goes to where it is seen, when what carries it has another
 * place for it. A name that would still be cut reads as another one, so it is not drawn at all. It is worked out once, from the scene at
 * rest and the strokes of what moves. Pure.
 */
import type { PartView, Vec3 } from '../../contracts';
import { before, blocks, depthOf, grown, roundAll, solidsOf, type Solid } from './clearance';
import { box, conjugate, pieceExtent, rotate, type NameFit, type Piece } from './shared';

/** Who looks at a scene when it opens: from where, how many pixels tall their picture is, and how many degrees it sees from top to foot. */
export interface Onlooker {
  at: Vec3;
  pixels: number;
  fovDeg: number;
}

/**
 * How tall capitals are asked for, in pixels; the tallest they are made, in metres, or it would be a poster; and the steps down from it.
 */
const LETTERS = { pixels: 9, tallest: 0.05, step: 0.004 } as const;
/** The room round a plate that grows, and how much of one must be seen for it to stay where it is. */
const ROUND = 0.008;
const SEEN = 0.75;
/** How far from a plate anything is that it may meet when it grows. */
const NEAR = 0.4;
/** How deep a plate that goes elsewhere, or what holds it, may touch what stands there. */
const TOUCH = 0.002;
/** No plate hangs lower than this over the floor. */
const FLOOR = 0.03;

const PLATE = /^tag-([a-z]+)$/;
const OF_PLATE = /^tag-([a-z]+)(-text(-\d)?|-screw-[ab]|-backing)?$/;
type Place = Omit<NameFit, 'scale'>;
const STILL: Place = { along: 0, up: 0, stem: 0 };

const HOLDER = /^tag-(stay|stem|arm|drop|body)/;
/** Where a tank empties: the water that falls there says that it does, and a sign leaves it seen as it leaves another name. */
const EMPTIES = /^(drain-well|outlet-drop)$/;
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
    const { scale, along, up, stem, arm } = fits.get(id!)!;
    if (scale === 0) return [];
    const q = plate.q ?? ([0, 0, 0, 1] as const);
    const [x, y, z] = rotate(conjugate(q), [p.at[0] - plate.at[0], p.at[1] - plate.at[1], p.at[2] - plate.at[2]]);
    const [dx, dy, dz] = rotate(q, [x * scale + along, y * scale + up, z]);
    const at: Vec3 = [plate.at[0] + dx, plate.at[1] + dy, plate.at[2] + dz];
    const { shape } = p;
    if (shape.kind === 'text') return [{ ...p, at, shape: { ...shape, height: shape.height * scale } }];
    if (shape.kind !== 'box') return [{ ...p, at }];
    const size: Vec3 = [shape.size[0] * scale, shape.size[1] * scale, shape.size[2]];
    const larger: Piece = { ...p, at, shape: { ...shape, size } };
    if (p !== plate) return [larger];
    const held = (slot: string, size: Vec3, [ax, ay, az]: Vec3): Piece => {
      const [ox, oy, oz] = rotate(q, [ax, ay, az]);
      return {
        ...p,
        slot: `${slot}-${id}`,
        role: 'steel',
        shape: box(size, 0),
        at: [plate.at[0] + ox, plate.at[1] + oy, plate.at[2] + oz],
      };
    };
    // One that went far out from its post is on an arm from there; one that went over its machine stands on a stem, from the foot of its
    // old place.
    if (arm) return [larger, held('tag-arm', [Math.abs(along) + 0.02, 0.016, 0.004], [along / 2, up, -0.0045])];
    if (stem === 0) return [larger];
    const low = shape.size[1] / 2;
    return [larger, held('tag-stem', [0.014, stem + low, 0.003], [0, (stem - low) / 2, -0.003])];
  });
}

/**
 * Where a hidden plate may go: along the bar of a gate, down the post of a stop, over a sensor on a stem, beside a pusher, over a stack
 * light.
 */
function placesOf(view: PartView, pieces: readonly Piece[], plate: Piece): Place[] {
  const [half, high] = plate.shape.kind === 'box' ? [plate.shape.size[0] / 2, plate.shape.size[1] / 2] : [0, 0];
  if (view.part === 'emitter') {
    const bar = pieces.find(({ slot }) => slot === 'gate-bar');
    const room = bar ? pieceExtent(bar)[2] - half : 0;
    return [0.4, -0.4, 0.7, -0.7, 1, -1].map((share) => ({ ...STILL, along: share * room }));
  }
  // The posts of a stop go down to the floor: its plate may be to one side of its own, and lower; far from it, on an arm.
  if (view.part === 'stop-blade')
    return [0, -0.06, -0.12, -0.18, -0.24, -0.3, -0.36]
      .flatMap((up) => [0, 0.055, -0.055, 0.11, -0.11, 0.17, -0.17].map((along) => ({ along, up, stem: 0, arm: Math.abs(along) > 0.06 })))
      .slice(1);
  if (view.part === 'sensor')
    return [0.07, 0.11, 0.15, 0.2, 0.26].flatMap((up) => [0, 0.05, -0.05].map((along) => ({ along, up, stem: up })));
  if (view.part === 'pusher') return [0.2, -0.2, 0.25, -0.25].map((along) => ({ ...STILL, along, arm: true }));
  if (view.part !== 'stack-light') return [];
  const solid = pieces.filter(({ slot, visible }) => visible && !slot.startsWith('tag') && slot !== 'plate');
  return [{ ...STILL, up: Math.max(...solid.map((p) => p.at[1] + pieceExtent(p)[1])) + high - plate.at[1] }];
}

/** The points of each letter of a text of a part, in the world. */
function pointsOfLetters(view: PartView, p: Piece): Vec3[][] {
  if (p.shape.kind !== 'text') return [];
  const { text, height } = p.shape;
  const [half] = pieceExtent({ ...p, q: undefined, yaw: 0 });
  const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  return Array.from(text, (_, k) =>
    [0.2, 0.5, 0.8].flatMap((u) =>
      [-0.4, -0.2, 0, 0.2, 0.4].map((v) => {
        const on: Vec3 = [(((k + u) / text.length) * 2 - 1) * half, v * height, 0];
        return plus(rotate(view.pose.q, plus(rotate(p.q ?? [0, 0, 0, 1], on), p.at)), view.pose.p);
      }),
    ),
  );
}

/**
 * Whether a piece stands between two points of the world, as the box that it is in its own frame: a slanted one takes no more than that.
 */
function standsBetween({ pose }: PartView, p: Piece, from: Vec3, to: Vec3): boolean {
  const back = conjugate(p.q ?? [0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)]);
  const less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const own = (v: Vec3) => rotate(back, less(rotate(conjugate(pose.q), less(v, pose.p)), p.at));
  const [x, y, z] = pieceExtent({ ...p, q: undefined, yaw: 0 });
  return blocks(own(from), own(to), { part: '', slot: '', min: [-x, -y, -z], max: [x, y, z] });
}

/** How each plate of a scene is shown to `who`, by part and by plate; one that is right as it is made is not in it. */
export function fitNames(
  parts: readonly PartView[],
  moving: readonly Solid[],
  piecesOf: (view: PartView) => Piece[],
  who: Onlooker,
): Map<string, Map<string, NameFit>> {
  const out = new Map<string, Map<string, NameFit>>();
  const models = new Map(parts.map((view) => [view.id, piecesOf(view)]));
  const stands = new Map(parts.map((view) => [view.id, solidsOf(view, models.get(view.id)!)]));
  const byId = new Map(parts.map((view) => [view.id, view]));
  const perMetre = who.pixels / (2 * Math.tan((who.fovDeg * Math.PI) / 360));
  // An emitter stands for what feeds the line, and is no machine of it: its name takes the room that the others leave.
  for (const view of [...parts].sort((a, b) => Number(a.part === 'emitter') - Number(b.part === 'emitter'))) {
    const pieces = models.get(view.id)!;
    const fits = new Map<string, NameFit>();
    const others = [...stands].flatMap(([other, solids]) => (other === view.id ? [] : solids));
    const own = stands.get(view.id)!.filter(({ slot }) => !slot.startsWith('tag'));
    const there = [...others, ...own];
    const names = others.filter(({ slot }) => (PLATE.test(slot) && !HOLDER.test(slot)) || EMPTIES.test(slot)).map(pointsOf);
    for (const plate of pieces) {
      const id = plateOf(plate);
      const letters = id === undefined ? undefined : pieces.find(({ slot }) => slot === `${plate.slot}-text`)?.shape;
      if (id === undefined || letters?.kind !== 'text' || plate.shape.kind !== 'box') continue;
      const [half, high] = [plate.shape.size[0] / 2, plate.shape.size[1] / 2];
      /** The plate there, and what holds it. */
      const bodiesOf = (fit: NameFit): Solid[] => solidsOf(view, withNames([plate], new Map([[id, fit]])));
      const solidOf = (fit: NameFit): Solid => bodiesOf(fit)[0]!;
      const made = solidOf({ ...STILL, scale: 1 });
      const middle = made.min.map((v, i) => (v + made.max[i]!) / 2) as unknown as Vec3;
      const to = who.at.map((v, i) => v - middle[i]!) as unknown as Vec3;
      // Where they are, and where they are when they look down on it from 15 and from 30 degrees higher.
      const eyes = [0, 0.35, 0.8].map((rise): Vec3 => [who.at[0], who.at[1] + rise * Math.hypot(...to), who.at[2]]);
      const face = rotate(view.pose.q, rotate(plate.q ?? [0, 0, 0, 1], [0, 0, 1]));
      if (face[0] * to[0] + face[1] * to[1] + face[2] * to[2] <= 0) continue; // they see its back
      const region = grown(made, NEAR);
      const round = [...others, ...moving].filter((solid) => depthOf(region, solid) > 0);
      const mine = own.filter((solid) => depthOf(region, solid) > 0);
      // Of all that stands there, what can be between it and one of those places.
      const between = eyes.map((eye) => there.filter((solid) => blocks(middle, eye, solid, NEAR)));
      /** The share of it that is seen from there, past the other machines and its own. */
      const seen = (at: Solid, from = 0): number => {
        const points = pointsOf(at);
        const hiding = before(at, eyes[from]!, between[from]!);
        return points.filter((point) => !hiding.some((solid) => blocks(point, eyes[from]!, solid))).length / points.length;
      };
      /** Whether as much of it as that is seen: it stops where too little is left to look at. */
      const isSeen = (at: Solid, share: number, from: number): boolean => {
        const points = pointsOf(at);
        const hiding = before(at, eyes[from]!, between[from]!);
        let left = points.length;
        for (const point of points)
          if (hiding.some((solid) => blocks(point, eyes[from]!, solid)) && --left / points.length < share) return false;
        return left / points.length >= share;
      };
      const texts = pieces.filter((p) => p === plate || p.slot.startsWith(`${plate.slot}-text`));
      const hides = (solid: Solid, point: Vec3): boolean => {
        if (!blocks(point, who.at, solid)) return false;
        const p = models.get(solid.part)!.find(({ slot }) => slot === solid.slot);
        return !p || p.shape.kind === 'tube' || standsBetween(byId.get(solid.part)!, p, point, who.at);
      };
      /** Whether some of its letters are seen there and others are not: it would read as another name. */
      const isCut = (fit: NameFit): boolean => {
        const hiding = before(solidOf(fit), who.at, between[0]!);
        const lost = withNames(texts, new Map([[id, fit]]))
          .flatMap((p) => pointsOfLetters(view, p))
          .map((points) => 2 * points.filter((point) => hiding.some((solid) => hides(solid, point))).length > points.length);
        return lost.includes(true) && lost.includes(false);
      };
      // One that is before another name must hide no more of it when it grows or goes elsewhere; from higher up, a twentieth of it at the
      // most. The sign at the end of a panel and those on its long sides are seen past each other too.
      const mates = withNames(pieces, fits).filter((p) => plateOf(p) !== undefined && (plateOf(p) === 'end') !== (id === 'end'));
      const signs = [...names, ...solidsOf(view, mates).map(pointsOf)];
      const behind = eyes.map((eye) => signs.filter((points) => blocks(points[points.length >> 1]!, eye, region, NEAR)));
      const leaves = (at: Solid, was: Solid): boolean =>
        eyes.every((eye, i) =>
          behind[i]!.every(
            (points) =>
              points.filter((point) => blocks(point, eye, at) && !blocks(point, eye, was)).length <= (i === 0 ? 0 : points.length / 20),
          ),
        );
      // The name of a bin is on its wall, and never sticks out past it.
      const widest =
        view.part === 'remover'
          ? Math.max(...own.map(({ min, max }) => (across(made) === 0 ? max[0] - min[0] : max[2] - min[2])))
          : Infinity;
      // It may bite into what it bites into as it is made, a bracket or a rail, and into nothing more.
      const bitesNoMore = (at: Solid, was: Solid, solids: readonly Solid[]): boolean =>
        solids.every((solid) => {
          const depth = depthOf(at, solid);
          return depth <= 1e-6 || depth <= Math.max(0, depthOf(was, solid)) + 1e-6;
        });
      const clear = (at: Solid, was: Solid): boolean =>
        bitesNoMore(grown(at, ROUND), grown(was, ROUND), round) && bitesNoMore(at, was, mine);
      const largest = Math.min(LETTERS.tallest, (LETTERS.pixels * Math.hypot(...to)) / perMetre) / letters.height;
      const larger = (place: Place): NameFit | undefined => {
        const start = solidOf({ ...place, scale: 1 });
        const shown = eyes.map((_, from) => (from === 0 ? seen(start) : Math.min(0.98, seen(start, from))));
        for (let scale = largest; scale > 1.05; scale -= LETTERS.step / letters.height)
          for (const y of [0, -1, 1])
            for (const x of [0, 1, -1]) {
              const next = { ...place, scale, along: place.along + x * (scale - 1) * half, up: place.up + y * (scale - 1) * high };
              const at = solidOf(next);
              const inSight = () => leaves(at, start) && shown.every((share, from) => isSeen(at, share, from));
              if (2 * half * scale <= widest && clear(at, start) && inSight()) return next;
            }
        return place === STILL ? undefined : { ...place, scale: 1 };
      };
      let fit: NameFit | undefined;
      if (seen(made) < SEEN || isCut({ ...STILL, scale: 1 })) {
        const places = placesOf(view, pieces, plate).map((other) => ({ other, bodies: bodiesOf({ ...other, scale: 1 }) }));
        // What stands anywhere near one of those places.
        const reach = roundAll(places.flatMap(({ bodies }) => bodies));
        const near = [...others, ...moving].filter((solid) => depthOf(reach, solid) > 0);
        const free = places
          .filter(({ bodies: [at] }) => at!.min[1] > FLOOR && seen(at!) >= SEEN)
          .filter(({ bodies: [at, ...holds] }) =>
            // What holds it is bolted to its own machine.
            near.every((solid) => [at!, ...(solid.part === view.id ? [] : holds)].every((b) => depthOf(b, solid) <= TOUCH)),
          )
          .filter(({ other, bodies }) => bodies.every((body) => leaves(body, made)) && !isCut({ ...other, scale: 1 }))
          .map(({ other, bodies }) => ({ other, far: Number(other.arm ?? false), share: seen(bodies[0]!) }));
        // Near its post before far from it, on an arm; then where the most of it is seen; and of those, where its letters are the largest.
        const [best] = free.sort((a, b) => a.far - b.far || b.share - a.share);
        for (const { other, far, share } of free) {
          if (far !== best!.far || share !== best!.share || (fit && fit.scale >= largest)) break;
          const next = larger(other)!;
          if (!fit || next.scale > fit.scale) fit = next;
        }
      }
      fit ??= larger(STILL);
      if (isCut(fit ?? { ...STILL, scale: 1 })) fits.set(id, { ...STILL, scale: 0 });
      else if (fit) fits.set(id, fit);
    }
    if (fits.size === 0) continue;
    // The sign of a post is lettered on both faces of one body: its back goes where its front does.
    if (pieces.some(({ slot }) => slot === 'tag-body'))
      for (const [id, fit] of [...fits]) fits.set(id === 'front' ? 'back' : 'front', { ...fit, along: -fit.along });
    // The one at the back of a plate that a sensor has over it, or that is not drawn, would be seen from there as a sign with no name.
    if (view.part === 'sensor')
      for (const [id, fit] of [...fits])
        if (fit.stem > 0 || fit.scale === 0) fits.set(id === 'side' ? 'behind' : 'side', { ...fit, along: -fit.along, stem: 0 });
    out.set(view.id, fits);
    stands.set(view.id, solidsOf(view, withNames(pieces, fits)));
  }
  return out;
}
