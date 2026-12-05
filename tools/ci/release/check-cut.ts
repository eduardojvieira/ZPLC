// The cut of 2.1.0 (specs/014-zplc-2-1-release-quality/cut-plan.md): the tag goes on the docs commit D that carries the
// captures, not on the candidate C. This is the stop of guards a and b of the plan:
//   a. D differs from C only in docs images, the capture manifest and pages that lose a `capture-pending:` marker. Per hunk,
//      every removed line is a marker or blank, and every added line is blank or names the picture of a marker that the
//      same hunk removes (the line that shows it). Anything else stops the cut.
//   b. Every picture that D adds or changes is recorded in the manifest as captured from C, and C carries a release version
//      (2.1.0), not an rc, so the captures show the version that ships.
//
//   bun tools/ci/release/check-cut.ts --candidate <C> --docs <D>
// It prints `git diff --name-status C D`, then every problem; it exits 1 when there is one.
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';

export const MANIFEST = 'docs/static/img/manifest.json';
const IMAGE = /^docs\/static\/img\/.+\.(png|webp|jpe?g)$/;
const MARKER = /capture-pending:\s*(\S+)/;
const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;

export interface CutResult {
  ok: boolean;
  listing: string[];
  problems: string[];
}

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 }).toString();

/** The hunks of one file's diff, each as its removed and added lines. */
function hunks(diff: string): { removed: string[]; added: string[] }[] {
  const found: { removed: string[]; added: string[] }[] = [];
  for (const line of diff.split('\n')) {
    if (line.startsWith('@@')) found.push({ removed: [], added: [] });
    else if (found.length === 0) continue;
    else if (line.startsWith('-')) found.at(-1)!.removed.push(line.slice(1));
    else if (line.startsWith('+')) found.at(-1)!.added.push(line.slice(1));
  }
  return found;
}

/** True when each hunk only removes markers and puts back, at most, the lines that show their pictures. */
function onlyLosesMarkers(diff: string): boolean {
  return hunks(diff).every(({ removed, added }) => {
    const pictures: string[] = [];
    for (const line of removed) {
      if (line.trim() === '') continue;
      const marker = MARKER.exec(line);
      if (!marker) return false;
      pictures.push(marker[1]!);
    }
    return added.every((line) => line.trim() === '' || pictures.some((picture) => line.includes(picture)));
  });
}

export function checkCut(cwd: string, candidate: string, docs: string): CutResult {
  const c = git(cwd, 'rev-parse', '--verify', '--end-of-options', `${candidate}^{commit}`).trim();
  const d = git(cwd, 'rev-parse', '--verify', '--end-of-options', `${docs}^{commit}`).trim();
  const problems: string[] = [];
  try {
    git(cwd, 'merge-base', '--is-ancestor', c, d);
  } catch {
    problems.push(`${d} does not descend from the candidate ${c}`);
  }

  // --no-renames lists both paths of a move, so a file moved into docs/ is seen where it came from
  const listing = git(cwd, 'diff', '--name-status', '--no-renames', c, d).split('\n').filter(Boolean);
  const changedPictures: string[] = [];
  for (const entry of listing) {
    const [status, path] = entry.split('\t') as [string, string];
    if (IMAGE.test(path)) {
      if (status !== 'D') changedPictures.push(path.slice('docs/static/img/'.length));
      continue;
    }
    if (path === MANIFEST && status !== 'D') continue;
    const page = status === 'M' && path.startsWith('docs/');
    if (page && onlyLosesMarkers(git(cwd, 'diff', '-U0', '--no-color', '--no-ext-diff', c, d, '--', path))) continue;
    problems.push(
      page
        ? `${path}: a hunk changes more than a capture-pending marker and the line that shows its picture`
        : `${path}: not a docs image, the capture manifest or a page that loses its marker`,
    );
  }

  // guard b: the pictures D brings were captured from C, and C is a release version
  if (changedPictures.length > 0) {
    let manifest: { commit?: string; images?: { file: string; commit?: string }[] } = {};
    try {
      manifest = JSON.parse(git(cwd, 'show', `${d}:${MANIFEST}`));
    } catch {
      problems.push(`${MANIFEST}: D brings pictures and has no readable manifest`);
    }
    for (const file of changedPictures) {
      const image = manifest.images?.find((entry) => entry.file === file);
      const from = image?.commit ?? manifest.commit;
      if (!image) problems.push(`${MANIFEST}: ${file} is not listed`);
      else if (from !== c) problems.push(`${MANIFEST}: ${file} was captured from ${from}, not from the candidate ${c}`);
    }
  }
  const version = (JSON.parse(git(cwd, 'show', `${c}:package.json`)) as { version: string }).version;
  if (!RELEASE_VERSION.test(version))
    problems.push(`package.json: the candidate is version ${version}; the captures must show a release version, not an rc`);

  return { ok: problems.length === 0, listing, problems };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { candidate: { type: 'string' }, docs: { type: 'string' } } });
  if (!values.candidate || !values.docs || values.candidate.startsWith('-') || values.docs.startsWith('-')) {
    console.error('usage: bun tools/ci/release/check-cut.ts --candidate <C> --docs <D>');
    process.exit(2);
  }
  const result = checkCut(process.cwd(), values.candidate, values.docs);
  console.log(result.listing.join('\n'));
  for (const problem of result.problems) console.error(`refused: ${problem}`);
  console.log(result.ok ? 'cut: D differs from C only in captures' : `cut: ${result.problems.length} problem(s); do not tag D`);
  process.exit(result.ok ? 0 : 1);
}
