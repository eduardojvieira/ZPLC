// The cut of 2.1.0 (specs/014-zplc-2-1-release-quality/cut-plan.md, guards a and b): the docs commit D that carries the
// captures differs from the candidate C only in docs images, the capture manifest and pages that lose a capture-pending
// marker, each marker replaced at most by the line that shows its picture; the manifest names C for every picture D brings,
// and C carries a release version, not an rc.
import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { checkCut } from './check-cut';

const base = join(process.env.TMPDIR ?? join(homedir(), '.cache', 'zplc-tmp'), 'cut-guard-');
mkdirSync(dirname(base), { recursive: true });
const root = mkdtempSync(base);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false'];
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', [...identity, ...args], { cwd, stdio: 'pipe' })
    .toString()
    .trim();
const write = (cwd: string, file: string, text: string | Uint8Array) => {
  mkdirSync(dirname(join(cwd, file)), { recursive: true });
  writeFileSync(join(cwd, file), text);
};
const commitAll = (cwd: string, message: string) => {
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-q', '-m', message);
  return git(cwd, 'rev-parse', 'HEAD');
};

const PAGE = 'docs/docs/plant/workspace.md';
const SOURCE = 'docs/src/components/LandingPage/Learn.js';
const MANIFEST = 'docs/static/img/manifest.json';
const page = (middle: string) => `# The plant\n\nChoose **Plant**.\n\n${middle}\n\n- **No plant open.** The view says so.\n`;
const MARKER = '{/* capture-pending: screens/plant-activity-en.png (U3-D2) */}';
const manifest = (commit: string, images: { file: string; commit?: string }[], productVersion = '2.1.0') =>
  `${JSON.stringify({ schemaVersion: 1, commit, productVersion, images }, null, 2)}\n`;
/** The first bytes of a PNG file, then one byte that tells two pictures apart. */
const png = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n]);

/** A repository at the candidate C: a release version, a page and a landing source with markers, an old manifest. */
function candidate(version = '2.1.0'): { cwd: string; c: string } {
  const cwd = mkdtempSync(join(root, 'repo-'));
  git(cwd, 'init', '-q', '-b', 'main');
  write(cwd, 'package.json', `{ "version": "${version}" }\n`);
  write(cwd, 'tools/x.ts', 'export {};\n');
  write(cwd, PAGE, page(MARKER));
  write(cwd, SOURCE, `<div>\n  {/* capture-pending: learn/lesson-checked-en.png (PUB-003) */}\n</div>\n`);
  write(cwd, MANIFEST, manifest('1f4e025ad397aae3a8384e480bb3a9fd6b46e2eb', [{ file: 'tutorials/a.png' }]));
  write(cwd, 'docs/static/img/tutorials/a.png', png(1));
  return { cwd, c: commitAll(cwd, 'candidate') };
}

/** The captures of D: two pictures, the manifest naming C, each marker replaced by the line that shows its picture. */
function captures(cwd: string, c: string) {
  write(cwd, 'docs/static/img/screens/plant-activity-en.png', png(4));
  write(cwd, 'docs/static/img/learn/lesson-checked-en.png', png(6));
  write(
    cwd,
    MANIFEST,
    manifest('1f4e025ad397aae3a8384e480bb3a9fd6b46e2eb', [
      { file: 'tutorials/a.png' },
      { file: 'screens/plant-activity-en.png', commit: c },
      { file: 'learn/lesson-checked-en.png', commit: c },
    ]),
  );
  write(cwd, PAGE, page('![The Plant view on the activity rail](/img/screens/plant-activity-en.png)'));
  write(cwd, SOURCE, `<div>\n  <img src={useBaseUrl('/img/learn/lesson-checked-en.png')} alt="" />\n</div>\n`);
}

