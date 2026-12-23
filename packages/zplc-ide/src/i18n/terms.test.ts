// The words of the interface that a person meets in more than one place: one word for one thing, and no sentence that stopped being true.
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import '../plant/core/plantCore';
import { catalogue } from '../plant/core/catalogue';
import { objectNameProblem } from '../project/newObject';
import { en } from './en';
import { es } from './es';

const spanish = Object.entries(es);
const saying = (words: RegExp, texts: readonly (readonly [string, string])[] = spanish) =>
  texts.filter(([, text]) => words.test(text)).map(([key]) => key);

describe('one word for one thing', () => {
  it('a breakpoint is a "punto de interrupción" in the menus, the messages and the list of keys', () => {
    expect(saying(/puntos? de parada/i)).toEqual([]);
    expect(readFileSync(join(import.meta.dir, '../editors/keymap.ts'), 'utf8')).not.toMatch(/puntos? de parada/i);
  });

  it('a pallet is a "tarima" and a BOOL is TRUE or FALSE in the descriptions of the parts, as in their names and signals', () => {
    const docs = catalogue.list().map((part) => [part.id, part.doc?.es ?? ''] as const);
    expect(docs.length).toBeGreaterThan(20);
    expect(saying(/palet[ae]s?\b|palés?\b|VERDADERO|FALSO/i, docs)).toEqual([]);
  });

  it('no message asks to choose zplc.json: the project is linked when it opens', () => {
    expect(saying(/choose zplc\.json/i, Object.entries(en))).toEqual([]);
    expect(saying(/elija zplc\.json/i)).toEqual([]);
  });

  it('the message about a name says what the rule accepts', () => {
    expect(objectNameProblem('_Pump', new Set())).toBeNull();
    expect(en['newObject.name.invalid']).toContain('start with a letter or an underscore');
    expect(es['newObject.name.invalid']).toContain('empiece con una letra o un guion bajo');
  });

  it('a raw value is "crudo" and SFC is "diagrama funcional secuencial", as in the glossary', () => {
    for (const key of ['plantEditor.rawMin', 'plantEditor.rawMax'] as const) expect(es[key]).toMatch(/^M\S+ crudo de /);
    expect(saying(/funciones secuenciales/i)).toEqual([]);
  });

  it('the live plant says the pace it has: PlantLivePanel polls every 100 ms and replays the scans in between', () => {
    expect(readFileSync(join(import.meta.dir, '../plants/PlantLivePanel.tsx'), 'utf8')).toContain('const POLL_MS = 100;');
    for (const text of [en['plant.hint'], es['plant.hint']]) {
      expect(text).toContain('100 ms');
      expect(text).not.toMatch(/once per scan|una vez por ciclo/);
    }
  });
});
