/**
 * The texts of the plant lessons say where a thing is by the belts and the names of the devices, never by a side of the picture: the
 * view opens from the side of the sensors (PL-05) and a person turns it at will. A direction of travel (moveLeft, forkLeft) has a left
 * and a right of its own and says from where they are seen. The description of an image is of that image, and is not read here.
 */
import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const LESSONS = join(import.meta.dir, '../../lessons');
const FILES = readdirSync(LESSONS)
  .filter((id) => id.startsWith('plant-'))
  .flatMap((id) => ['reading.en.md', 'reading.es.md', 'text.en.json', 'text.es.json'].map((name) => join(id, name)));

const SIDES = [
  /\b(left|right)(-hand)? (end|belt|line|side of the (view|picture|scene))\b/gi,
  /\bOn the (left|right), (an?|the|there)\b/g,
  /\bbelt (on|to) the (left|right)\b/gi,
  /\b(cinta|extremo|línea) (de la )?(izquierd|derech)[oa]\b/gi,
  /\bcinta de \w+ a la (izquierda|derecha)\b/gi,
  /(^|\. )A la (izquierda|derecha),/gm,
];
const sidesOf = (text: string): string[] => {
  const words = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  return SIDES.flatMap((side) => words.match(side) ?? []);
};

describe('PL-05 the words of the plant lessons hold from every side of the view', () => {
  it('no visible text places a device on the left or on the right of the picture', () => {
    expect(FILES.length).toBeGreaterThan(100);
    const found = FILES.flatMap((file) => sidesOf(readFileSync(join(LESSONS, file), 'utf8')).map((words) => `${file}: ${words}`));
    expect(found).toEqual([]);
  });

  it('knows the sentences it was written for, and leaves the description of an image alone', () => {
    for (const text of [
      'Boxes arrive on the infeed belt on the left, where a blade holds them.',
      'a lid arrives on the left belt',
      'On the left, an emitter places boxes',
      'desde el extremo izquierdo de una cinta',
      'por la cinta de entrada a la izquierda, donde',
      'una tapa llega por la cinta izquierda',
    ])
      expect([text, sidesOf(text).length]).toEqual([text, 1]);
    expect(sidesOf('![A belt from the left end to the right end](images/machine.en.png)')).toEqual([]);
  });
});
