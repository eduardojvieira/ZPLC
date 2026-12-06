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
  labels: readonly { x: number; y: number; text: string }[];
}

/** The size of a label in drawing units, and the width of its text by a generous estimate (no font metrics outside a page). */
export const LABEL_FONT_PX = 14;
export const labelWidth = (text: string) => text.length * LABEL_FONT_PX * 0.62;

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

/**
 * Where each name goes (UXV F-088): under its part, else over it, right of it, left of it, then one line further down or up each
 * time, the first place that no name already placed and no part covers; else the first that no name covers. Centred on `x`, its
 * baseline at `y`.
 */
function placeLabels(boxes: readonly { cx: number; cy: number; w: number; h: number; text: string }[]) {
  const parts: Box[] = boxes.map((b) => ({ left: b.cx - b.w / 2, right: b.cx + b.w / 2, top: b.cy - b.h / 2, bottom: b.cy + b.h / 2 }));
  const placed: Box[] = [];
  return boxes.map((b) => {
    const width = labelWidth(b.text);
    const below = b.cy + b.h / 2 + LABEL_STEP;
    const above = b.cy - b.h / 2 - LABEL_GAP;
    const beside = b.cy + LABEL_FONT_PX / 2;
    const candidates: [number, number][] = [
      [b.cx, below],
      [b.cx, above],
      [b.cx + b.w / 2 + LABEL_GAP + width / 2, beside],
      [b.cx - b.w / 2 - LABEL_GAP - width / 2, beside],
    ];
    for (let k = 1; k <= boxes.length; k++) candidates.push([b.cx, below + k * LABEL_STEP], [b.cx, above - k * LABEL_STEP]);
    const box = ([x, y]: [number, number]): Box => ({ left: x - width / 2, right: x + width / 2, top: y - LABEL_FONT_PX, bottom: y });
    const free = (c: [number, number]) => !placed.some((p) => overlaps(p, box(c)));
    // With one line per part, a place free of names is always among the candidates; the last one is a guard only.
    const at =
      candidates.find((c) => free(c) && !parts.some((p) => overlaps(p, box(c)))) ??
      candidates.find(free) ??
      candidates[candidates.length - 1]!;
    placed.push(box(at));
    return { x: at[0], y: at[1], text: b.text, box: box(at) };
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
    labels: labels.map((l) => ({ x: round(l.x + ox), y: round(l.y + oy), text: l.text })),
  };
}
