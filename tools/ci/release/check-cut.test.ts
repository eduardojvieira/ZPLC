// The cut of 2.1.0 (specs/014-zplc-2-1-release-quality/cut-plan.md, guards a and b): the docs commit D that carries the
// captures differs from the candidate C only in docs images, the capture manifest and pages that lose a capture-pending
// marker, each marker replaced at most by the line that shows its picture; the manifest names C for every picture D brings,
// and C carries a release version, not an rc.
import { afterAll, describe, expect, it } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

import { checkCut } from './check-cut';

const base = join(process.env.TMPDIR ?? join(homedir(), '.cache', 'zplc-tmp'), 'cut-guard-');
mkdirSync(dirname(base), { recursive: true });
const root = mkdtempSync(base);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false'];
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', [...identity, ...args], { cwd, stdio: 'pipe' }).toString().trim();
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
const manifest = (commit: string, images: { file: string; commit?: string }[]) =>
  `${JSON.stringify({ schemaVersion: 1, commit, productVersion: '2.1.0', images }, null, 2)}\n`;

/** A repository at the candidate C: a release version, a page and a landing source with markers, an old manifest. */
function candidate(version = '2.1.0'): { cwd: string; c: string } {
  const cwd = mkdtempSync(join(root, 'repo-'));
  git(cwd, 'init', '-q', '-b', 'main');
  write(cwd, 'package.json', `{ "version": "${version}" }\n`);
  write(cwd, 'tools/x.ts', 'export {};\n');
  write(cwd, PAGE, page(MARKER));
  write(cwd, SOURCE, `<div>\n  {/* capture-pending: learn/lesson-checked-en.png (PUB-003) */}\n</div>\n`);
  write(cwd, MANIFEST, manifest('1f4e025ad397aae3a8384e480bb3a9fd6b46e2eb', [{ file: 'tutorials/a.png' }]));
  write(cwd, 'docs/static/img/tutorials/a.png', new Uint8Array([1, 2, 3]));
  return { cwd, c: commitAll(cwd, 'candidate') };
}

/** The captures of D: two pictures, the manifest naming C, each marker replaced by the line that shows its picture. */
function captures(cwd: string, c: string) {
  write(cwd, 'docs/static/img/screens/plant-activity-en.png', new Uint8Array([4, 5]));
  write(cwd, 'docs/static/img/learn/lesson-checked-en.png', new Uint8Array([6, 7]));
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
    expect(result.problems).toEqual([
      `${PAGE}: a hunk changes more than a capture-pending marker and the line that shows its picture`,
    ]);
  });

  it('stops on a marker replaced by a line that shows another picture', () => {
    const { cwd, c } = candidate();
    captures(cwd, c);
    write(cwd, PAGE, page('![The Plant view](/img/screens/plant-map-editor-en.png)'));
    const result = checkCut(cwd, c, commitAll(cwd, 'wrong picture'));
    expect(result.problems).toEqual([
      `${PAGE}: a hunk changes more than a capture-pending marker and the line that shows its picture`,
    ]);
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

  it('stops when the candidate carries a prerelease version (guard b)', () => {
    const { cwd, c } = candidate('2.1.0-rc.1');
    captures(cwd, c);
    const result = checkCut(cwd, c, commitAll(cwd, 'captures'));
    expect(result.problems).toEqual([
      'package.json: the candidate is version 2.1.0-rc.1; the captures must show a release version, not an rc',
    ]);
  });

  it('stops when D does not descend from C', () => {
    const { cwd, c } = candidate();
    git(cwd, 'checkout', '-q', '--orphan', 'other');
    const d = commitAll(cwd, 'unrelated');
    expect(checkCut(cwd, c, d).problems).toContain(`${d} does not descend from the candidate ${c}`);
  });
});
