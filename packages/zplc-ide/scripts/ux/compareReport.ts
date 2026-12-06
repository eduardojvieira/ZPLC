/**
 * The comparison of two runs, kept (owner rule 3 of L1254; spec 014 UXV-008):
 *
 *   bun run compare:uxv-report <run A> <run B> [--index <uxv-index.json>]
 *
 * Writes `compare-<shaA>-<shaB>.md` next to the index (index.ts; the default index when --index is absent), the shas being the
 * first nine characters of each run's build. It lists every capture whose picture changed under the rule of compare.ts, grouped
 * by surface, each surface with the findings of the index whose surfaces include it (merged ones left out), or "unnamed" (a
 * surface that changed and that no finding names is itself a finding), then the captures only one run has. Beside it,
 * `compare-<shaA>-<shaB>/` holds the paged pair sheets of the changed captures only (pair.ts). It refuses to overwrite either.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { defaultDir, type UxvIndex } from './index';
import { pairVerdicts, writePairSheets } from './pair';
import { assertFreshOut, escapeHtml } from './sheets';

const shaOf = (run: string) =>
  ((JSON.parse(readFileSync(join(run, 'manifest.json'), 'utf8')) as { build?: string }).build ?? 'unknown').slice(0, 9);

/** Writes the comparison and its pair sheets; returns the path of the markdown. */
export function compareReport(runA: string, runB: string, indexPath: string): string {
  const name = `compare-${shaOf(runA)}-${shaOf(runB)}`;
  const markdown = join(dirname(indexPath), `${name}.md`);
  const side = join(dirname(indexPath), name);
  if (existsSync(markdown) || existsSync(side)) throw new Error(`${markdown} or its folder already exists: nothing is overwritten`);
  assertFreshOut(side);
  const findings = existsSync(indexPath) ? (JSON.parse(readFileSync(indexPath, 'utf8')) as UxvIndex).findings : [];
  const { verdicts, changed, same, onlyBefore, onlyAfter } = pairVerdicts(runA, runB);

  const surfaces = [...new Set(changed.map((capture) => verdicts.get(capture)!.before.surface))].sort();
  const sections = surfaces.map((surface) => {
    const ids = findings.filter((f) => !f.mergedInto && f.surfaces.includes(surface)).map((f) => f.id);
    const lines = changed
      .filter((capture) => verdicts.get(capture)!.before.surface === surface)
      .map((capture) => `- ${capture}: ${verdicts.get(capture)!.text}`);
    return `## ${surface}\n\nNamed by: ${ids.length > 0 ? ids.join(', ') : 'unnamed (UXV-008)'}\n\n${lines.join('\n')}\n`;
  });
  const only = (title: string, list: string[]) => (list.length === 0 ? '' : `## ${title}\n\n${list.map((c) => `- ${c}`).join('\n')}\n\n`);
  writePairSheets(
    runA,
    runB,
    side,
    changed,
    verdicts,
    `<p>A: ${escapeHtml(runA)}<br>B: ${escapeHtml(runB)}</p><p>${changed.length} changed captures</p>`,
  );
  writeFileSync(
    markdown,
    `# Comparison of ${shaOf(runA)} and ${shaOf(runB)}\n\n- A: ${runA}\n- B: ${runB}\n- Index: ${indexPath}\n` +
      `- ${changed.length} changed, ${same.length} the same, ${onlyBefore.length} only in A, ${onlyAfter.length} only in B\n` +
      `- Side by side: ${name}/index.html\n\n${sections.join('\n')}\n${only('Only in A', onlyBefore)}${only('Only in B', onlyAfter)}`,
  );
  return markdown;
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({ args: Bun.argv.slice(2), options: { index: { type: 'string' } }, allowPositionals: true });
  const [a, b] = positionals;
  if (!a || !b) throw new Error('usage: bun run compare:uxv-report <run A> <run B> [--index <uxv-index.json>]');
  console.log(compareReport(resolve(a), resolve(b), resolve(values.index ?? join(defaultDir(), 'uxv-index.json'))));
}
