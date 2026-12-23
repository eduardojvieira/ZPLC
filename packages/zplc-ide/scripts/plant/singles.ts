import { frames } from './stage';

/** `count` frames drawn and waited for one at a time, after the same warm-up as the product's. */
export async function singles(draw: () => number | null, count = 60): Promise<number[]> {
  const out: number[] = [];
  for (let warmed = 0, batches = 0; out.length < count && batches < 4000; batches++) {
    await frames(1);
    for (let spent = 0; spent < 8 && out.length < count;) {
      const ms = draw();
      if (ms === null || !(ms > 0)) return out;
      spent += ms;
      if (warmed < 250) warmed += ms;
      else out.push(ms);
    }
  }
  return out;
}