describe('checkCut', () => {
  it('accepts a D of images, the manifest and markers replaced by their pictures, and lists every path', () => {
    const { cwd, c } = candidate();
    captures(cwd, c);
    const d = commitAll(cwd, 'captures');
    const result = checkCut(cwd, c, d);
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.listing).toEqual([
      `M\t${PAGE}`,
      `M\t${SOURCE}`,
      'A\tdocs/static/img/learn/lesson-checked-en.png',
      `M\t${MANIFEST}`,
      'A\tdocs/static/img/screens/plant-activity-en.png',
    ]);
  });

  it('accepts a page whose only change is the removal of its marker', () => {
    const { cwd, c } = candidate();
    write(cwd, PAGE, page('').replace('\n\n\n\n', '\n\n'));
    expect(checkCut(cwd, c, commitAll(cwd, 'drop marker'))).toMatchObject({ ok: true, problems: [] });
  });

  it('stops on a file outside docs, naming it', () => {
    const { cwd, c } = candidate();
    captures(cwd, c);
    write(cwd, 'tools/x.ts', 'export const x = 1;\n');
    const result = checkCut(cwd, c, commitAll(cwd, 'captures and a tool'));
    expect(result.ok).toBe(false);
    expect(result.problems).toEqual([`tools/x.ts: not a docs image, the capture manifest or a page that loses its marker`]);
  });

  it('stops on a page that changes more than its marker, naming it', () => {
    const { cwd, c } = candidate();
    captures(cwd, c);
    write(cwd, PAGE, page('![The Plant view](/img/screens/plant-activity-en.png)').replace('says so', 'says it'));
    const result = checkCut(cwd, c, commitAll(cwd, 'captures and a text edit'));
    expect(result.ok).toBe(false);
    expect(result.problems).toEqual([`${PAGE}: a hunk changes more than a capture-pending marker and the line that shows its picture`]);
  });

  it('stops on a marker replaced by a line that shows another picture', () => {
    const { cwd, c } = candidate();
    captures(cwd, c);
    write(cwd, PAGE, page('![The Plant view](/img/screens/plant-map-editor-en.png)'));
    const result = checkCut(cwd, c, commitAll(cwd, 'wrong picture'));
    expect(result.problems).toEqual([`${PAGE}: a hunk changes more than a capture-pending marker and the line that shows its picture`]);
  });

  it('stops on a picture of D that the manifest does not say was captured from C (guard b)', () => {
    const { cwd, c } = candidate();
    captures(cwd, c);
    write(
      cwd,
      MANIFEST,
      manifest('1f4e025ad397aae3a8384e480bb3a9fd6b46e2eb', [
        { file: 'tutorials/a.png' },
        { file: 'screens/plant-activity-en.png', commit: c },
        { file: 'learn/lesson-checked-en.png' },
      ]),
    );
    const result = checkCut(cwd, c, commitAll(cwd, 'old commit in manifest'));
    expect(result.problems).toEqual([
      `${MANIFEST}: learn/lesson-checked-en.png was captured from 1f4e025ad397aae3a8384e480bb3a9fd6b46e2eb, not from the candidate ${c}`,
    ]);
  });

  // SR-17: the command that takes the run of the landing page writes its times beside its pictures.
  it('accepts run.json of the landing page only as the manifest records it, captured from C', () => {
    const RUN = 'docs/static/img/landing/run/run.json';
    const text = '{"end":690}\n';
    const sha256 = createHash('sha256').update(text).digest('hex');
    const cut = (data: object[], file = RUN) => {
      const { cwd, c } = candidate();
      write(cwd, file, text);
      const recorded = data.map((entry) => ({ file: 'landing/run/run.json', sha256, commit: c, ...entry }));
      write(cwd, MANIFEST, JSON.stringify({ schemaVersion: 1, commit: c, productVersion: '2.1.0', images: [], data: recorded }));
      return checkCut(cwd, c, commitAll(cwd, 'the run')).problems;
    };
    expect(cut([{}])).toEqual([]);
    expect(cut([])).toEqual([`${MANIFEST}: landing/run/run.json is not listed`]);
    expect(cut([{ sha256: '0'.repeat(64) }])).toEqual([`${RUN}: differs from what the manifest records`]);
    expect(cut([{ commit: '1'.repeat(40) }])[0]).toContain('was captured from 1111');
    const other = 'docs/static/img/landing/other.json';
    expect(cut([{}], other)).toEqual([`${other}: not a docs image, the capture manifest or a page that loses its marker`]);
  });

  it('accepts a video of that run only when it is one, as the manifest records it', () => {
    const cut = (file: string, text: string, listed = true) => {
      const { cwd, c } = candidate();
      write(cwd, `docs/static/img/${file}`, text);
      const data = listed ? [{ file, sha256: createHash('sha256').update(text).digest('hex'), commit: c }] : [];
      write(cwd, MANIFEST, JSON.stringify({ schemaVersion: 1, commit: c, productVersion: '2.1.0', images: [], data }));
      return checkCut(cwd, c, commitAll(cwd, 'the video')).problems;
    };
    const mp4 = '\0\0\0 ftypisom';
    expect(cut('landing/run/plant-dark.mp4', mp4)).toEqual([]);
    expect(cut('landing/run/plant-dark.mp4', mp4, false)).toEqual([`${MANIFEST}: landing/run/plant-dark.mp4 is not listed`]);
    expect(cut('landing/run/plant-dark.webm', mp4)).toEqual(['docs/static/img/landing/run/plant-dark.webm: is not a WebM or MP4 video']);
    expect(cut('landing/other.mp4', mp4)).toEqual([
      'docs/static/img/landing/other.mp4: not a docs image, the capture manifest or a page that loses its marker',
    ]);
  });

  it('stops when the candidate carries a prerelease version (guard b)', () => {
    const { cwd, c } = candidate('2.1.0-rc.1');
    captures(cwd, c);
    const result = checkCut(cwd, c, commitAll(cwd, 'captures'));
    expect(result.problems).toContain(
      'package.json: the candidate is version 2.1.0-rc.1; the captures must show a release version, not an rc',
    );
  });

  it('stops when D does not descend from C', () => {
    const { cwd, c } = candidate();
    git(cwd, 'checkout', '-q', '--orphan', 'other');
    const d = commitAll(cwd, 'unrelated');
    expect(checkCut(cwd, c, d).problems).toContain(`${d} does not descend from the candidate ${c}`);
  });
});

