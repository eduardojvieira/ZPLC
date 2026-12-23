import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';

import { SCENE_INDEX } from '../../packages/zplc-ide/src/generated/sceneIndex';
import {
  captureCommandOf,
  checkManifest,
  failingProblems,
  GALLERY_SCENES,
  imageSize,
  imagesOf,
  JOURNEY,
  LEARN_JOURNEY,
  journeyPassed,
  pendingCaptures,
  pngSize,
  RECORDED_DIR,
  sceneCaptureArguments,
  sceneFile,
  sceneFrame,
  staticPathOf,
  type Manifest,
  type RecordedImage,
} from './capture-screenshots';
import { LANDING_RUN_FILES } from './landing-run';

/** A PNG that is only its signature and a header: enough to carry a size. */
function png(width: number, height: number, tag = 0): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes[32] = tag;
  return bytes;
}
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

const first = png(1440, 900, 1);
const manifest = (
  images = [{ file: 'tutorials/a.png', step: 'A', sha256: digest(first), bytes: first.length, width: 1440, height: 900 }],
): Manifest => ({
  schemaVersion: 1,
  command: 'bun run docs:screenshots',
  journey: JOURNEY,
  commit: 'a'.repeat(40),
  worktreeClean: true,
  productVersion: '2.0.0',
  images,
});
const files = new Map<string, Uint8Array>([['docs/static/img/tutorials/a.png', first]]);
const read = (path: string) => files.get(path);

