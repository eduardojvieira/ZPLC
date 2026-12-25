/**
 * A message of the compiler in the language of the interface, for the places that show it (Problems, the markers of the
 * editor, the notice of a failed build). The compiler, the command line and the Tool API speak English; the messages with a
 * template in the catalog are recognised by their English text. Any other is shown as it is, over the Spanish sentence of its code.
 */
import { ERROR_CODE_TABLE, isErrorCode } from '@zplc/compiler';
import type { Locale } from '../i18n';
import { compilerMessageEn } from '../i18n/catalog/compilerMessage';
import { translate } from '../i18n/translate';
import type { ElementNames } from '../models/elementNames';
import { LD_BRANCH_SHAPE } from '../models/ldSupport';

type CatalogKey = keyof typeof compilerMessageEn;
/** What goes before a message: the file, or the element of a diagram. */
type PlaceKey = Extract<CatalogKey, `compiler.at.${string}`>;
export type TemplateKey = Exclude<CatalogKey, PlaceKey | 'compiler.generatedPosition'>;

/** The end of the file, or of what a person wrote in a chart, stands where a text of the program would be: it takes that place. */
const withEnd = (message: string): string =>
  message.replace(/got the end of the (file|text)/, (_, of) => `got 'el final del ${of === 'file' ? 'archivo' : 'texto'}'`);
const POSITION = compilerMessageEn['compiler.generatedPosition'];

/**
 * The template as a pattern: a marker between apostrophes is any text without them (also none), any other is one word, and the
 * second time it appears it is the same text. `…` is some words, or the last one.
 */
function pattern(template: string): RegExp {
  const seen = new Set<string>();
  const parts = template.split(/\{(\w+)\}/);
  const source = parts
    .map((part, index) => {
      if (index % 2 === 0)
        return part
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(/…$/, '\\S+')
          .replaceAll('…', '.+?');
      if (seen.has(part)) return `\\k<${part}>`;
      seen.add(part);
      const quoted = parts[index - 1]!.endsWith("'") && parts[index + 1]!.startsWith("'");
      return `(?<${part}>${quoted ? "[^']*" : '\\S+'})`;
    })
    .join('');
  return new RegExp(source);
}

const isPlace = (key: CatalogKey): key is PlaceKey => key.startsWith('compiler.at.');
const KEYS = Object.keys(compilerMessageEn) as CatalogKey[];
const compiled = <K extends CatalogKey>(keys: K[]) => keys.map((key) => ({ key, pattern: pattern(compilerMessageEn[key]) }));
// in the order of the catalog: a text that begins like a longer one comes after it
const TEMPLATES = compiled(KEYS.filter((key): key is TemplateKey => !isPlace(key) && key !== 'compiler.generatedPosition'));
const PLACES = compiled(KEYS.filter(isPlace));

/** The section of a variable by the word that the table of variables shows for it, not by the one of the file. */
function inWords(groups: Record<string, string> | undefined, locale: Locale): Record<string, string> | undefined {
  const section = /^(?:(local)|(input)s?|(output)s?)$/.exec(groups?.section ?? '');
  if (!section) return groups;
  const key = section[1] ? 'local' : section[2] ? 'inputs' : 'outputs';
  return { ...groups, section: translate(locale, `declare.section.${key}`) };
}

/** What goes before a message, translated; undefined when some of it has no text in the catalog. */
function placeText(before: string, locale: Locale): string | undefined {
  if (before === '') return '';
  for (const { key, pattern } of PLACES) {
    const match = pattern.exec(before);
    if (match?.index !== 0) continue;
    const rest = placeText(before.slice(match[0].length), locale);
    return rest === undefined ? undefined : translate(locale, key, inWords(match.groups, locale)) + rest;
  }
  return undefined;
}

function find(message: string, locale: Locale) {
  for (const { key, pattern } of TEMPLATES) {
    const match = pattern.exec(message);
    const place = match ? placeText(message.slice(0, match.index), locale) : undefined;
    if (match && place !== undefined) return { key, match, place };
  }
  return undefined;
}

/** The template of the catalog that `message` is written with, if any. */
export const matchedTemplate = (message: string): TemplateKey | undefined => find(withEnd(message), 'en')?.key;

/**
 * `code` is the code of the error. A message with no template takes two lines: the message as it is, which says what is wrong, and the
 * sentence of its code.
 */
export function compilerMessageText(full: string, locale: Locale, code?: string): string {
  // how a branch is written in the file is for an agent, which reads the message as the build gives it
  const message = full.replace(`; ${LD_BRANCH_SHAPE}`, '');
  if (locale === 'en') return message;
  const text = withEnd(message);
  const found = find(text, locale);
  if (found) {
    const { key, match, place } = found;
    // after it: what the compiler proposes, such as the nearest names, and the note about the generated text
    const after = text.slice(match.index + match[0].length).replace(POSITION, () => translate(locale, 'compiler.generatedPosition'));
    return `${place}${translate(locale, key, inWords(match.groups, locale))}${after}`
      .replace(/de 'el (final del (?:archivo|texto))'/, 'del $1')
      .replace(/'(el final del (?:archivo|texto))'/, '$1');
  }
  // the reference page writes the words of the language between backticks; here they are plain
  return isErrorCode(code) ? `${message}\n${ERROR_CODE_TABLE[code].summary[locale].replaceAll('`', '')}` : message;
}

/** A message about a diagram in the language of the interface, with its names in place of the ids of the file. */
export function diagramWords(message: string, names: ElementNames | undefined, locale: Locale, code?: string): string {
  // the catalog knows the message by the words of the build: it is translated first, and then the names go in
  const translated = locale === 'es' && matchedTemplate(message) !== undefined;
  const words = compilerMessageText(translated ? message : (names?.inMessage(message) ?? message), locale, code);
  return translated ? (names?.inSpanish(words) ?? words) : words;
}