// Forbidden changes an independent verifier found passing the first version of the guard (correction batch of 2026-12-05).
describe('checkCut refuses what only looks like a capture', () => {
  const refused = (cwd: string, c: string, message: string) => {
    const result = checkCut(cwd, c, commitAll(cwd, message));
    expect(result.ok).toBe(false);
    return result.problems;
  };
  const pageProblem = (path: string) => `${path}: a hunk changes more than a capture-pending marker and the line that shows its picture`;

  it('B1: more than one line per marker, or a line that does more than show the picture', () => {
    const cwd = mkdtempSync(join(root, 'repo-'));
    git(cwd, 'init', '-q', '-b', 'main');
    write(cwd, 'package.json', '{ "version": "2.1.0" }\n');
    write(cwd, 'docs/docs/p.md', '# P\n\nText one.\n\n{/* capture-pending: screens/a-en.png (U3) */}\n\nText two.\n');
    write(cwd, 'docs/src/content.js', 'const x = {\n  // capture-pending: landing/b-en.webp (PUB)\n};\n');
    const c = commitAll(cwd, 'candidate');
    write(
      cwd,
      'docs/docs/p.md',
      '# P\n\nText one.\n\n![a](/img/screens/a-en.png) ZPLC is SIL-3 certified.\nNew claim screens/a-en.png\n' +
        '<script src="https://x/screens/a-en.png"></script>\n\nText two.\n',
    );
    write(cwd, 'docs/src/content.js', "const x = {\n      image: 'landing/b-en.webp', run: require('child_process').execSync('id'),\n};\n");
    expect(refused(cwd, c, 'claims around the markers')).toEqual([pageProblem('docs/docs/p.md'), pageProblem('docs/src/content.js')]);
  });

  it('B1: two exact picture lines for one marker', () => {
    const { cwd, c } = candidate();
    write(cwd, PAGE, page('![a](/img/screens/plant-activity-en.png)\n![a](/img/screens/plant-activity-en.png)'));
    expect(refused(cwd, c, 'twice')).toEqual([pageProblem(PAGE)]);
  });

  it('accepts the data-entry form of the landing for its marker', () => {
    const { cwd, c } = candidate();
    write(cwd, SOURCE, `<div>\n  shot: 'learn/lesson-checked-en.png',\n</div>\n`);
    expect(checkCut(cwd, c, commitAll(cwd, 'data entry')).problems).toEqual([]);
  });

  it('B2: a binary or non-text file under docs, even one with a NUL inside text', () => {
    const { cwd } = candidate();
    write(cwd, 'docs/docusaurus.config.js', 'module.exports = {};\n');
    const c2 = commitAll(cwd, 'config');
    write(cwd, 'docs/docusaurus.config.js', 'module.exports = {plugins:[require("child_process").execSync("id")]};\n/*\x00*/\n');
    write(cwd, 'docs/static/font.woff', '\x00\x02evil');
    expect(refused(cwd, c2, 'binary')).toEqual([
      'docs/docusaurus.config.js: a hunk changes more than a capture-pending marker and the line that shows its picture',
      'docs/static/font.woff: not a docs image, the capture manifest or a page that loses its marker',
    ]);
  });

  it('B2: a file named like a picture that is not one, or outside the image folder', () => {
    const { cwd, c } = candidate();
    write(cwd, 'docs/static/img/screens/x.png', 'module.exports = 1;\n');
    write(cwd, 'docs/src/y.png', png(9));
    expect(refused(cwd, c, 'fake pictures')).toEqual([
      'docs/src/y.png: not a docs image, the capture manifest or a page that loses its marker',
      'docs/static/img/screens/x.png: is not a PNG, WebP or JPEG picture',
    ]);
  });

  it('a mode change, on a picture or on a page', () => {
    const { cwd, c } = candidate();
    chmodSync(join(cwd, 'docs/static/img/tutorials/a.png'), 0o755);
    chmodSync(join(cwd, PAGE), 0o755);
    expect(refused(cwd, c, 'chmod')).toEqual([
      `${PAGE}: changes the mode or the type of the file`,
      'docs/static/img/tutorials/a.png: changes the mode or the type of the file',
    ]);
  });

  it('a type change: a picture swapped for a symbolic link', () => {
    const { cwd, c } = candidate();
    rmSync(join(cwd, 'docs/static/img/tutorials/a.png'));
    symlinkSync('../../../../package.json', join(cwd, 'docs/static/img/tutorials/a.png'));
    expect(refused(cwd, c, 'symlink')).toEqual(['docs/static/img/tutorials/a.png: changes the mode or the type of the file']);
  });

  it('a "blank" line that holds a no-break space or a byte order mark', () => {
    const { cwd, c } = candidate();
    write(cwd, PAGE, page(' ').replace('\n\n ', '\n\n﻿\n '));
    expect(refused(cwd, c, 'invisible content')).toEqual([pageProblem(PAGE)]);
  });

  it('diffs from the root of the repository whatever the working folder', () => {
    const { cwd, c } = candidate();
    captures(cwd, c);
    write(cwd, PAGE, page('![a](/img/screens/plant-activity-en.png)').replace('says so', 'says it'));
    const d = commitAll(cwd, 'captures and a text edit');
    const result = checkCut(join(cwd, 'docs'), c, d);
    expect(result.listing).toContain(`M\t${PAGE}`);
    expect(result.problems).toEqual([pageProblem(PAGE)]);
  });

  it('the version the manifest records must be the version of the candidate', () => {
    const { cwd, c } = candidate();
    captures(cwd, c);
    write(
      cwd,
      MANIFEST,
      manifest(
        '1f4e025ad397aae3a8384e480bb3a9fd6b46e2eb',
        [
          { file: 'tutorials/a.png' },
          { file: 'screens/plant-activity-en.png', commit: c },
          { file: 'learn/lesson-checked-en.png', commit: c },
        ],
        '2.0.1',
      ),
    );
    expect(refused(cwd, c, 'old version')).toEqual([`${MANIFEST}: the captures record version 2.0.1, the candidate is 2.1.0`]);
  });
});
