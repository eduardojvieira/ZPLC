// The cut of 2.1.0 (specs/014-zplc-2-1-release-quality/cut-plan.md): the tag goes on the docs commit D that carries the
// captures, not on the candidate C. This is the stop of guards a and b of the plan:
//   a. D differs from C only in:
//      - pictures under docs/static/img/ (.png, .webp, .jpg, .jpeg) whose bytes really are PNG, WebP or JPEG;
//      - docs/static/img/manifest.json;
//      - the data of the run of the landing page in docs/static/img/landing/run/, with the hashes the manifest records: its
//        videos (.webm, .mp4), whose bytes really are WebM or MP4, and run.json, its times;
//      - text files under docs/ whose every hunk removes only `capture-pending:` marker lines and blank lines, and adds
//        blank lines and, for each removed marker, at most one line that shows its picture, in one of the forms of
//        PICTURE_LINES and nothing else on the line.
//      No mode change, no type change (a symbolic link, a submodule), no binary page. Anything else stops the cut.
//   b. Every picture that D adds or changes is recorded in the manifest as captured from C; the version the manifest records
//      is the version of C's package.json, and that version is a release, not an rc.
//
//   bun tools/ci/release/check-cut.ts --candidate <C> --docs <D>
// It prints `git diff --name-status C D`, then every problem; it exits 1 when there is one. It diffs from the root of the
// repository, whatever the working folder.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';

export const MANIFEST = 'docs/static/img/manifest.json';
const IMAGE_DIR = 'docs/static/img/';
const IMAGE = /^docs\/static\/img\/.+\.(png|webp|jpe?g)$/;
/** What a capture command writes beside its pictures (`data` of the manifest): these files and no other. */
const DATA = /^docs\/static\/img\/landing\/run\/(run\.json|plant-(light|dark)\.(webm|mp4))$/;
/** The first bytes of a video, by its extension. */
const VIDEO_BYTES: Record<string, (bytes: Buffer) => boolean> = {
  webm: (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
  mp4: (b) => b.subarray(4, 8).toString('latin1') === 'ftyp',
};
const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;
const FILE_MODE = '100644';
/** A blank line: nothing but ASCII spaces and tabs (a no-break space or a byte order mark is content). */
const BLANK = /^[ \t]*$/;
/** A whole marker line, as the pages and the landing sources write it: a JSX comment or a line comment. */
const MARKER = String.raw`capture-pending:[ \t]*(\S+)(?:[ \t]+\([^()]*\))?`;
const MARKER_LINE = new RegExp(String.raw`^[ \t]*(?:\{/\*[ \t]*${MARKER}[ \t]*\*/\}|//[ \t]*${MARKER})[ \t]*$`);
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/**
 * The lines that show a picture, the whole line: a Markdown image (`![alt](/img/<picture>)`, as the pages show the copied
 * pictures of what is new), a JSX image through useBaseUrl, and the data entry of the landing content (`shot: '<picture>',`).
 */
const PICTURE_LINES = (picture: string) => [
  new RegExp(`^!\\[[^\\[\\]()<>{}\`\\\\]*\\]\\(/img/${escape(picture)}\\)$`),
  new RegExp(`^[ \\t]*<img src=\\{useBaseUrl\\('/img/${escape(picture)}'\\)\\} alt="[^"<>{}\\\\]*" />$`),
  new RegExp(`^[ \\t]*[A-Za-z]+: '${escape(picture)}',$`),
];
const JPEG = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const PICTURE_BYTES: Record<string, (bytes: Buffer) => boolean> = {
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  webp: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
  jpg: JPEG,
  jpeg: JPEG,
};

export interface CutResult {
  ok: boolean;
  listing: string[];
  problems: string[];
}

const run = (cwd: string, args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 });
const git = (cwd: string, ...args: string[]) => run(cwd, args).toString();

/** The hunks of one file's `-U0` diff, each as its removed and added lines. */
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

/** True when the diff has hunks and each only removes markers, putting back at most one picture line per marker. */
function onlyLosesMarkers(diff: string): boolean {
  const all = hunks(diff);
  return (
    all.length > 0 &&
    all.every(({ removed, added }) => {
      const pictures: string[] = [];
      for (const line of removed) {
        if (BLANK.test(line)) continue;
        const marker = MARKER_LINE.exec(line);
        if (!marker) return false;
        pictures.push(marker[1] ?? marker[2]!);
      }
      return added.every((line) => {
        if (BLANK.test(line)) return true;
        // each marker is shown at most once: its picture is used up by the line that shows it
        const index = pictures.findIndex((picture) => PICTURE_LINES(picture).some((form) => form.test(line)));
        if (index < 0) return false;
        pictures.splice(index, 1);
        return true;
      });
    })
  );
}

