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

  it('each wrong word of the review has gone from the whole catalog, and the word that stays is the one of the glossary', () => {
    const gone: Record<string, RegExp> = {
      'agregar, never añadir': /añad[aeií]/i,
      'enlazar a signal or a variable': /\basoci(ar|e) \{|F2 asigna|\bvínculo$/i,
      'TRUE and FALSE as the program writes them': /VERDADERO|FALSO|^verdadero$|^falso$/,
      'runtime, never entorno or tiempo de ejecución': /(entorno|tiempo) de ejecución/i,
      'trama, never frame': /\bframes?\b/i,
      'la terminal, el shell, las fuentes': /\bel terminal\b|\bla shell\b|\blos fuentes\b/i,
      'disposición of the window, never diseño': /\bdiseño\b/i,
      'paro de emergencia, as the part is called': /parada de emergencia/i,
      'aprobada and fallida': /superad[ao]/i,
      'solicitud, never petición': /(?<!re)petici[oó]n/i,
      'to latch is retener, enclavar is for interlocks': /\benclava[nr]?\b/i,
      'the simulation is not "el equipo"': /escenarios?( POSIX)? del equipo|equipo anfitrión/i,
      'Aprender is the name of the activity': /\bLearn\b/,
      'ciclos excedidos': /sobrepaso/i,
    };
    for (const [rule, words] of Object.entries(gone)) expect({ rule, found: saying(words) }).toEqual({ rule, found: [] });
  });

  it('Reset is "restablecer" and Restart is "reiniciar"', () => {
    for (const [key, text] of Object.entries(en) as Array<[keyof typeof es, string]>) {
      if (/\bRestart\b/.test(text)) expect({ key, text: es[key] }).toEqual({ key, text: expect.stringMatching(/reinici/i) });
      if (/^Reset\b/.test(text) && !/^(ld|editors)\./.test(key))
        expect({ key, text: es[key] }).toEqual({ key, text: expect.stringMatching(/restable/i) });
    }
  });

  it('in the plant, a part of the scene is a "componente" and an item on it is a "pieza"', () => {
    const parts = Object.keys(en).filter(
      (key) => /^plant(Editor|Scene)\./.test(key) && /\bparts?\b(?![[}])/i.test(en[key as keyof typeof en]),
    );
    expect(parts.length).toBeGreaterThan(10);
    for (const key of parts) expect({ key, text: es[key as keyof typeof es] }).toEqual({ key, text: expect.stringMatching(/componente/i) });
    expect(
      saying(
        /elemento/i,
        spanish.filter(([key]) => /^plant(\.|Editor|Scene)/.test(key)),
      ),
    ).toEqual([]);
  });

  it('the recorded matrices of the test results have Spanish words, but for the names of the two lamps', () => {
    const same = Object.keys(en).filter((key) => key.startsWith('recorded.') && es[key as keyof typeof es] === en[key as keyof typeof en]);
    expect(same).toEqual(['recorded.state.WALK', 'recorded.state.STOP', 'recorded.state.NORMAL']);
  });

  it('a count that can be 1 is not followed by a plural', () => {
    // these counts are over 1 or come with a list; a new one takes `.one` and `.other`, or says "Uses: 3"
    const accepted = [
      'workbench.editor.moreViolations',
      'deploy.',
      'search.truncated',
      'palette.more',
      'assistant.followUp',
      'settings.target.records',
      'mcp.selfCheck.ready',
      'fbd.input.atMost',
      'plant.scans',
    ];
    const wrong = (texts: readonly (readonly [string, string])[]) =>
      saying(/\{count\} [a-záéíóúñ]+s\b/i, texts).filter(
        (key) => !/\.other$/.test(key) && !accepted.some((prefix) => key.startsWith(prefix)),
      );
    expect(wrong(Object.entries(en))).toEqual([]);
    expect(wrong(spanish)).toEqual([]);
  });

  it('the live plant says the pace it has: PlantLivePanel polls every 100 ms and replays the scans in between', () => {
    expect(readFileSync(join(import.meta.dir, '../plants/PlantLivePanel.tsx'), 'utf8')).toContain('const POLL_MS = 100;');
    for (const text of [en['plant.hint'], es['plant.hint']]) {
      expect(text).toContain('100 ms');
      expect(text).not.toMatch(/once per scan|una vez por ciclo/);
    }
  });
});
