/**
 * The letters of the engraved plates (PL-20): a single-stroke face like the one of an engraving machine, drawn as geometry, so a plate
 * is sharp at any distance and needs no texture (the low level has none). It holds the characters a part name may have
 * (contracts.ts: letters, digits and the underscore) and the space.
 */

/**
 * The strokes of each character: lines apart by '|', the points of a line by a space, each point its column (0 to 4) and its row. The
 * baseline is row 2, small letters reach row 6, capitals and digits row 8, and tails go down to row 0. One point repeated is a dot.
 */
const GLYPHS: Readonly<Record<string, string>> = {
  A: '02 28 42|14 34',
  B: '02 08 28 37 36 25 05|25 35 44 43 32 02',
  C: '47 38 18 07 03 12 32 43',
  D: '02 08 28 46 44 22 02',
  E: '48 08 02 42|05 35',
  F: '48 08 02|05 35',
  G: '47 38 18 07 03 12 32 43 45 25',
  H: '02 08|42 48|05 45',
  I: '22 28|12 32|18 38',
  J: '38 33 22 12 03',
  K: '02 08|48 05 42',
  L: '08 02 42',
  M: '02 08 25 48 42',
  N: '02 08 42 48',
  O: '18 07 03 12 32 43 47 38 18',
  P: '02 08 38 47 46 35 05',
  Q: '18 07 03 12 32 43 47 38 18|24 42',
  R: '02 08 38 47 46 35 05|25 42',
  S: '47 38 18 07 06 15 35 44 43 32 12 03',
  T: '08 48|28 22',
  U: '08 03 12 32 43 48',
  V: '08 22 48',
  W: '08 12 26 32 48',
  X: '02 48|08 42',
  Y: '08 25 48|25 22',
  Z: '08 48 02 42',
  a: '45 36 16 05 03 12 32 43|46 42',
  b: '08 02|05 16 36 45 43 32 12 03',
  c: '45 36 16 05 03 12 32 43',
  d: '48 42|45 36 16 05 03 12 32 43',
  e: '04 44 45 36 16 05 03 12 32 43',
  f: '38 27 22|16 36',
  g: '46 41 30 10 01|45 36 16 05 03 12 32 43',
  h: '08 02|05 16 36 45 42',
  i: '26 22|28 28',
  j: '36 31 20 10|38 38',
  k: '08 02|46 04 42',
  l: '28 22',
  m: '06 02|05 16 25 22|25 36 45 42',
  n: '06 02|05 16 36 45 42',
  o: '16 05 03 12 32 43 45 36 16',
  p: '06 00|05 16 36 45 43 32 12 03',
  q: '46 40|45 36 16 05 03 12 32 43',
  r: '06 02|04 26 36',
  s: '45 36 16 05 14 34 43 32 12 03',
  t: '18 13 22 32|06 36',
  u: '06 03 12 32 43|46 42',
  v: '06 22 46',
  w: '06 12 25 32 46',
  x: '02 46|06 42',
  y: '06 22|46 10',
  z: '06 46 02 42',
  '0': '18 07 03 12 32 43 47 38 18|13 37',
  '1': '17 28 22|12 32',
  '2': '07 18 38 47 46 02 42',
  '3': '07 18 38 47 46 35 44 43 32 12 03|15 35',
  '4': '32 38 04 44',
  '5': '48 08 05 35 44 43 32 12 03',
  '6': '47 38 18 07 03 12 32 43 44 35 05',
  '7': '08 48 12',
  '8': '18 07 06 15 35 46 47 38 18|15 04 03 12 32 43 44 35',
  '9': '03 12 32 43 47 38 18 07 06 15 45',
  _: '01 41',
};

/** The lines of each character and the columns it goes from and to, read once: a name is measured each time its part is drawn. */
const OUTLINES = new Map(
  Object.entries(GLYPHS).map(([c, glyph]) => {
    const lines = glyph.split('|').map((line) => line.split(' ').map((p) => [Number(p[0]), Number(p[1])] as const));
    const columns = lines.flat().map(([column]) => column);
    return [c, { lines, left: Math.min(...columns), right: Math.max(...columns) }] as const;
  }),
);

const [BASELINE, CAP] = [2, 6];
/** Between two characters, and the width of a stroke, in the units of the grid. */
const [GAP, STROKE, SPACE] = [1.7, 0.95, 2.5];

export type Stroke = readonly [ax: number, ay: number, bx: number, by: number];

/** The strokes of `text` with capitals `height` metres tall, about the middle of the text and of its capitals, and the width it takes. */
export function engrave(text: string, height: number): { strokes: Stroke[]; width: number; stroke: number } {
  const scale = height / CAP;
  const strokes: Array<[number, number, number, number]> = [];
  let x = 0;
  for (const c of text) {
    const glyph = OUTLINES.get(c);
    if (!glyph) {
      x += SPACE;
      continue;
    }
    const { lines, left, right } = glyph;
    for (const line of lines)
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1]!, line[i]!];
        strokes.push([x + a[0] - left, a[1], x + b[0] - left, b[1]]);
      }
    x += right - left + GAP;
  }
  const width = Math.max(0, x - GAP);
  const at = (px: number, py: number): [number, number] => [(px - width / 2) * scale, (py - BASELINE - CAP / 2) * scale];
  return {
    strokes: strokes.map(([ax, ay, bx, by]) => [...at(ax, ay), ...at(bx, by)]),
    width: (width + STROKE) * scale,
    stroke: STROKE * scale,
  };
}

/** The strokes as triangles in the plane of x and y (z 0, facing +z): each a strip with square ends, so corners close and a dot shows. */
export function engravedTriangles(text: string, height: number): Float32Array {
  const { strokes, stroke } = engrave(text, height);
  const out = new Float32Array(strokes.length * 18);
  const h = stroke / 2;
  strokes.forEach(([ax, ay, bx, by], i) => {
    const length = Math.hypot(bx - ax, by - ay);
    const [ux, uy] = length > 0 ? [((bx - ax) / length) * h, ((by - ay) / length) * h] : [h, 0];
    const corners = [
      [ax - ux + uy, ay - uy - ux],
      [bx + ux + uy, by + uy - ux],
      [bx + ux - uy, by + uy + ux],
      [ax - ux - uy, ay - uy + ux],
    ] as const;
    [0, 1, 2, 0, 2, 3].forEach((c, k) => out.set([...corners[c]!, 0], i * 18 + k * 3));
  });
  return out;
}