export function checkCut(cwd: string, candidate: string, docs: string): CutResult {
  const top = git(cwd, 'rev-parse', '--show-toplevel').trim();
  const c = git(top, 'rev-parse', '--verify', '--end-of-options', `${candidate}^{commit}`).trim();
  const d = git(top, 'rev-parse', '--verify', '--end-of-options', `${docs}^{commit}`).trim();
  const problems: string[] = [];
  try {
    git(top, 'merge-base', '--is-ancestor', c, d);
  } catch {
    problems.push(`${d} does not descend from the candidate ${c}`);
  }

  // --no-renames lists both paths of a move, so a file moved into docs/ is seen where it came from
  const listing = git(top, 'diff', '--name-status', '--no-renames', c, d).split('\n').filter(Boolean);
  // `:<old mode> <new mode> <old blob> <new blob> <status>` then the path, NUL separated
  const raw = git(top, 'diff', '--raw', '--no-renames', '--no-abbrev', '-z', c, d).split('\0');
  const changedPictures: string[] = [];
  const dataSha256 = new Map<string, string>();
  for (let at = 0; at + 1 < raw.length; at += 2) {
    const [oldMode, newMode, , blob, status] = raw[at]!.slice(1).split(' ') as [string, string, string, string, string];
    const path = raw[at + 1]!;
    const modes = [status !== 'A' && oldMode, status !== 'D' && newMode].filter(Boolean);
    if (status === 'T' || modes.some((mode) => mode !== FILE_MODE)) {
      problems.push(`${path}: changes the mode or the type of the file`);
      continue;
    }
    if (IMAGE.test(path)) {
      if (status === 'D') continue;
      const isPicture = PICTURE_BYTES[path.slice(path.lastIndexOf('.') + 1)]!;
      if (isPicture(run(top, ['cat-file', 'blob', blob]))) changedPictures.push(path.slice(IMAGE_DIR.length));
      else problems.push(`${path}: is not a PNG, WebP or JPEG picture`);
      continue;
    }
    if (path === MANIFEST && status !== 'D') continue;
    if (DATA.test(path) && status !== 'D') {
      const bytes = run(top, ['cat-file', 'blob', blob]);
      const file = path.slice(IMAGE_DIR.length);
      if (VIDEO_BYTES[path.slice(path.lastIndexOf('.') + 1)]?.(bytes) === false) {
        problems.push(`${path}: is not a WebM or MP4 video`);
        continue;
      }
      changedPictures.push(file);
      dataSha256.set(file, createHash('sha256').update(bytes).digest('hex'));
      continue;
    }
    const page = status === 'M' && path.startsWith('docs/');
    const spec = `:(literal)${path}`;
    // a binary file shows `-` in --numstat and no hunk in the diff: it is refused, not passed for having no hunk
    const text = page && !git(top, 'diff', '--numstat', '--no-renames', c, d, '--', spec).startsWith('-');
    const diff = text ? git(top, 'diff', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', c, d, '--', spec) : '';
    if (text && onlyLosesMarkers(diff)) continue;
    problems.push(
      page
        ? `${path}: a hunk changes more than a capture-pending marker and the line that shows its picture`
        : `${path}: not a docs image, the capture manifest or a page that loses its marker`,
    );
  }

  // guard b: the pictures D brings were captured from C, at the version of C, and that version is a release
  const version = (JSON.parse(git(top, 'show', `${c}:package.json`)) as { version: string }).version;
  if (!RELEASE_VERSION.test(version))
    problems.push(`package.json: the candidate is version ${version}; the captures must show a release version, not an rc`);
  if (changedPictures.length > 0) {
    type Entry = { file: string; commit?: string; sha256?: string };
    let manifest: { commit?: string; productVersion?: string; images?: Entry[]; data?: Entry[] } = {};
    try {
      manifest = JSON.parse(git(top, 'show', `${d}:${MANIFEST}`));
    } catch {
      problems.push(`${MANIFEST}: D brings pictures and has no readable manifest`);
    }
    if (manifest.productVersion !== version)
      problems.push(`${MANIFEST}: the captures record version ${manifest.productVersion}, the candidate is ${version}`);
    for (const file of changedPictures) {
      const sha256 = dataSha256.get(file);
      const image = (sha256 ? manifest.data : manifest.images)?.find((entry) => entry.file === file);
      const from = image?.commit ?? manifest.commit;
      if (!image) problems.push(`${MANIFEST}: ${file} is not listed`);
      else if (sha256 && image.sha256 !== sha256) problems.push(`${IMAGE_DIR}${file}: differs from what the manifest records`);
      else if (from !== c) problems.push(`${MANIFEST}: ${file} was captured from ${from}, not from the candidate ${c}`);
    }
  }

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
