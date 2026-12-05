/**
 * The identifiers a lesson declares (UXV-004, UXV-007), which the wrong-language detector reads as words of neither language:
 * the variables of the programs of its starter and solution projects (the VAR blocks of ST and IL, the `variables` of an LD or
 * FBD JSON), and in its reading, in either language, the VAR blocks of its ST and IL code and every inline code span that is one
 * identifier. "Start" in "Start enciende el ventilador" is then the input, not English.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const IDE = join(import.meta.dir, '..', '..');

interface Lesson {
  id: string;
  starter?: { project: string };
  solution?: { project: string };
  reading?: { en?: string; es?: string };
}

/** The names declared in the VAR ... END_VAR blocks of IEC 61131-3 text, comments left out. */
export function declaredInText(source: string): string[] {
  const text = source.replace(/\(\*[\s\S]*?\*\)/g, ' ').replace(/\/\/.*$/gm, ' ');
  const names: string[] = [];
  for (const block of text.matchAll(/\bVAR\w*\b([\s\S]*?)\bEND_VAR\b/g))
    for (const declaration of block[1]!.split(';')) {
      const head = /^\s*(?:CONSTANT\s+|RETAIN\s+)*([A-Za-z_]\w*(?:\s*,\s*[A-Za-z_]\w*)*)\s*(?:AT\s+%\S+\s*)?:(?!=)/.exec(declaration);
      if (head) names.push(...head[1]!.split(',').map((name) => name.trim()));
    }
  return names;
}

/** Every `name` under the `variables` of a JSON program. */
const declaredInJson = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.flatMap(declaredInJson)
    : value && typeof value === 'object'
      ? Object.entries(value).flatMap(([key, inner]) => (key === 'name' && typeof inner === 'string' ? [inner] : declaredInJson(inner)))
      : [];

const programNames = (project: string): string[] => {
  const src = join(IDE, 'projects', project, 'src');
  if (!existsSync(src)) return [];
  return readdirSync(src).flatMap((file) => {
    const text = readFileSync(join(src, file), 'utf8');
    if (file.endsWith('.json')) return declaredInJson((JSON.parse(text) as { variables?: unknown }).variables);
    return /\.(st|il)$/i.test(file) ? declaredInText(text) : [];
  });
};

const readingNames = (markdown: string): string[] => [
  ...[...markdown.matchAll(/```(?:st|il)\n([\s\S]*?)```/g)].flatMap((fence) => declaredInText(fence[1]!)),
  ...[...markdown.matchAll(/(?<!`)`([A-Za-z_]\w*)`(?!`)/g)].map((span) => span[1]!),
];

let lessons: Lesson[] | undefined;
const cache = new Map<string, ReadonlySet<string>>();

export function lessonIdentifiers(id: string): ReadonlySet<string> {
  const known = cache.get(id);
  if (known) return known;
  lessons ??= (JSON.parse(readFileSync(join(IDE, 'src', 'generated', 'lessonIndex.json'), 'utf8')) as { lessons: Lesson[] }).lessons;
  const lesson = lessons.find((candidate) => candidate.id === id);
  const names = new Set(
    lesson
      ? [
          ...[lesson.starter?.project, lesson.solution?.project].flatMap((project) => (project ? programNames(project) : [])),
          ...[lesson.reading?.en ?? '', lesson.reading?.es ?? ''].flatMap(readingNames),
        ]
      : [],
  );
  cache.set(id, names);
  return names;
}
