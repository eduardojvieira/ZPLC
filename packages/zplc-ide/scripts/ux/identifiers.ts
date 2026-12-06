/**
 * The identifiers a lesson declares (UXV-004, UXV-007), which the wrong-language detector reads as words of neither language:
 * the variables of the programs of its starter and solution projects (the VAR blocks of ST and IL, the `variables` of an LD or
 * FBD JSON), and in its reading, in either language, the VAR blocks of its ST and IL code and every inline code span that is one
 * identifier. "Start" in "Start enciende el ventilador" is then the input, not English.
 *
 * The names of its projects' programs (`lessonNames`: each file of src without its extensions, and every PROGRAM, FUNCTION_BLOCK
 * and FUNCTION it declares) are identifiers too, and the app shows them in its chrome as names (the place bar, the tabs), so
 * the detector reads them as names there as well: `Rack` of src/Rack.st is the program, not the English label.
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

/** The program and file names of a project: src/Rack.st gives Rack, PROGRAM Rack gives Rack. */
const pouNames = (project: string): string[] => {
  const src = join(IDE, 'projects', project, 'src');
  if (!existsSync(src)) return [];
  return readdirSync(src).flatMap((file) => {
    const text = /\.(st|il)$/i.test(file) ? readFileSync(join(src, file), 'utf8').replace(/\(\*[\s\S]*?\*\)/g, ' ') : '';
    return [
      file.slice(0, file.indexOf('.') > 0 ? file.indexOf('.') : file.length),
      ...[...text.matchAll(/\b(?:PROGRAM|FUNCTION_BLOCK|FUNCTION)\s+([A-Za-z_]\w*)/g)].map((match) => match[1]!),
    ];
  });
};

const readingNames = (markdown: string): string[] => [
  ...[...markdown.matchAll(/```(?:st|il)\n([\s\S]*?)```/g)].flatMap((fence) => declaredInText(fence[1]!)),
  ...[...markdown.matchAll(/(?<!`)`([A-Za-z_]\w*)`(?!`)/g)].map((span) => span[1]!),
];

let lessons: Lesson[] | undefined;
const cache = new Map<string, ReadonlySet<string>>();
const namesCache = new Map<string, ReadonlySet<string>>();
const lessonOf = (id: string): Lesson | undefined => {
  lessons ??= (JSON.parse(readFileSync(join(IDE, 'src', 'generated', 'lessonIndex.json'), 'utf8')) as { lessons: Lesson[] }).lessons;
  return lessons.find((candidate) => candidate.id === id);
};
const projectsOf = (lesson: Lesson | undefined): string[] =>
  lesson ? [lesson.starter?.project, lesson.solution?.project].filter((project): project is string => Boolean(project)) : [];

/** The program, POU and file names of the lesson's projects. */
export function lessonNames(id: string): ReadonlySet<string> {
  const known = namesCache.get(id);
  if (known) return known;
  const names = new Set(projectsOf(lessonOf(id)).flatMap(pouNames));
  namesCache.set(id, names);
  return names;
}

export function lessonIdentifiers(id: string): ReadonlySet<string> {
  const known = cache.get(id);
  if (known) return known;
  const lesson = lessonOf(id);
  const names = new Set([
    ...projectsOf(lesson).flatMap(programNames),
    ...lessonNames(id),
    ...(lesson ? [lesson.reading?.en ?? '', lesson.reading?.es ?? ''].flatMap(readingNames) : []),
  ]);
  cache.set(id, names);
  return names;
}
