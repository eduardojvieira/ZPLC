import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'bun:test';

import { catalogue } from '../../packages/zplc-ide/src/plant/core/catalogue.ts';
import '../../packages/zplc-ide/src/plant/core/plantCore.ts'; // registers the shipped parts into the catalogue

import type { PartDefinition } from '../../packages/zplc-ide/src/plant/contracts.ts';
import { PARTS, outputsFor, pagesFor } from './plant-parts-reference';
import { LANGS, staleOutputs, type Lang } from './reference-lib';

const headings = (text: string) => [...text.matchAll(/^(#{2,6}) /gm)].map((m) => m[1]!.length);
const rows = (text: string) =>
  text
    .split('\n')
    .filter((l) => l.startsWith('|'))
    .map((l) => l.split(' | ').length);

/** The index, with a table for each family; and the whole reference, the index and the pages of the families one after the other. */
const indexBody = (parts: readonly PartDefinition[], lang: Lang) => pagesFor(parts)[0]!.body(lang);
const command = (lang: Lang) => (lang === 'es' ? 'orden' : 'command');
const partsBody = (parts: readonly PartDefinition[], lang: Lang) =>
  pagesFor(parts)
    .map((page) => page.body(lang))
    .join('\n');

describe('PRT-002 parts reference generated from the part definitions', () => {
  it('SR-20 each family has its page, and an old link to a part lands on its row of the index, which leads to the part', () => {
    const [index, ...families] = pagesFor(PARTS);
    expect(index!.path).toBe('plant/parts.md');
    expect(families.map((page) => page.path)).toEqual(
      ['items', 'sources', 'conveyors', 'flow', 'sensors', 'panel', 'process', 'manipulators', 'stations'].map(
        (family) => `plant/parts/${family}.md`,
      ),
    );
    expect(index!.body('en')).toContain(
      '| <Section id="two-axis-pick-and-place" to="/docs/plant/parts/manipulators#two-axis-pick-and-place">' +
        'Two-axis pick and place</Section> | `pick-place` | ',
    );
    expect(index!.body('es')).toContain('<Section id="sensor-óptico-difuso" to="/docs/plant/parts/sensors#sensor-óptico-difuso">');
    for (const lang of LANGS) {
      expect(index!.body(lang).match(/<Section id="/g)?.length).toBe(PARTS.length);
      for (const part of PARTS) {
        const page = families.find((family) => family.path === `plant/parts/${part.family}.md`);
        expect(page!.body(lang)).toContain(`## ${part.names[lang]}\n`);
      }
    }
    for (const { file, content } of outputsFor(PARTS)) {
      const imports = content.includes("\nimport Link from '@docusaurus/Link';\n") && content.includes('scrollMarginTop');
      expect({ file, imports }).toEqual({ file, imports: file.endsWith('plant/parts.md') });
      // the contents of a family page are its parts, not `Settings`, `Signals` and `Fault actions` again for each
      const short = content.includes('\ntoc_max_heading_level: 2\n');
      expect({ file, short }).toEqual({ file, short: !file.endsWith('plant/parts.md') });
    }
  });

  it('PRT-002 the reference lists every catalogue part with its signals, ranges and fault actions', () => {
    expect(PARTS.length).toBeGreaterThan(0);
    for (const lang of LANGS) {
      const body = partsBody(PARTS, lang);
      for (const part of PARTS) {
        expect(body).toContain(`\`${part.id}\``);
        expect(body).toContain(part.names[lang]);
        for (const [key, field] of Object.entries(part.config)) {
          expect(body).toContain(`\`${key}\``);
          if (field.min !== undefined) expect(body).toContain(String(field.min));
          if (field.max !== undefined) expect(body).toContain(String(field.max));
        }
        for (const action of part.actions) expect(body).toContain(`\`${action}\``);
        const sample = { id: 'x', part: part.id, name: 'Name', position: [0, 0, 0], rotationYDeg: 0, config: {} } as const;
        for (const s of part.signals(sample as never)) {
          const short = s.name.replace(/^Name\./, '');
          expect(body).toContain(`| \`${short}\` | ${s.direction === 'command' ? command(lang) : 'sensor'} | ${s.type} |`);
        }
      }
    }
  });

  it('PRT-002 --check fails when a part definition changes and the page does not', () => {
    const root = mkdtempSync(join(tmpdir(), 'parts-ref-'));
    for (const { file, content } of outputsFor(PARTS)) {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), content);
    }
    expect(staleOutputs(outputsFor(PARTS), root)).toEqual([]);
    const changed: PartDefinition[] = [{ ...PARTS[0]!, actions: [...PARTS[0]!.actions, 'newFault'] }, ...PARTS.slice(1)];
    expect(staleOutputs(outputsFor(changed), root).length).toBe(2);
  });

  it('SR-19 the Spanish tables name the kind of a setting and the direction of a signal in Spanish', () => {
    expect(partsBody(PARTS, 'es')).not.toMatch(/\| (?:number|enum|boolean|command) \|/);
  });

  it('SR-19 the short text of a part in the index says more than its name', () => {
    for (const lang of LANGS) {
      for (const part of PARTS) {
        const row = indexBody([part], lang)
          .split('\n')
          .find((line) => line.includes(`\`${part.id}\``))!;
        const text = row.split(' | ').at(-1)!.replace(/ \|$/, '');
        const words =
          text
            .toLowerCase()
            .replace(part.names[lang].toLowerCase(), '')
            .match(/[\p{L}\d.,]{2,}/gu) ?? [];
        expect({ part: part.id, lang, text, says: words.length > 2 }).toEqual({ part: part.id, lang, text, says: true });
      }
    }
  });

  it(
    'SR-19 the Spanish index calls an item "pieza" and a part "componente", as the application does, and has one name for the ' + 'pallet',
    () => {
      const text = (part: PartDefinition, lang: 'en' | 'es') => indexBody([part], lang).split('\n').at(-1)!.split(' | ').at(-1)!;
      for (const part of PARTS) {
        const [en, es] = [text(part, 'en'), text(part, 'es')];
        if (/\bitems?\b/i.test(en))
          expect({ part: part.id, es, says: /piezas?\b/i.test(es) && !/elementos?\b/i.test(es) }).toEqual({
            part: part.id,
            es,
            says: true,
          });
        expect(es).not.toMatch(/paleta|palé/i);
      }
      expect(
        text(
          PARTS.find(({ id }) => id === 'aligner')!,
          'en',
        ),
      ).toContain('square');
    },
  );

  it('PRT-002 English and Spanish pages have the same table structure', () => {
    expect(headings(partsBody(PARTS, 'es'))).toEqual(headings(partsBody(PARTS, 'en')));
    expect(rows(partsBody(PARTS, 'es'))).toEqual(rows(partsBody(PARTS, 'en')));
  });

  it('PRT-002 the parts reference orders a Process section after the shipped families and before the M3 ones', () => {
    const process: PartDefinition = { ...PARTS[0]!, id: 'zz-process', family: 'process' };
    const titles = { en: 'Process', es: 'Proceso' } as const;
    for (const lang of LANGS) {
      const body = indexBody([process, ...PARTS], lang);
      const at = body.indexOf(`## ${titles[lang]}`);
      expect(at).toBeGreaterThan(-1);
      expect(body.indexOf('`zz-process`')).toBeGreaterThan(at);
      const later = lang === 'es' ? ['Manipuladores', 'Estaciones'] : ['Manipulators', 'Stations'];
      for (const other of body.matchAll(/^## (.+)$/gm)) {
        if (other[1] === titles[lang]) continue;
        if (later.includes(other[1]!)) expect(other.index!).toBeGreaterThan(at);
        else expect(other.index!).toBeLessThan(at);
      }
    }
  });

  it('PRT-002 the reference lists the equations, the signal ranges and the variants of every process part', () => {
    const tank = PARTS.find((p) => p.id === 'tank')!;
    expect(tank).toBeDefined();
    for (const lang of LANGS) {
      const body = partsBody(PARTS, lang);
      expect(body).toContain(tank.equations![lang].split('\n')[0]!.slice(0, 20));
      expect(body).toContain('| `level` | sensor | REAL | m |');
      expect(body).toContain(lang === 'es' ? '0 a 1' : '0 to 1');
      const display = PARTS.find((p) => p.id === 'numeric-display')!;
      expect(display.names[lang]).toBeTruthy();
      expect(body).toContain('| `type` | `INT` |');
      expect(body).toContain('| `output` | `integer` |');
    }
    for (const id of ['selector-switch', 'emergency-stop', 'potentiometer', 'stack-light', 'numeric-display']) {
      expect(PARTS.map((p) => p.id)).toContain(id);
    }
  });

  it('PRT-002 the parts reference has a heading for every family of the contract in both languages', () => {
    const families = ['items', 'sources', 'conveyors', 'flow', 'sensors', 'panel', 'process', 'manipulators', 'stations'] as const;
    const titles = {
      en: ['Items', 'Sources', 'Conveyors', 'Flow', 'Sensors', 'Panel', 'Process', 'Manipulators', 'Stations'],
      es: ['Piezas {#piezas}', 'Fuentes', 'Transportadores', 'Flujo', 'Sensores', 'Panel', 'Proceso', 'Manipuladores', 'Estaciones'],
    } as const;
    const stand = families.map((family): PartDefinition => ({ ...PARTS[0]!, id: `zz-${family}`, family }));
    for (const lang of LANGS) {
      const body = indexBody(stand, lang);
      expect([...body.matchAll(/^## (.+)$/gm)].map((m) => m[1])).toEqual([...titles[lang]]);
    }
  });

  it('PRT-002 the reference lists the manipulator and station parts with their variants, ranges and equations', () => {
    for (const id of ['pick-place', 'gantry', 'layer-palletizer', 'lid', 'base']) expect(PARTS.map((p) => p.id)).toContain(id);
    for (const lang of LANGS) {
      const body = partsBody(PARTS, lang);
      for (const family of ['manipulators', 'stations'] as const) {
        const heading = { manipulators: ['Manipulators', 'Manipuladores'], stations: ['Stations', 'Estaciones'] }[family][
          lang === 'es' ? 1 : 0
        ];
        expect(body).toContain(`## ${heading}`);
      }
      expect(body).toContain('| `variant` | `numeric` |');
      expect(body).toContain('| `variant` | `numeric` | xSet REAL, ySet REAL, xPos REAL, yPos REAL');
      expect(body).toContain('| `layerReady` | sensor | BOOL |');
      expect(body).toContain('### ' + (lang === 'es' ? 'Ecuaciones' : 'Equations'));
    }
  });

  it('PRT-002 the generator PARTS has exactly the ids the catalogue registers', async () => {
    // Every `*Parts` array any part file exports; the generator must list all of them (K9 registers them in the core).
    const dir = new URL('../../packages/zplc-ide/src/plant/core/parts/', import.meta.url);
    const files = [...new Bun.Glob('*.ts').scanSync(dir.pathname)].filter((f) => !f.endsWith('.test.ts'));
    const exported = new Set<string>();
    for (const f of files) {
      const mod = (await import(new URL(f, dir).href)) as Record<string, unknown>;
      for (const [name, value] of Object.entries(mod)) {
        if (/Parts$/.test(name) && Array.isArray(value)) for (const d of value as PartDefinition[]) exported.add(d.id);
      }
    }
    const ids = PARTS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...exported].sort());
    for (const d of catalogue.list()) expect(ids).toContain(d.id);
  });

  it('PRT-002 the reference lists the M4 parts with their ranges, variants and fault actions', () => {
    const wanted: Record<string, string[]> = {
      workpiece: [],
      'sensor-inductive': ['stuckOn', 'stuckOff'],
      'sensor-capacitive': ['stuckOn', 'stuckOff'],
      'sensor-colour': ['wrongColour'],
      'light-array': ['readingStuck', 'readingOffset'],
      scale: ['readingStuck', 'readingOffset'],
      'vision-sensor': ['blind', 'misread'],
      pusher: ['stuck'],
      'diverter-arm': ['stuck'],
      'chain-transfer': ['liftStuck', 'stall', 'jam'],
      turntable: ['turnStuck', 'stall', 'jam'],
    };
    for (const lang of LANGS) {
      const body = partsBody(PARTS, lang);
      for (const [id, actions] of Object.entries(wanted)) {
        expect(PARTS.map((p) => p.id)).toContain(id);
        expect(body).toContain(`\`${id}\``);
        for (const a of actions) expect(body).toContain(`\`${a}\``);
      }
      expect(body).toContain('| `height` | sensor | REAL | m |');
      expect(body).toContain('| `weight` | sensor | REAL | kg |');
      expect(body).toContain('| `code` | sensor | INT |');
      expect(body).toContain(lang === 'es' ? '15 a 35' : '15 to 35');
      expect(body).toContain(lang === 'es' ? '| `vary` | lista |' : '| `vary` | enum |');
      expect(body).toContain(lang === 'es' ? '| `acceptsCode` | número |' : '| `acceptsCode` | number |');
    }
  });

  it('PRT-002 the reference lists the M5 parts with their ranges, variants and fault actions', () => {
    const wanted: Record<string, string[]> = {
      lift: ['stuck', 'stall', 'levelStuckOff'],
      'stacker-crane': ['stuckX', 'stuckY', 'forkStuck', 'loadedStuckOff', 'beltStall'],
      'machining-centre': ['doorStuck', 'cycleSlow', 'readyStuckOff', 'stall'],
      'limit-switch': ['stuckOn', 'stuckOff'],
      aligner: ['stuck'],
      chute: [],
    };
    for (const lang of LANGS) {
      const body = partsBody(PARTS, lang);
      for (const [id, actions] of Object.entries(wanted)) {
        expect(PARTS.map((p) => p.id)).toContain(id);
        expect(body).toContain(`\`${id}\``);
        for (const a of actions) expect(body).toContain(`\`${a}\``);
      }
      expect(body).toContain(`| \`bay\` | ${command(lang)} | INT | bay |`);
      expect(body).toContain(`| \`level\` | ${command(lang)} | INT | level |`);
      expect(body).toContain(lang === 'es' ? '| `tiltDeg` | número |' : '| `tiltDeg` | number |');
    }
  });
});
