/**
 * A message of the compiler in the language of the interface, for the places that show it (Problems, the markers of the
 * editor, the notice of a failed build). The compiler, the command line and the Tool API speak English; the messages with a
 * template in the catalog are recognised by their English text and any other is returned as it is.
 */
import type { Locale } from '../i18n';
import { compilerMessageEn } from '../i18n/catalog/compilerMessage';
import { translate } from '../i18n/translate';

type TemplateKey = Exclude<keyof typeof compilerMessageEn, 'compiler.generatedPosition'>;

const POSITION = compilerMessageEn['compiler.generatedPosition'];

/** The template as a pattern: a marker is a word, and the second time it appears it is the same word. */
function pattern(template: string): RegExp {
  const seen = new Set<string>();
  const source = template
    .split(/\{(\w+)\}/)
    .map((part, index) => {
      if (index % 2 === 0) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (seen.has(part)) return `\\k<${part}>`;
      seen.add(part);
      return `(?<${part}>\\S+)`;
    })
    .join('');
  return new RegExp(source);
}

// in the order of the catalog: a text that begins like a longer one comes after it
const TEMPLATES = (Object.keys(compilerMessageEn) as Array<keyof typeof compilerMessageEn>)
  .filter((key): key is TemplateKey => key !== 'compiler.generatedPosition')
  .map((key) => ({ key, pattern: pattern(compilerMessageEn[key]) }));

/** The template of the catalog that `message` is written with, if any. */
export const matchedTemplate = (message: string): TemplateKey | undefined => TEMPLATES.find((each) => each.pattern.test(message))?.key;

export function compilerMessageText(message: string, locale: Locale): string {
  if (locale === 'en') return message;
  for (const { key, pattern } of TEMPLATES) {
    const match = pattern.exec(message);
    if (!match) continue;
    // what surrounds it is the element of a diagram, before, and the note about the generated text, after
    const after = message.slice(match.index + match[0].length).replace(POSITION, () => translate(locale, 'compiler.generatedPosition'));
    return `${message.slice(0, match.index)}${translate(locale, key, match.groups)}${after}`;
  }
  return message;
}
