// The words of the glossary for a part of a scene ("componente") and for an item that travels on the plant ("pieza"), on the Spanish pages.
// terms.test.ts reads the catalogs; here each Spanish block is read beside its English one, because "pieza" is right for an item.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, setDefaultTimeout } from 'bun:test';

import { markdownFiles } from './check_doc_claims';

setDefaultTimeout(60_000);

const ROOT = new URL('../../', import.meta.url).pathname;
const EN = 'docs/docs/';
const ES = 'docs/i18n/es/docusaurus-plugin-content-docs/current/';
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

/** The paragraphs, headings, list items and table rows of a page, each with its line. */
function blocks(page: string): { line: number; text: string }[] {
  const out: { line: number; text: string }[] = [];
  let open = false;
  page.split('\n').forEach((text, at) => {
    if (!text.trim()) open = false;
    else if (!open || /^\s*(\||[-*] |\d+\. |#)/.test(text)) {
      out.push({ line: at + 1, text });
      open = true;
    } else out.at(-1)!.text += ` ${text}`;
  });
  return out;
}

const PART_CALLED_PIEZA = /referencia de piezas|\bpiezas? (del catálogo|desviador)/i;

/** The lines of a Spanish page where a part is called "pieza", or where an item of the plant is called "elemento". */
function wrongWords(english: string, spanish: string, plant: boolean): number[] {
  const [en, es] = [blocks(english), blocks(spanish)];
  const paired = en.length === es.length;
  return es
    .filter(({ text }, at) => {
      // a link, an anchor and an identifier keep their old names
      const words = text.replace(/\{#[^}]*\}|\]\([^)]*\)|id="[^"]*"|contar piezas/g, '');
      if (PART_CALLED_PIEZA.test(words)) return true;
      if (!paired) return false;
      const other = en[at]!.text;
      if (/\bpiezas?\b/i.test(words) && !/\b(items?|pieces?|workpieces?|blanks?)\b/i.test(other)) return true;
      return plant && /\belementos?\b/i.test(words) && !/\belements?\b/i.test(other);
    })
    .map(({ line }) => line);
}

describe('a part is a "componente" and an item is a "pieza" on the Spanish pages', () => {
  it('finds the two wrong words, and leaves the right ones', () => {
    const page = (row: string) => `# T\n\n${row}\n`;
    const found = (en: string, es: string) => wrongWords(page(en), page(es), true);
    expect(found('- A part has a name.', '- Una pieza tiene un nombre.')).toEqual([3]);
    expect(found('- An item has a colour.', '- Un elemento tiene un color.')).toEqual([3]);
    expect(found('- The [parts reference](a.md), one item each.', '- La [referencia de piezas](a.md), una pieza cada una.')).toEqual([3]);
    expect(found('- A part moves an item.', '- Un componente mueve una pieza.')).toEqual([]);
    expect(found('## Completion parts', '## Componentes de completado {#piezas-de-completado}')).toEqual([]);
  });

  it('the labels of the sidebar have the word too', () => {
    const labels = JSON.parse(read(`${ES.slice(0, -1)}.json`)) as Record<string, { message: string }>;
    expect(Object.keys(labels).length).toBeGreaterThan(10);
    const wrong = Object.entries(labels).filter(([key, { message }]) => /\bpiezas?\b/i.test(message) && !/\bitems?\b/i.test(key));
    expect(wrong.map(([key]) => key)).toEqual([]);
  });

  it('no page outside the course has them', () => {
    // the course says "parts" for what a line makes, and the wiring page of a lesson repeats its title, as the table of a kit does
    const pages = markdownFiles(ROOT, ES.slice(0, -1))
      .map((path) => path.slice(path.indexOf(ES) + ES.length))
      .filter((path) => !/^learn\/|^reference\/learner-kits\/[^/]+\//.test(path) && existsSync(join(ROOT, EN, path)));
    expect(pages.length).toBeGreaterThan(100);
    const wrong = pages.flatMap((path) =>
      wrongWords(read(EN + path), read(ES + path), path.startsWith('plant/')).map((line) => `${path}:${line}`),
    );
    expect(wrong).toEqual([]);
  });
});
