import type { PLCLanguage, ProgramSource } from '../compiler';

function normalizeProgramReference(name: string): string {
  return name.trim().toLowerCase();
}

function getProgramReferenceAliases(name: string): string[] {
  const normalized = normalizeProgramReference(name);
  const aliases = new Set<string>([normalized]);

  if (normalized.endsWith('.ld')) {
    aliases.add(`${normalized}.json`);
  } else if (normalized.endsWith('.fbd')) {
    aliases.add(`${normalized}.json`);
  } else if (normalized.endsWith('.sfc')) {
    aliases.add(`${normalized}.json`);
  } else if (normalized.endsWith('.ld.json')) {
    aliases.add(normalized.replace(/\.json$/i, ''));
  } else if (normalized.endsWith('.fbd.json')) {
    aliases.add(normalized.replace(/\.json$/i, ''));
  } else if (normalized.endsWith('.sfc.json')) {
    aliases.add(normalized.replace(/\.json$/i, ''));
  }

  return [...aliases];
}

function stripProgramFileSuffix(name: string): string {
  return name.replace(/\.(st|fbd|ld|sfc|il)(\.json)?$/i, '');
}

export function resolveProgramSource(
  programName: string,
  files: Iterable<{ name: string; path?: string; content: string; language: string }>,
): ProgramSource | null {
  const aliases = new Set(getProgramReferenceAliases(programName));

  for (const file of files) {
    if (aliases.has(normalizeProgramReference(file.name))) {
      return {
        name: stripProgramFileSuffix(file.name),
        content: file.content,
        language: file.language as PLCLanguage,
        sourceRef: file.path ?? file.name,
      };
    }
  }

  return null;
}

/**
 * What a build compiles, of the files directly in `src` and in the library folders: the program of every task, found in `src`,
 * and the Structured Text files that no task runs. The project is one compilation unit (CMP-042): what those declare is seen by
 * every program, and they are named by their path, which no task uses. `from` is the file each source was read from.
 */
export function buildSources<File extends { name: string; path: string; content: string; language: string; library?: string }>(
  tasks: ReadonlyArray<{ programs: readonly string[] }>,
  files: readonly File[],
) {
  const byPath = new Map(files.map((file) => [file.path, file]));
  const inSrc = files.filter((file) => file.library === undefined);
  const programs = [...new Set(tasks.flatMap((task) => task.programs))].flatMap((name) => {
    const source = resolveProgramSource(name, inSrc);
    const from = source?.sourceRef === undefined ? undefined : byPath.get(source.sourceRef);
    return source && from ? [{ ...source, name, sourceRef: from.path, from }] : [];
  });
  const run = new Set(programs.map((source) => source.sourceRef));
  const rest = files
    .filter((file) => file.language === 'ST' && !run.has(file.path))
    .map((from) => ({
      name: from.path,
      content: from.content,
      language: 'ST' as const,
      sourceRef: from.path,
      ...(from.library === undefined ? {} : { library: from.library }),
      from,
    }));
  return [...programs, ...rest];
}