describe('documentation screenshots: a page shows only captured pictures (DOC-013)', () => {
  it('reads the size of a PNG from its header and refuses a file that is not one', () => {
    expect(pngSize(png(1440, 900))).toEqual({ width: 1440, height: 900 });
    expect(() => pngSize(new Uint8Array([1, 2, 3]))).toThrow('not a PNG');
  });

  it('finds the images a page shows, and none that a code block only quotes', () => {
    const text = [
      '![One](/img/tutorials/a.png)',
      '',
      '```md',
      '![Quoted](/img/tutorials/quoted.png)',
      '```',
      '',
      'Text ![Two](/img/b.svg "title") and [a link](/img/c.png) and `![code](/img/d.png)`.',
    ].join('\n');
    expect(imagesOf(text)).toEqual(['/img/tutorials/a.png', '/img/b.svg']);
    expect(staticPathOf('/img/tutorials/a.png')).toBe('docs/static/img/tutorials/a.png');
    expect(staticPathOf('https://example.org/x.png')).toBeUndefined();
    // the fragment that picks a colour mode is not part of the path
    expect(staticPathOf('/img/editors/st-en-dark.png#gh-dark-mode-only')).toBe('docs/static/img/editors/st-en-dark.png');
  });

  it('accepts a page whose images are all listed, with the bytes and the size the manifest recorded', () => {
    const pages = [{ page: 'docs/docs/p.md', text: '![A](/img/tutorials/a.png)\n' }];
    expect(checkManifest(manifest(), pages, read, ['docs/static/img/tutorials/a.png'])).toEqual([]);
  });

  it('fails a page that shows an image outside the manifest, whatever it shows', () => {
    const pages = [{ page: 'docs/docs/p.md', text: '![Mock](/img/hero.png)\n![Remote](https://example.org/screen.png)\n' }];
    const problems = checkManifest(manifest(), pages, read, []);
    expect(problems.map((problem) => problem.message)).toEqual([
      expect.stringContaining('/img/hero.png, which the manifest does not list'),
      expect.stringContaining('https://example.org/screen.png, which is not an image of docs/static/img'),
    ]);
  });

  it('fails a picture that was edited or replaced after it was captured', () => {
    const changed = new Map(files).set('docs/static/img/tutorials/a.png', png(1440, 900, 2));
    expect(
      checkManifest(manifest(), [], (path) => changed.get(path), ['docs/static/img/tutorials/a.png']).map((problem) => problem.message),
    ).toEqual([expect.stringContaining('differs from the one the manifest recorded')]);
    const resized = png(800, 600, 1);
    const entry = manifest([
      { file: 'tutorials/a.png', step: 'A', sha256: digest(resized), bytes: resized.length, width: 1440, height: 900 },
    ]);
    expect(checkManifest(entry, [], () => resized, ['docs/static/img/tutorials/a.png'])[0]!.message).toContain(
      'is 800x600, the manifest says 1440x900',
    );
  });

  it('fails a picture in the folder that the manifest does not list, and a listed picture that is missing', () => {
    expect(
      checkManifest(manifest(), [], read, ['docs/static/img/tutorials/a.png', 'docs/static/img/tutorials/drawn.png']).map(
        (problem) => problem.where,
      ),
    ).toEqual(['docs/static/img/tutorials/drawn.png']);
    expect(checkManifest(manifest(), [], () => undefined, [])[0]!.message).toContain('is listed and is not in docs/static/img');
  });

  it('fails an editor picture that the manifest does not list, as it does a tutorial picture (DOC-006)', () => {
    expect(
      checkManifest(manifest(), [], read, ['docs/static/img/tutorials/a.png', 'docs/static/img/editors/st-en.png']).map(
        (problem) => problem.where,
      ),
    ).toEqual(['docs/static/img/editors/st-en.png']);
  });

  it('takes a picture only from a journey the runner reports as passed', () => {
    const line = (status: string, name: string) => `${status.padEnd(13)}${name} (none, 4.5s)\n`;
    for (const journey of [JOURNEY, LEARN_JOURNEY]) {
      expect({ journey, passed: journeyPassed(`noise\n${line('PASS', journey)}`, journey) }).toEqual({ journey, passed: true });
      expect(journeyPassed(line('FAIL', journey), journey)).toBe(false);
    }
    expect(journeyPassed(line('PASS', LEARN_JOURNEY), JOURNEY)).toBe(false);
  });

  it('wants the commit of the build, in full', () => {
    expect(checkManifest({ ...manifest(), commit: 'main' }, [], read, ['docs/static/img/tutorials/a.png'])[0]!.message).toContain(
      '40 hexadecimal digits',
    );
  });

  // A capture still to be taken fails the check, and with it the release gate (owner, 2026-12-04), but not every build before the
  // capture run: here only the markers may fail it.
  it('holds for the pages and the pictures of this repository, but for the captures still to be taken from the candidate', () => {
    const result = Bun.spawnSync(['bun', 'tools/docs/capture-screenshots.ts', '--check'], {
      cwd: new URL('../../', import.meta.url).pathname,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const problems = result.stderr
      .toString()
      .split('\n')
      .filter((line) => line.startsWith('docs-screenshots: '));
    expect({ code: result.exitCode, other: problems.filter((line) => !line.includes(': capture pending: ')) }).toEqual({
      code: problems.length === 0 ? 0 : 1,
      other: [],
    });
  });
});

describe('the pictures of the recorded screen-reader check are captured ones too (UX-028, DOC-013)', () => {
  const path = `${RECORDED_DIR}/2026-10-20/en-1-welcome.png`;
  const shot = png(1080, 675, 7);
  const entry: RecordedImage = { path, sha256: digest(shot), width: 1080, height: 675 };
  const recordedFiles = new Map<string, Uint8Array>([[path, shot]]);
  const page = [{ page: 'docs/docs/p.md', text: '![Welcome](/img/screen-reader-check/2026-10-20/en-1-welcome.png)\n' }];
  const read = (file: string) => recordedFiles.get(file);
  const none = manifest([]);

  it('lets a page show a picture that a results.json lists, with the hash and the size it recorded', () => {
    expect(checkManifest(none, page, read, [path], [entry])).toEqual([]);
  });

  it('fails a page that shows a picture of that folder that no results.json lists', () => {
    expect(checkManifest(none, page, read, [path], []).map((problem) => problem.message)).toEqual([
      expect.stringContaining('is a picture that no results.json'),
      expect.stringContaining('which no results.json'),
    ]);
  });

  it('fails a recorded picture that was edited, resized or removed after the run', () => {
    const edited = png(1080, 675, 8);
    expect(checkManifest(none, [], () => edited, [path], [entry]).map((problem) => problem.message)).toEqual([
      expect.stringContaining('differs from the picture its results.json recorded'),
    ]);
    const resized = png(800, 600, 7);
    expect(checkManifest(none, [], () => resized, [path], [{ ...entry, sha256: digest(resized) }])[0]!.message).toContain(
      'is 800x600, its results.json says 1080x675',
    );
    expect(checkManifest(none, [], () => undefined, [], [entry])[0]!.message).toContain('is not in the folder');
  });
});

describe('a capture still to be taken fails the check until it is taken from the candidate (PUB-003, U3-D2)', () => {
  it('names the page and the file of every capture-pending marker, in pages and site sources alike', () => {
    const page = 'docs/docs/release-notes/whats-new.md';
    const landing = 'docs/src/components/LandingPage/content.js';
    const problems = pendingCaptures([
      {
        page,
        text:
          'Intro.\n\n{/* capture-pending: whats-new/guide-en.png (PUB-003) */}\n\n' +
          'More {/* capture-pending: whats-new/outline-en.png (PUB-003) */}',
      },
      { page: landing, text: 'plantMotion: null, // capture-pending: landing/plant-in-motion-en.webp (PUB-003)' },
    ]);
    expect(problems).toEqual([
      { where: page, message: 'capture pending: whats-new/guide-en.png is still to be taken from the candidate' },
      { where: page, message: 'capture pending: whats-new/outline-en.png is still to be taken from the candidate' },
      { where: landing, message: 'capture pending: landing/plant-in-motion-en.webp is still to be taken from the candidate' },
    ]);
  });

  // The release workflow (validate-version) runs the check with --allow-pending on a rehearsal and without it on a publishing run.
  it('lets --allow-pending pass a pending capture and nothing else', () => {
    const pending = { where: 'docs/docs/p.md', message: 'capture pending: a.png is still to be taken from the candidate' };
    const other = { where: 'docs/docs/p.md', message: 'shows /img/hero.png, which the manifest does not list' };
    expect(failingProblems([pending, other], false)).toEqual([pending, other]);
    expect(failingProblems([pending, other], true)).toEqual([other]);
    expect(failingProblems([pending], true)).toEqual([]);
  });

  it('with --allow-pending, exits 0 on this tree but for other problems and lists every pending capture in the step summary', () => {
    const summary = join(mkdtempSync(join(tmpdir(), 'capture-summary-')), 'summary.md');
    const result = Bun.spawnSync(['bun', 'tools/docs/capture-screenshots.ts', '--check', '--allow-pending'], {
      cwd: new URL('../../', import.meta.url).pathname,
      env: { ...process.env, GITHUB_STEP_SUMMARY: summary },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const lines = result.stderr
      .toString()
      .split('\n')
      .filter((line) => line.startsWith('docs-screenshots: '));
    const pending = lines.filter((line) => line.includes(': capture pending: '));
    const other = lines.filter((line) => !line.includes(': capture pending: '));
    expect({ code: result.exitCode, other }).toEqual({ code: 0, other: [] });
    const written = existsSync(summary) ? readFileSync(summary, 'utf8') : '';
    for (const line of pending) expect(written).toContain(line.replace('docs-screenshots: ', ''));
    if (pending.length > 0) expect(written).toContain(`${pending.length} capture`);
  });

  // the command writes run.json with its 60 pictures or none of them, so one marker stands for the set
  it('waits for the run of the landing page with the marker of its run.json', () => {
    const page = 'docs/src/components/LandingPage/recordedRun.js';
    expect(pendingCaptures([{ page, text: '// capture-pending: landing/run/run.json (SR-17)' }])).toEqual([
      { where: page, message: 'capture pending: landing/run/run.json is still to be taken from the candidate' },
    ]);
  });

  it('finds nothing on a page with no marker', () => {
    expect(pendingCaptures([{ page: 'docs/docs/index.md', text: 'No capture is pending here: ![a](/img/a.png)' }])).toEqual([]);
  });
});

// Precondition 2 of the cut plan (specs/014-zplc-2-1-release-quality/cut-plan.md): every picture a page or a site source waits
// for is taken by a capture command of this tool, so the capture run from the candidate can take them all.
describe('the capture commands', () => {
  it('fail even a rehearsal for a marker that no capture mode takes', () => {
    const problems = pendingCaptures([
      { page: 'docs/docs/p.md', text: '<!-- capture-pending: screens/guide-en.png -->\n<!-- capture-pending: elsewhere/x.png -->' },
    ]);
    expect(failingProblems(problems, true)).toEqual([{ where: 'docs/docs/p.md', message: 'no capture mode takes elsewhere/x.png' }]);
    expect(problems).toHaveLength(3);
  });

  it('name the command of each family of pictures', () => {
    expect(captureCommandOf('editors/st-en-dark.png')).toBe('bun run docs:screenshots -- --editors');
    expect(captureCommandOf('learn/lesson-checked-es.png')).toBe('bun run docs:screenshots -- --learn');
    expect(captureCommandOf('screens/learn-reading-en.png')).toBe('bun run docs:screenshots -- --screens');
    expect(captureCommandOf('screens/guide-watch.png')).toBe('bun run docs:screenshots -- --screens');
    for (const { id } of SCENE_INDEX)
      for (const mode of ['light', 'dark'] as const)
        expect(captureCommandOf(sceneFile(id, mode))).toBe('bun run docs:screenshots -- --scenes');
    for (const file of LANDING_RUN_FILES) expect(captureCommandOf(file)).toBe('bun run docs:screenshots -- --landing');
    expect(captureCommandOf('landing/run/plant-light-24.webp')).toBeUndefined();
    expect(captureCommandOf('plant/scenes/no-such-scene.webp')).toBeUndefined();
    for (const file of ['screens/plant-activity-es.png', 'whats-new/board-en.png', 'landing/plant-in-motion-es.webp'])
      expect(captureCommandOf(file)).toBe('bun run docs:screenshots -- --site');
    expect(captureCommandOf('whats-new/plant-colour-separation-en.png')).toBeUndefined();
  });
});

// SR-18: scripts/plant/capture.ts of the IDE package draws the scenes; this tool only calls it, once, and takes the frames it names.
describe('the pictures of the scenes', () => {
  it('are asked of the plant capture script in one size and quality, light and dark, for every shipped scene', () => {
    const ids = SCENE_INDEX.map(({ id }) => id);
    expect(sceneCaptureArguments('/scratch').join(' ')).toBe(
      `scripts/plant/capture.ts --out /scratch --scenes ${ids.join(',')} --sizes 1280x720 --modes light,dark --levels high --no-states ` +
        `--webp 82 --small 320x180`,
    );
    expect(sceneFrame('belt-to-sensor')).toBe('belt-to-sensor-1280x720-light-high.webp');
    expect(sceneFrame('belt-to-sensor', 'dark')).toBe('belt-to-sensor-1280x720-dark-high.webp');
    expect(sceneFrame('belt-to-sensor', 'dark', true)).toBe('belt-to-sensor-1280x720-dark-high-small.webp');
    // the scene pages show the light one; the gallery of the landing page has one for each theme
    expect(sceneFile('belt-to-sensor')).toBe('plant/scenes/belt-to-sensor.webp');
    expect(sceneFile('belt-to-sensor', 'dark')).toBe('plant/scenes/belt-to-sensor-dark.webp');
  });

  it('have a small one, light and dark, only for the scenes of the gallery', () => {
    expect(sceneFile('tank-level-control', 'light', true)).toBe('plant/scenes/tank-level-control-small.webp');
    expect(sceneFile('tank-level-control', 'dark', true)).toBe('plant/scenes/tank-level-control-dark-small.webp');
    const small = SCENE_INDEX.filter(({ id }) => captureCommandOf(sceneFile(id, 'dark', true)) !== undefined).map(({ id }) => id);
    expect(small.sort()).toEqual([...GALLERY_SCENES].sort());
    expect(small).toHaveLength(5);
  });

  it('fail the check when the manifest does not list them, as every other picture does', () => {
    const stray = 'docs/static/img/plant/scenes/belt-to-sensor.webp';
    expect(checkManifest(manifest(), [], read, ['docs/static/img/tutorials/a.png', stray]).map((problem) => problem.where)).toEqual([
      stray,
    ]);
  });
});

// SR-17: run.json says when each picture of the run was taken, so it is recorded and checked as the pictures are.
describe('the data of the run on the landing page', () => {
  const run = new TextEncoder().encode('{"end":690}');
  const path = 'docs/static/img/landing/run/run.json';
  const recorded = (): Manifest => ({
    ...manifest([]),
    data: [{ file: 'landing/run/run.json', step: 'The run', sha256: digest(run), commit: 'a'.repeat(40) }],
  });

  it('passes as the command wrote it, and fails when a person edits or removes it', () => {
    expect(checkManifest(recorded(), [], () => run, [path])).toEqual([]);
    const edited = checkManifest(recorded(), [], () => new TextEncoder().encode('{"end":700}'), [path]);
    expect(edited.map(({ message }) => message)).toEqual([expect.stringContaining('-- --landing')]);
    expect(checkManifest(recorded(), [], () => undefined, [])[0]!.message).toContain('is listed and is not in docs/static/img');
  });

  it('fails a picture or data of the folder that the manifest does not list', () => {
    expect(checkManifest(manifest([]), [], read, [path, 'docs/static/img/landing/run/plant-light-00.webp'])).toHaveLength(2);
  });
});

describe('imageSize', () => {
  it('reads a PNG and the canvas of an extended WebP', () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    new DataView(png.buffer).setUint32(16, 1440);
    new DataView(png.buffer).setUint32(20, 900);
    expect(imageSize(png)).toEqual({ width: 1440, height: 900 });
    // RIFF, size, WEBP, VP8X, chunk size 10, flags and reserved, then the canvas width and height minus one (24 bits each)
    const webp = Buffer.concat([
      Buffer.from('RIFF\x16\x00\x00\x00WEBPVP8X\x0a\x00\x00\x00', 'latin1'),
      Buffer.from([0x02, 0, 0, 0, 0x77, 0x05, 0x00, 0x6f, 0x02, 0x00]),
    ]);
    expect(imageSize(new Uint8Array(webp))).toEqual({ width: 1400, height: 624 });
    expect(() => imageSize(new Uint8Array([1, 2, 3]))).toThrow('not a PNG or WebP file');
  });
});
