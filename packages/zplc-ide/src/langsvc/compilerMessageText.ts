/**
 * A message of the compiler in the language of the interface, for the places that show it (Problems, the markers of the
 * editor, the notice of a failed build). The compiler, the command line and the Tool API speak English; the messages with a
 * template in the catalog are recognised by their English text. Any other is shown as it is, over the Spanish sentence of its code.
 */
import { ERROR_CODE_TABLE, isErrorCode } from '@zplc/compiler';
import type { Locale } from '../i18n';
import { compilerMessageEn } from '../i18n/catalog/compilerMessage';
import { translate } from '../i18n/translate';

type CatalogKey = keyof typeof compilerMessageEn;
/** What goes before a message: the file, or the element of a diagram. */
type PlaceKey = Extract<CatalogKey, `compiler.at.${string}`>;
export type TemplateKey = Exclude<CatalogKey, PlaceKey | 'compiler.generatedPosition'>;

/** The end of the file stands where a text of the program would be: it takes that place in the templates. */
const END = "'el final del archivo'";
const withEnd = (message: string): string => message.replace('got the end of the file', `got ${END}`);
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

/** What goes before a message, translated; undefined when some of it has no text in the catalog. */
function placeText(before: string, locale: Locale): string | undefined {
  if (before === '') return '';
  for (const { key, pattern } of PLACES) {
    const match = pattern.exec(before);
    if (match?.index !== 0) continue;
    const rest = placeText(before.slice(match[0].length), locale);
    return rest === undefined ? undefined : translate(locale, key, match.groups) + rest;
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
export function compilerMessageText(message: string, locale: Locale, code?: string): string {
  if (locale === 'en') return message;
  const text = withEnd(message);
  const found = find(text, locale);
  if (found) {
    const { key, match, place } = found;
    // after it: what the compiler proposes, such as the nearest names, and the note about the generated text
    const after = text.slice(match.index + match[0].length).replace(POSITION, () => translate(locale, 'compiler.generatedPosition'));
    return `${place}${translate(locale, key, match.groups)}${after}`
      .replace(`de ${END}`, 'del final del archivo')
      .replace(END, 'el final del archivo');
  }
  // the reference page writes the words of the language between backticks; here they are plain
  return isErrorCode(code) ? `${message}\n${ERROR_CODE_TABLE[code].summary[locale].replaceAll('`', '')}` : message;
}
