import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodePng } from '../ux/compare';
import { classifyDifference } from './stepCapture';
const F = Bun.argv[2]!;
const pairs: Array<[string, string]> = [['dev-en', 'packaged-en'], ['dev-es', 'packaged-es'], ['dev-en', 'dev-en-repeat']];
for (const [ra, rb] of pairs) {
  const ma = JSON.parse(readFileSync(join(F, ra, 'manifest.json'), 'utf8')).captures;
  const mb = new Map(JSON.parse(readFileSync(join(F, rb, 'manifest.json'), 'utf8')).captures.map((c: any) => [c.name, c]));
  for (const a of ma) {
    const b: any = mb.get(a.name);
    if (!b) continue;
    const A = decodePng(readFileSync(join(F, ra, a.file))), B = decodePng(readFileSync(join(F, rb, b.file)));
    const k = classifyDifference(A, B, [...a.live, ...b.live], a.boxes);
    if (k.kind !== 'to explain') continue;
    for (const r of k.regions) {
      let n = 0, mx = 0;
      for (let y = r.rect.y; y < r.rect.y + r.rect.height; y++) for (let x = r.rect.x; x < r.rect.x + r.rect.width; x++) {
        const i = (y * A.width + x) * 4; const d = Math.max(...[0, 1, 2].map((c) => Math.abs(A.data[i + c]! - B.data[i + c]!)));
        if (d) { n++; mx = Math.max(mx, d); }
      }
      console.log(`${ra}~${rb}\t${a.name}\t${r.rect.x},${r.rect.y} ${r.rect.width}x${r.rect.height}\tn=${n} max=${mx}\t${r.under.slice(-90)}`);
    }
  }
}
