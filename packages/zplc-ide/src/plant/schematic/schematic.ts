import type { PlantSceneFile, ScenePart } from '../contracts';
import type { Catalogue } from '../core/catalogue';

export interface SchematicShape {
  id: string;
  part: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotationDeg: number;
}
export interface SchematicModel {
  width: number;
  height: number;
  shapes: readonly SchematicShape[];
  /** A name centred on `x` with its baseline at `y`; one away from its part has a `leader` line that ends on the part's edge. */
  labels: readonly { x: number; y: number; text: string; leader?: Leader }[];
}

/** The size of a label in drawing units, and the width of its text by a generous estimate (no font metrics outside a page). */
export const LABEL_FONT_PX = 14;
export const labelWidth = (text: string) => text.length * LABEL_FONT_PX * 0.62;

export interface Leader {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const PX_PER_M = 100;
const MARGIN = 40;
const MIN_SIDE_M = 0.4;

/** Footprint in metres: the box around the part's snap points (its own geometry), at least MIN_SIDE_M. */
function footprint(part: ScenePart, catalogue: Catalogue): { w: number; d: number } {
  const points = catalogue.get(part.part)?.snapPoints(part) ?? [];
  if (points.length === 0) return { w: MIN_SIDE_M, d: MIN_SIDE_M };
  const xs = points.map((p) => p.position[0]);
  const zs = points.map((p) => p.position[2]);
  return {
    w: Math.max(MIN_SIDE_M, Math.max(...xs) - Math.min(...xs)),
    d: Math.max(MIN_SIDE_M, Math.max(...zs) - Math.min(...zs)),
  };
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const LABEL_GAP = 4;
const LABEL_STEP = LABEL_FONT_PX + LABEL_GAP;

/** Whether the segment from (x1, y1) to (x2, y2) passes through the inside of `b` (Liang-Barsky clipping). */
function crosses({ x1, y1, x2, y2 }: Leader, b: Box): boolean {
  let [t0, t1] = [0, 1];
  const [dx, dy] = [x2 - x1, y2 - y1];
  for (const [p, q] of [
    [-dx, x1 - b.left],
    [dx, b.right - x1],
    [-dy, y1 - b.top],
    [dy, b.bottom - y1],
  ] as const) {
    if (p === 0) {
      if (q <= 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 >= t1) return false;
  }
  return true;
}

/** How far, in label widths, a displaced name may slide sideways to find room: 0, then right and left alternately. */
const SLIDES = [0, 1, -1, 2, -2, 3, -3];

/**
 * Where each name goes (UXV F-088): under its part, else over it, right of it, left of it; else a line or more further down or up,
 * sliding sideways when needed, with a leader line to the nearest point of the part's edge. A place is taken only when no name
 * and no leader line already placed covers it, and its own leader line crosses no name; one that no part covers either is
 * preferred. Centred on `x`, its baseline at `y`.
 */
function placeLabels(boxes: readonly { cx: number; cy: number; w: number; h: number; text: string }[]) {
  const parts: Box[] = boxes.map((b) => ({ left: b.cx - b.w / 2, right: b.cx + b.w / 2, top: b.cy - b.h / 2, bottom: b.cy + b.h / 2 }));
  const placed: Box[] = [];
  const leaders: Leader[] = [];
  return boxes.map((b, i) => {
    const part = parts[i]!;
    const width = labelWidth(b.text);
    const below = part.bottom + LABEL_STEP;
    const above = part.top - LABEL_GAP;
    const beside = b.cy + LABEL_FONT_PX / 2;
    type Candidate = { x: number; y: number; leader?: Leader };
    const candidates: Candidate[] = [
      { x: b.cx, y: below },
      { x: b.cx, y: above },
      { x: part.right + LABEL_GAP + width / 2, y: beside },
      { x: part.left - LABEL_GAP - width / 2, y: beside },
    ];
    const edgeX = (x: number) => Math.min(part.right, Math.max(part.left, x));
    for (let k = 1; k <= boxes.length; k++)
      for (const slide of SLIDES) {
        const x = b.cx + slide * (width + LABEL_GAP);
        const [down, up] = [below + k * LABEL_STEP, above - k * LABEL_STEP];
        candidates.push(
          { x, y: down, leader: { x1: x, y1: down - LABEL_FONT_PX - 1, x2: edgeX(x), y2: part.bottom } },
          { x, y: up, leader: { x1: x, y1: up + 2, x2: edgeX(x), y2: part.top } },
        );
      }
    const box = (c: Candidate): Box => ({ left: c.x - width / 2, right: c.x + width / 2, top: c.y - LABEL_FONT_PX, bottom: c.y });
    const free = (c: Candidate) =>
      !placed.some((p) => overlaps(p, box(c))) &&
      !leaders.some((l) => crosses(l, box(c))) &&
      !(c.leader && placed.some((p) => crosses(c.leader!, p)));
    // A free place is always among the candidates in the shipped scenes (schematic.test.ts); the last one is a guard only.
    const at =
      candidates.find((c) => free(c) && !parts.some((p) => overlaps(p, box(c)))) ??
      candidates.find(free) ??
      candidates[candidates.length - 1]!;
    placed.push(box(at));
    if (at.leader) leaders.push(at.leader);
    return { x: at.x, y: at.y, text: b.text, leader: at.leader, box: box(at) };
  });
}

/** Top-down projection of a scene (x to the right, z down), generated from the catalogue; nothing is drawn per scene. */
export function schematicFor(scene: PlantSceneFile, catalogue: Catalogue): SchematicModel {
  const boxes = scene.parts.map((p) => {
    const f = footprint(p, catalogue);
    return { p, cx: p.position[0] * PX_PER_M, cy: p.position[2] * PX_PER_M, w: f.w * PX_PER_M, h: f.d * PX_PER_M, text: p.name };
  });
  const labels = placeLabels(boxes);
  // Rotation is drawn as a transform, so the extent is the circle around each footprint; the names are part of the drawing too.
  const reach = (b: (typeof boxes)[number]) => Math.hypot(b.w, b.h) / 2;
  const minX = Math.min(0, ...boxes.map((b) => b.cx - reach(b)), ...labels.map((l) => l.box.left));
  const minY = Math.min(0, ...boxes.map((b) => b.cy - reach(b)), ...labels.map((l) => l.box.top));
  const maxX = Math.max(0, ...boxes.map((b) => b.cx + reach(b)), ...labels.map((l) => l.box.right));
  const maxY = Math.max(0, ...boxes.map((b) => b.cy + reach(b)), ...labels.map((l) => l.box.bottom));
  const ox = MARGIN - minX;
  const oy = MARGIN - minY;
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    width: round(maxX - minX + 2 * MARGIN),
    height: round(maxY - minY + 2 * MARGIN),
    shapes: boxes.map((b) => ({
      id: b.p.id,
      part: b.p.part,
      x: round(b.cx + ox - b.w / 2),
      y: round(b.cy + oy - b.h / 2),
      w: round(b.w),
      h: round(b.h),
      rotationDeg: b.p.rotationYDeg,
    })),
    labels: labels.map((l) => ({
      x: round(l.x + ox),
      y: round(l.y + oy),
      text: l.text,
      ...(l.leader && {
        leader: { x1: round(l.leader.x1 + ox), y1: round(l.leader.y1 + oy), x2: round(l.leader.x2 + ox), y2: round(l.leader.y2 + oy) },
      }),
    })),
  };
}
