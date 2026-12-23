// The screenshots of the documentation (DOC-013): real pictures of the application, captured by automation from the
// version in this checkout, and a manifest that says which commit they come from.
//
//   bun run docs:screenshots            run the tutorial journey in the real application and write docs/static/img/tutorials
//                                       and docs/static/img/manifest.json (needs a display, the built runtime and the built
//                                       application, as `bun run test:journeys` does)
//   bun run docs:screenshots -- --editors
//                                       headless Chromium against the Vite renderer (no display, no Electron): one picture of each language
//                                       editor in English and in Spanish, light and dark, for the language reference pages
//                                       (DOC-006) and the landing, into
//                                       docs/static/img/editors; the manifest keeps the tutorial pictures and records the commit of these
//   bun run docs:screenshots -- --learn
//                                       journey 59 in the real application (a display, the built runtime and application, as for
//                                       the tutorial): the first lesson of Learn passed, in English and Spanish, light and dark,
//                                       for the landing page, into docs/static/img/learn; the manifest records their commit
//   bun run docs:screenshots -- --screens
//                                       journeys 66 and 67 in the real application, in English and Spanish: the Ladder path of the
//                                       Learn home, the reading page of its first lesson, the try-it lab with its lamp lit, and
//                                       a Ladder function box in the editor, into docs/static/img/screens; the manifest records
//                                       their commit
//   bun run docs:screenshots -- --site
//                                       journey 73 in the real application (a display, the built runtime and application), in English and
//                                       Spanish: the course outline, the Guide, the plant running, the Plant activity, the plant map and
//                                       the MCP connection; and journey 72 for the board picture. Into docs/static/img/screens,
//                                       docs/static/img/whats-new and docs/static/img/landing; the manifest records their commit
//   bun run docs:screenshots -- --scenes
//                                       every shipped scene drawn by the renderer of the application in its development window (a
//                                       display; no journey), light and dark, for both languages, into docs/static/img/plant/scenes,
//                                       and a small one of each scene of the gallery of the landing page, from the same frame;
//                                       the manifest records their commit and the scene pages are written again to show them
//   bun run docs:screenshots -- --landing
//                                       the run of the first screen of the site and of the page of what is new (landing-run.ts), in the
//                                       real application (a display, the built runtime and application): one run for each theme and
//                                       language of a copy of the lesson belt-to-sensor in Ladder, stepped scan by scan. The plant as a
//                                       video and its first picture for each theme (WebM and MP4: this needs ffmpeg, and nothing else here
//                                       does), the program in 3 pictures for each theme and language, and run.json with the times and the
//                                       edges of that run, into docs/static/img/landing/run; the manifest records their commit
//   ZPLC_DOC_SHOTS_OUT=<folder> with --site, --scenes or --landing
//                                       writes the pictures below that folder and leaves the manifest and the pages alone (a trial run)
//   bun tools/docs/capture-screenshots.ts --check
//                                       exit 1 when a page shows an image that the manifest does not list, a listed image is
//                                       missing or changed, a picture of the folder is not in the manifest, or a capture is pending
//   bun tools/docs/capture-screenshots.ts --check --allow-pending
//                                       the same, but a pending capture alone does not fail it: it is listed, and written to
//                                       $GITHUB_STEP_SUMMARY when set (a release rehearsal; a publishing run fails on it)
//
// The pictures are taken by the journey `56 Blink without hardware (the tutorial)` of
// packages/zplc-ide/scripts/journeys.ts, at the steps of docs/docs/tutorials/blink-without-hardware.md, so a page cannot
// show a screen that its steps do not reach. No other image of the product is published: a page that refers to an image
// outside the manifest fails the check, whatever the image is.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { SCENE_INDEX } from '../../packages/zplc-ide/src/generated/sceneIndex.ts';
import { markdownFiles } from './check_doc_claims';
import {
  LANDING_COMMAND,
  LANDING_RUN_FILES,
  LOCALES,
  plantStill,
  plantVideo,
  programFile,
  RUN_JSON,
  runJson,
  sameRun,
  type Theme,
  THEMES,
  VIDEOS,
} from './landing-run';
import { encode, requireEncoders, videoProblems } from './video';

const ROOT = new URL('../../', import.meta.url).pathname;
export const IMAGE_DIR = 'docs/static/img';
export const PICTURE_DIR = `${IMAGE_DIR}/tutorials`;
/**
 * The editor pictures of the language reference (DOC-006): `<language>-<locale>.png`, taken by
 * packages/zplc-ide/scripts/capture-editor-shots.ts.
 */
export const EDITOR_DIR = `${IMAGE_DIR}/editors`;
export const EDITOR_LANGUAGES = ['st', 'il', 'ld', 'fbd', 'sfc'] as const;
export const EDITOR_LOCALES = ['en', 'es'] as const;
export const EDITOR_THEMES = ['light', 'dark'] as const;
/** The file of an editor picture: the dark one has a `-dark` suffix, as the Learn pictures do. */
export const editorFile = (language: string, locale: string, theme: (typeof EDITOR_THEMES)[number]): string =>
  `${language}-${locale}${theme === 'dark' ? '-dark' : ''}.png`;
export const EDITOR_COMMAND = 'bun run docs:screenshots -- --editors';
export const MANIFEST = `${IMAGE_DIR}/manifest.json`;
/**
 * The pictures of Learn on the landing page, taken by journey 59 once per language and theme: the landing shows the dark one
 * in its dark mode.
 */
export const LEARN_DIR = `${IMAGE_DIR}/learn`;
/** The pictures of the Learn reading mode and of the Ladder function box (journeys 66 and 67), in both languages. */
export const SCREENS_DIR = `${IMAGE_DIR}/screens`;
export const SCREEN_JOURNEYS = [
  {
    journey: '66 The Learn reading page and its try-it lab, for the pictures of the site',
    pictures: [
      { name: 'learn-path', step: 'The Ladder path of the Learn home' },
      { name: 'learn-reading', step: 'The reading page of the first lesson of the Ladder path' },
      { name: 'learn-lab', step: 'The try-it lab of the reading page, running, with its lamp lit' },
    ],
  },
  {
    journey: '67 A Ladder function box in the editor, for the pictures of the site',
    pictures: [{ name: 'ld-function-box', step: 'A Ladder function box with its operands in the editor' }],
  },
] as const;
/** The pictures for the guides (journeys 68 to 72): the controls are named in English, so these are English only. */
export const GUIDE_JOURNEYS = [
  {
    journey: '68 The Watch table, a force and a scenario run, for the pictures of the guides',
    pictures: [
      { file: 'guide-watch.png', step: 'The Watch tab with a variable, while the program runs' },
      { file: 'guide-force.png', step: 'The Watch table with one forced variable and the banner of one active force' },
      { file: 'guide-scenario-tests.png', step: 'The Test results tab after a run of the tests, with its verdict' },
    ],
  },
  {
    journey: '69 A breakpoint and the Trace row, for the pictures of the guides',
    pictures: [{ file: 'guide-breakpoint.png', step: 'The editor stopped at a breakpoint, with the Trace row that says paused' }],
  },
  {
    journey: '70 The I/O mapping section of Project settings, for the pictures of the guides',
    pictures: [{ file: 'guide-io-mapping.png', step: 'The I/O Mapping section of Project settings' }],
  },
  {
    journey: '72 The Pico example with Hardware chosen and the port dialog, for the pictures of the first board tutorial',
    pictures: [
      { file: 'first-board-hardware.png', step: 'The Raspberry Pi Pico example built, with Hardware chosen and no board connected' },
      { file: 'first-board-connect.png', step: 'The Connect dialog that lists serial ports, with no board chosen' },
    ],
  },
  {
    journey: '71 The Import archive dialog, for the pictures of the guides',
    pictures: [{ file: 'guide-import-archive.png', step: 'The dialog of Import a project archive' }],
  },
] as const;
export const LEARN_JOURNEY = '59 The first lesson of Learn is checked and passes';
export const LEARN_PICTURES = [
  { file: 'lesson-checked-en.png', locale: 'en', theme: 'light' },
  { file: 'lesson-checked-es.png', locale: 'es', theme: 'light' },
  { file: 'lesson-checked-en-dark.png', locale: 'en', theme: 'dark' },
  { file: 'lesson-checked-es-dark.png', locale: 'es', theme: 'dark' },
] as const;
/**
 * The pictures of what 2.1 adds (PUB-003, U3-D2), taken by `--site` once per language: journey 73 writes `<shot>-<locale>.png`
 * and journey 72 `board-<locale>.png`, and each is copied to the files below, `<file>-<locale>.png`, below docs/static/img.
 */
export const SITE_COMMAND = 'bun run docs:screenshots -- --site';
export const SITE_JOURNEY =
  '73 A plant lesson, its Guide, the plant running, the Plant activity and the plant map, for the pictures of the site';
export const BOARD_JOURNEY = '72 The Pico example with Hardware chosen and the port dialog, for the pictures of the first board tutorial';
export const SITE_PICTURES = [
  {
    shot: 'learn-outline',
    files: ['screens/learn-outline', 'whats-new/outline'],
    step: 'The course outline of Learn, with no lesson open',
  },
  { shot: 'guide', files: ['screens/guide', 'whats-new/guide'], step: 'The first lesson of the plant path, its Guide beside the program' },
  { shot: 'plant-3d', files: ['whats-new/plant-3d'], step: 'The plant in 3D beside the program, running the solution of the lesson' },
  { shot: 'plant-at-speed', files: ['landing/plant-at-speed'], step: 'The program running the plant, with its live values' },
  { shot: 'plant-activity', files: ['screens/plant-activity', 'whats-new/plant-activity'], step: 'The Plant activity with the signals' },
  { shot: 'plant-map-editor', files: ['screens/plant-map-editor'], step: 'The plant map, a tab of the editor area' },
  { shot: 'assistant-mcp', files: ['whats-new/assistant-mcp'], step: 'The MCP connection of Preferences' },
  { shot: 'board', files: ['whats-new/board'], step: 'The Raspberry Pi Pico example built, with Hardware chosen' },
] as const;

/**
 * The pictures of each shipped scene (SR-18 of spec 014, site-redesign.md): the scene as the renderer of the product draws
 * it, with no label, so one file serves both languages. packages/zplc-ide/scripts/plant/capture.ts draws them; the generator of the
 * scene pages (tools/docs/generate_scene_pages.ts) shows the light one once the manifest lists it, and the gallery of the landing
 * page shows the one of its theme (SR-17).
 */
export const SCENES_COMMAND = 'bun run docs:screenshots -- --scenes';
export const SCENES_DIR = `${IMAGE_DIR}/plant/scenes`;
/** The scenes of the gallery of machines of the landing page: these also have a small picture, for the buttons that choose one. */
export const GALLERY_SCENES: readonly string[] = [
  'colour-separation',
  'balanced-production-line',
  'stacker-crane-warehouse',
  'three-axis-palletizing',
  'tank-level-control',
];
const sizeSuffix = (small: boolean) => (small ? '-small' : '');
export const sceneFile = (id: string, mode: Theme = 'light', small = false): string =>
  `plant/scenes/${id}${mode === 'dark' ? '-dark' : ''}${sizeSuffix(small)}.webp`;
/** WebP: at this size a PNG of a scene weighs 780 to 970 KB, a WebP of this quality 17 to 43 KB. */
const SCENE_LOOK = { size: '1280x720', small: '320x180', level: 'high', quality: 82 } as const;
/** The file capture.ts writes for a scene in that look; the small one is the same frame. */
export const sceneFrame = (id: string, mode: Theme = 'light', small = false): string =>
  `${id}-${SCENE_LOOK.size}-${mode}-${SCENE_LOOK.level}${sizeSuffix(small)}.webp`;
const SCENE_PICTURES = SCENE_INDEX.flatMap(({ id, names }) =>
  THEMES.flatMap((mode) =>
    (GALLERY_SCENES.includes(id) ? [false, true] : [false]).map((small) => ({
      name: names.en,
      mode,
      file: sceneFile(id, mode, small),
      frame: sceneFrame(id, mode, small),
    })),
  ),
);
export const sceneCaptureArguments = (out: string): string[] => [
  ...['scripts/plant/capture.ts', '--out', out, '--scenes', SCENE_INDEX.map(({ id }) => id).join(',')],
  ...['--sizes', SCENE_LOOK.size, '--modes', THEMES.join(','), '--levels', SCENE_LOOK.level, '--no-states'],
  ...['--webp', String(SCENE_LOOK.quality), '--small', SCENE_LOOK.small],
];

/** The run of the first screen of the site (SR-17): landing-run.ts. */
export const LANDING_RUN_DIR = `${IMAGE_DIR}/landing/run`;

/** The command that takes a picture below docs/static/img, or undefined when no capture command takes it. */
export function captureCommandOf(file: string): string | undefined {
  if (SCENE_PICTURES.some((scene) => scene.file === file)) return SCENES_COMMAND;
  if (LANDING_RUN_FILES.includes(file)) return LANDING_COMMAND;
  const site = EDITOR_LOCALES.flatMap((locale) => SITE_PICTURES.flatMap(({ files }) => files.map((base) => `${base}-${locale}.png`)));
  if (site.includes(file)) return SITE_COMMAND;
  const editor = EDITOR_LANGUAGES.flatMap((language) =>
    EDITOR_LOCALES.flatMap((locale) => EDITOR_THEMES.map((theme) => `editors/${editorFile(language, locale, theme)}`)),
  );
  if (editor.includes(file)) return EDITOR_COMMAND;
  if (LEARN_PICTURES.some((picture) => `learn/${picture.file}` === file)) return 'bun run docs:screenshots -- --learn';
  const screens = [
    ...SCREEN_JOURNEYS.flatMap(({ pictures }) =>
      pictures.flatMap(({ name }) => EDITOR_LOCALES.map((locale) => `screens/${name}-${locale}.png`)),
    ),
    ...GUIDE_JOURNEYS.flatMap(({ pictures }) => pictures.map((picture) => `screens/${picture.file}`)),
  ];
  if (screens.includes(file)) return 'bun run docs:screenshots -- --screens';
  return undefined;
}

/**
 * The wiring diagrams of the hardware lessons (LRN-014): drawings that tools/docs/generate_hardware_pages.ts writes from
 * the lesson data and keeps in step with it, not pictures of the product, so they need no capture and no manifest entry.
 */
export const DIAGRAM_DIR = `${IMAGE_DIR}/wiring`;
/**
 * The recorded screen-reader check (UX-028): pictures that packages/zplc-ide/scripts/screen-reader-capture.ts takes of the
 * application, one dated folder per run, each with a results.json that lists its pictures with their hash and size. They are
 * captured by automation like the tutorial pictures, with their own record instead of the manifest of the tutorial.
 */
export const RECORDED_DIR = `${IMAGE_DIR}/screen-reader-check`;
/** A picture of a recorded run, as its results.json lists it, with the path below the repository. */
export interface RecordedImage {
  path: string;
  sha256: string;
  width: number;
  height: number;
}
const PAGE_DIRS = ['docs/docs', 'docs/i18n/es/docusaurus-plugin-content-docs/current'];
/** The sources of the site's own pages, such as the landing page, which can wait for a capture too. */
const SITE_SOURCES = 'docs/src';

/** The pictures the journey takes, in the order of the steps. The journey and this list are checked against each other by a capture. */
const ENGLISH_PICTURES = [
  { file: 'blink-1-welcome.png', step: 'The Welcome screen with the example list' },
  { file: 'blink-copied.png', step: 'The example copied into the folder and opened' },
  { file: 'blink-2-program.png', step: 'The program open in the editor' },
  { file: 'blink-3-built.png', step: 'The build succeeded' },
  { file: 'blink-running.png', step: 'The simulator connected and running' },
  { file: 'blink-4-output-true.png', step: 'The simulator runs and the output is TRUE' },
  { file: 'blink-5-output-false.png', step: 'The output is FALSE half a second later' },
  { file: 'blink-6-scenario.png', step: 'The scenario test passed' },
] as const;
/** The same steps again with the interface in Spanish (`ZPLC_DOC_SHOTS_LOCALE=es`): the file has the suffix `-es`. */
export const PICTURES: ReadonlyArray<{ file: string; step: string }> = [
  ...ENGLISH_PICTURES,
  ...ENGLISH_PICTURES.map(({ file, step }) => ({ file: file.replace(/\.png$/, '-es.png'), step: `${step}, interface in Spanish` })),
];
export const JOURNEY = '56 Blink without hardware (the tutorial)';

export interface ManifestImage {
  file: string;
  step: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
  /** The commit of an image that was not captured with the rest (the editor pictures). */ commit?: string;
}
export interface Manifest {
  schemaVersion: 1;
  command: string;
  journey: string;
  /** The commit the application was built from. */
  commit: string;
  /** False when tracked files differed from the commit while the pictures were taken. */
  worktreeClean: boolean;
  productVersion: string;
  images: ManifestImage[];
  /** What a command wrote with its pictures: the videos of the run of the landing page and its times (run.json). */
  data?: { file: string; step: string; sha256: string; commit: string }[];
}

/** Width and height of a PNG, from its IHDR chunk. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || signature.some((value, index) => bytes[index] !== value)) throw new Error('not a PNG file');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Width and height of a PNG, or of the canvas of a WebP (extended, lossy or lossless). */
export function imageSize(bytes: Uint8Array): { width: number; height: number } {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 30 && text(0, 4) === 'RIFF' && text(8, 12) === 'WEBP') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u24 = (at: number) => view.getUint16(at, true) + (bytes[at + 2]! << 16);
    const kind = text(12, 16);
    if (kind === 'VP8X') return { width: u24(24) + 1, height: u24(27) + 1 };
    if (kind === 'VP8 ') return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    if (kind === 'VP8L') {
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
  }
  try {
    return pngSize(bytes);
  } catch {
    throw new Error('not a PNG or WebP file');
  }
}

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** The images that a page of the site shows, as written: `![alt](path)` outside code. */
export function imagesOf(text: string): string[] {
  const found: string[] = [];
  let fence = '';
  for (const line of text.split('\n')) {
    const marker = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (marker && marker[1]![0] === fence[0]) fence = '';
      continue;
    }
    if (marker) {
      fence = marker[1]!;
      continue;
    }
    for (const match of line.replace(/`[^`]*`/g, ' ').matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) found.push(match[1]!);
  }
  return found;
}

/**
 * Every capture a page or a site source still waits for: one `capture-pending: <file>` marker, a comment the site does not show,
 * per picture to be taken from the candidate (PUB-003, U3-D2). Each one fails the check, and with it the release gate; a marker
 * that no capture mode takes (captureCommandOf) fails it even with --allow-pending.
 */
export function pendingCaptures(pages: { page: string; text: string }[]): { where: string; message: string }[] {
  return pages.flatMap(({ page, text }) =>
    [...text.matchAll(/capture-pending:\s*(\S+)/g)].flatMap((match) => [
      { where: page, message: `${PENDING}${match[1]} is still to be taken from the candidate` },
      // a marker no capture mode takes would stay pending for ever: that fails even a rehearsal
      ...(captureCommandOf(match[1]!) ? [] : [{ where: page, message: `no capture mode takes ${match[1]}` }]),
    ]),
  );
}

const PENDING = 'capture pending: ';

/** The problems that fail the check: all of them, or with `allowPending` all but the pending captures (a release rehearsal). */
export function failingProblems<T extends { message: string }>(problems: T[], allowPending: boolean): T[] {
  return allowPending ? problems.filter((problem) => !problem.message.startsWith(PENDING)) : problems;
}

/** The path of a page image below `docs/static`, or undefined when it is not a path of the site's static folder. */
export function staticPathOf(reference: string): string | undefined {
  // a `#gh-light-mode-only` or `#gh-dark-mode-only` fragment picks the picture of a colour mode: it is not part of the path
  return reference.startsWith('/img/') ? `docs/static${reference.replace(/#.*$/, '')}` : undefined;
}

export interface Problem {
  where: string;
  message: string;
}

export function checkManifest(
  manifest: Manifest,
  pages: Array<{ page: string; text: string }>,
  readImage: (path: string) => Uint8Array | undefined,
  listed: string[],
  recorded: RecordedImage[] = [],
): Problem[] {
  const problems: Problem[] = [];
  const recordedByPath = new Map(recorded.map((image) => [image.path, image]));
  if (manifest.schemaVersion !== 1) problems.push({ where: MANIFEST, message: 'schemaVersion must be 1' });
  if (!/^[0-9a-f]{40}$/.test(manifest.commit))
    problems.push({ where: MANIFEST, message: 'commit must be the 40 hexadecimal digits of the commit the application was built from' });
  const known = new Map(manifest.images.map((image) => [`${IMAGE_DIR}/${image.file}`, image]));
  for (const [path, image] of known) {
    const bytes = readImage(path);
    if (!bytes) {
      problems.push({ where: MANIFEST, message: `${image.file} is listed and is not in ${IMAGE_DIR}` });
      continue;
    }
    if (sha256(bytes) !== image.sha256)
      problems.push({
        where: path,
        message: 'the picture differs from the one the manifest recorded: capture it again with `bun run docs:screenshots`',
      });
    try {
      const size = imageSize(bytes);
      if (size.width !== image.width || size.height !== image.height)
        problems.push({
          where: path,
          message: `the picture is ${size.width}x${size.height}, the manifest says ${image.width}x${image.height}`,
        });
    } catch {
      problems.push({ where: path, message: 'is not a PNG or WebP file' });
    }
  }
  const data = new Map((manifest.data ?? []).map((entry) => [`${IMAGE_DIR}/${entry.file}`, entry]));
  for (const [path, entry] of data) {
    const bytes = readImage(path);
    if (!bytes) problems.push({ where: MANIFEST, message: `${entry.file} is listed and is not in ${IMAGE_DIR}` });
    else if (sha256(bytes) !== entry.sha256)
      problems.push({ where: path, message: `differs from what the command wrote with its pictures: run ${LANDING_COMMAND}` });
  }
  for (const image of recorded) {
    const bytes = readImage(image.path);
    if (!bytes) {
      problems.push({ where: image.path, message: 'is listed by a results.json and is not in the folder' });
      continue;
    }
    if (sha256(bytes) !== image.sha256)
      problems.push({ where: image.path, message: 'differs from the picture its results.json recorded: run the capture again' });
    try {
      const size = pngSize(bytes);
      if (size.width !== image.width || size.height !== image.height)
        problems.push({
          where: image.path,
          message: `is ${size.width}x${size.height}, its results.json says ${image.width}x${image.height}`,
        });
    } catch {
      problems.push({ where: image.path, message: 'is not a PNG file' });
    }
  }
  for (const path of listed)
    if (path.startsWith(`${RECORDED_DIR}/`) && path.endsWith('.png') && !recordedByPath.has(path))
      problems.push({
        where: path,
        message: 'is a picture that no results.json of the recorded check lists: a published image is a captured one',
      });
  for (const path of listed)
    if (
      [PICTURE_DIR, EDITOR_DIR, SCREENS_DIR, SCENES_DIR, LANDING_RUN_DIR].some((directory) => path.startsWith(`${directory}/`)) &&
      !known.has(path) &&
      !data.has(path)
    )
      problems.push({ where: path, message: 'is a picture that the manifest does not list: a published image is a captured one' });
  for (const { page, text } of pages) {
    for (const reference of imagesOf(text)) {
      const path = staticPathOf(reference);
      if (path === undefined) {
        problems.push({
          where: page,
          message:
            `shows ${reference}, which is not an image of ${IMAGE_DIR}: product images are captured by automation and listed ` +
            `in ${MANIFEST}`,
        });
        continue;
      }
      if (path.startsWith(`${RECORDED_DIR}/`)) {
        if (!recordedByPath.has(path))
          problems.push({ where: page, message: `shows ${reference}, which no results.json of ${RECORDED_DIR} lists` });
        continue;
      }
      if (path.startsWith(`${DIAGRAM_DIR}/`)) {
        if (!readImage(path))
          problems.push({
            where: page,
            message: `shows ${reference}, a wiring diagram that is not in ${DIAGRAM_DIR}: run bun tools/docs/generate_hardware_pages.ts`,
          });
        continue;
      }
      if (!known.has(path)) problems.push({ where: page, message: `shows ${reference}, which the manifest does not list` });
    }
  }
  return problems;
}

function git(args: string[]): string {
  const result = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  return result.stdout.trim();
}

/** Whether the journey runner's output has a PASS line for this journey (a name the runner may print with more after it). */
export function journeyPassed(stdout: string, journey: string): boolean {
  return stdout.split('\n').some((line) => /^PASS\s/.test(line) && line.includes(journey));
}

function capture(): void {
  const scratch = mkdtempSync(join(tmpdir(), 'zplc-docs-shots-'));
  try {
    for (const locale of EDITOR_LOCALES) {
      const run = spawnSync('bun', ['run', 'scripts/run-journeys.ts'], {
        cwd: join(ROOT, 'packages/zplc-ide'),
        env: { ...process.env, ZPLC_JOURNEY_ONLY: JOURNEY, ZPLC_DOC_SHOTS: scratch, ZPLC_DOC_SHOTS_LOCALE: locale },
        stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8',
      });
      if (run.status !== 0 || !journeyPassed(run.stdout, JOURNEY)) {
        process.stderr.write(`${run.stdout}\n${run.stderr}\n`);
        throw new Error(`the journey "${JOURNEY}" did not pass in ${locale}, so no picture is written`);
      }
    }
    const taken = readdirSync(scratch)
      .filter((name) => name.endsWith('.png'))
      .sort();
    const wanted = PICTURES.map((picture) => picture.file).sort();
    if (taken.join() !== wanted.join())
      throw new Error(`the journey took ${taken.join(', ') || 'no picture'}; this script expects ${wanted.join(', ')}`);
    mkdirSync(join(ROOT, PICTURE_DIR), { recursive: true });
    const images: ManifestImage[] = PICTURES.map(({ file, step }) => {
      copyFileSync(join(scratch, file), join(ROOT, PICTURE_DIR, file));
      const bytes = readFileSync(join(ROOT, PICTURE_DIR, file));
      return { file: `tutorials/${file}`, step, sha256: sha256(bytes), bytes: bytes.length, ...pngSize(bytes) };
    });
    const dirty = git(['status', '--porcelain', '--untracked-files=no', '--', ':!docs/static/img']).length > 0;
    const before = existsSync(join(ROOT, MANIFEST)) ? (JSON.parse(readFileSync(join(ROOT, MANIFEST), 'utf8')) as Manifest) : undefined;
    const manifest: Manifest = {
      schemaVersion: 1,
      command: 'bun run docs:screenshots',
      journey: JOURNEY,
      commit: git(['rev-parse', 'HEAD']),
      worktreeClean: !dirty,
      productVersion: (JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version: string }).version,
      // what the other commands took keeps its own entries and commits
      images: [...images, ...(before?.images.filter((image) => !image.file.startsWith('tutorials/')) ?? [])],
      ...(before?.data ? { data: before.data } : {}),
    };
    writeFileSync(join(ROOT, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(
      `docs-screenshots: ${images.length} pictures of ${manifest.commit.slice(0, 8)}${
        dirty ? ' (tracked files differed from it)' : ''
      } written to ${PICTURE_DIR}`,
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** The pictures of Learn: journey 59 runs once per language and theme, and this script hashes them into the manifest. */
function captureLearn(): void {
  const cache = process.env.TMPDIR ?? join(process.env.HOME ?? ROOT, '.cache', 'zplc-doc-shots');
  mkdirSync(cache, { recursive: true });
  const scratch = mkdtempSync(join(cache, 'docs-learn-shots-'));
  try {
    for (const { locale, theme } of LEARN_PICTURES) {
      const run = spawnSync('bun', ['run', 'scripts/run-journeys.ts'], {
        cwd: join(ROOT, 'packages/zplc-ide'),
        env: {
          ...process.env,
          ZPLC_JOURNEY_ONLY: LEARN_JOURNEY,
          ZPLC_DOC_SHOTS: scratch,
          ZPLC_DOC_SHOTS_LOCALE: locale,
          ZPLC_DOC_SHOTS_THEME: theme,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8',
      });
      if (run.status !== 0 || !journeyPassed(run.stdout, LEARN_JOURNEY)) {
        process.stderr.write(`${run.stdout}\n${run.stderr}\n`);
        throw new Error(`the journey "${LEARN_JOURNEY}" did not pass in ${locale} and ${theme}, so no picture is written`);
      }
    }
    const taken = readdirSync(scratch)
      .filter((name) => name.endsWith('.png'))
      .sort();
    const wanted = LEARN_PICTURES.map(({ file }) => file).sort();
    if (taken.join() !== wanted.join())
      throw new Error(`the journey took ${taken.join(', ') || 'no picture'}; this script expects ${wanted.join(', ')}`);
    mkdirSync(join(ROOT, LEARN_DIR), { recursive: true });
    const commit = git(['rev-parse', 'HEAD']);
    const images: ManifestImage[] = LEARN_PICTURES.map(({ file, locale, theme }) => {
      copyFileSync(join(scratch, file), join(ROOT, LEARN_DIR, file));
      const bytes = readFileSync(join(ROOT, LEARN_DIR, file));
      return {
        file: `learn/${file}`,
        step: `The first lesson of Learn passed its Check, interface in ${locale === 'en' ? 'English' : 'Spanish'}, ${theme} theme`,
        sha256: sha256(bytes),
        bytes: bytes.length,
        ...pngSize(bytes),
        commit,
      };
    });
    const manifest = JSON.parse(readFileSync(join(ROOT, MANIFEST), 'utf8')) as Manifest;
    manifest.images = [...manifest.images.filter((image) => !image.file.startsWith('learn/')), ...images];
    writeFileSync(join(ROOT, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`docs-screenshots: ${images.length} Learn pictures of ${commit.slice(0, 8)} written to ${LEARN_DIR}`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** The reading-mode and function-box pictures: journeys 66 and 67 run once per language, and this script hashes them into the manifest. */
function captureScreens(): void {
  const cache = process.env.TMPDIR ?? join(process.env.HOME ?? ROOT, '.cache', 'zplc-doc-shots');
  mkdirSync(cache, { recursive: true });
  const scratch = mkdtempSync(join(cache, 'docs-screens-shots-'));
  try {
    for (const { journey } of SCREEN_JOURNEYS) {
      for (const locale of EDITOR_LOCALES) {
        const run = spawnSync('bun', ['run', 'scripts/run-journeys.ts'], {
          cwd: join(ROOT, 'packages/zplc-ide'),
          env: { ...process.env, ZPLC_JOURNEY_ONLY: journey, ZPLC_DOC_SHOTS: scratch, ZPLC_DOC_SHOTS_LOCALE: locale },
          stdio: ['ignore', 'pipe', 'pipe'],
          encoding: 'utf8',
        });
        if (run.status !== 0 || !journeyPassed(run.stdout, journey)) {
          process.stderr.write(`${run.stdout}\n${run.stderr}\n`);
          throw new Error(`the journey "${journey}" did not pass in ${locale}, so no picture is written`);
        }
      }
    }
    for (const { journey } of GUIDE_JOURNEYS) {
      const run = spawnSync('bun', ['run', 'scripts/run-journeys.ts'], {
        cwd: join(ROOT, 'packages/zplc-ide'),
        env: { ...process.env, ZPLC_JOURNEY_ONLY: journey, ZPLC_DOC_SHOTS: scratch },
        stdio: ['ignore', 'pipe', 'pipe'],
        encoding: 'utf8',
      });
      if (run.status !== 0 || !journeyPassed(run.stdout, journey)) {
        process.stderr.write(`${run.stdout}\n${run.stderr}\n`);
        throw new Error(`the journey "${journey}" did not pass, so no picture is written`);
      }
    }
    const guides = GUIDE_JOURNEYS.flatMap(({ pictures }) => pictures.map(({ file, step }) => ({ file, step })));
    const wanted = SCREEN_JOURNEYS.flatMap(({ pictures }) =>
      pictures.flatMap(({ name, step }) =>
        EDITOR_LOCALES.map((locale) => ({
          file: `${name}-${locale}.png`,
          step: `${step}, interface in ${locale === 'en' ? 'English' : 'Spanish'}`,
        })),
      ),
    ).concat(guides);
    const taken = readdirSync(scratch)
      .filter((name) => name.endsWith('.png'))
      .sort();
    if (
      taken.join() !==
      wanted
        .map(({ file }) => file)
        .sort()
        .join()
    )
      throw new Error(
        `the journeys took ${taken.join(', ') || 'no picture'}; this script expects ${wanted.map(({ file }) => file).join(', ')}`,
      );
    mkdirSync(join(ROOT, SCREENS_DIR), { recursive: true });
    const commit = git(['rev-parse', 'HEAD']);
    const images: ManifestImage[] = wanted.map(({ file, step }) => {
      copyFileSync(join(scratch, file), join(ROOT, SCREENS_DIR, file));
      const bytes = readFileSync(join(ROOT, SCREENS_DIR, file));
      return { file: `screens/${file}`, step, sha256: sha256(bytes), bytes: bytes.length, ...pngSize(bytes), commit };
    });
    const manifest = JSON.parse(readFileSync(join(ROOT, MANIFEST), 'utf8')) as Manifest;
    manifest.images = [...manifest.images.filter((image) => !image.file.startsWith('screens/')), ...images];
    writeFileSync(join(ROOT, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(
      `docs-screenshots: ${images.length} reading-mode and function-box pictures of ${commit.slice(0, 8)} written to ${SCREENS_DIR}`,
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** Runs one journey of the IDE package with the given environment, and fails unless it passed. */
function runJourney(journey: string, env: Record<string, string>, what: string): void {
  const run = spawnSync('bun', ['run', 'scripts/run-journeys.ts'], {
    cwd: join(ROOT, 'packages/zplc-ide'),
    env: { ...process.env, ZPLC_JOURNEY_ONLY: journey, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  });
  if (run.status !== 0 || !journeyPassed(run.stdout, journey)) {
    process.stderr.write(`${run.stdout}\n${run.stderr}\n`);
    throw new Error(`the journey "${journey}" did not pass ${what}, so no picture is written`);
  }
}

/**
 * The pictures of what 2.1 adds (`--site`): journeys 73 and 72 run once per language and this script hashes every picture into the
 * manifest. ZPLC_DOC_SHOTS_OUT writes them below another folder than docs/static/img and leaves the manifest alone (a trial run of
 * the mode). The plant in motion of the page of what is new is the video of `--landing`, of the same scene.
 */
function captureSite(): void {
  const cache = process.env.TMPDIR ?? join(process.env.HOME ?? ROOT, '.cache', 'zplc-doc-shots');
  mkdirSync(cache, { recursive: true });
  const scratch = mkdtempSync(join(cache, 'docs-site-shots-'));
  const out = process.env.ZPLC_DOC_SHOTS_OUT ?? join(ROOT, IMAGE_DIR);
  try {
    for (const locale of EDITOR_LOCALES) {
      const env = { ZPLC_DOC_SHOTS: scratch, ZPLC_DOC_SHOTS_LOCALE: locale };
      runJourney(SITE_JOURNEY, env, `in ${locale}`);
      runJourney(BOARD_JOURNEY, env, `in ${locale}`);
    }
    const commit = git(['rev-parse', 'HEAD']);
    const images: ManifestImage[] = [];
    const keep = (file: string, step: string, bytes: Uint8Array) => {
      mkdirSync(join(out, file, '..'), { recursive: true });
      writeFileSync(join(out, file), bytes);
      images.push({ file, step, sha256: sha256(bytes), bytes: bytes.length, ...imageSize(bytes), commit });
    };
    for (const locale of EDITOR_LOCALES) {
      const language = `interface in ${locale === 'en' ? 'English' : 'Spanish'}`;
      for (const { shot, files, step } of SITE_PICTURES) {
        const taken = join(scratch, `${shot}-${locale}.png`);
        if (!existsSync(taken)) throw new Error(`the journeys took no ${shot}-${locale}.png`);
        for (const base of files) keep(`${base}-${locale}.png`, `${step}, ${language}`, readFileSync(taken));
      }
    }
    if (process.env.ZPLC_DOC_SHOTS_OUT) {
      console.log(`docs-screenshots: ${images.length} pictures of the site written to ${out} (the manifest is unchanged)`);
      return;
    }
    const manifest = JSON.parse(readFileSync(join(ROOT, MANIFEST), 'utf8')) as Manifest;
    const ours = new Set(images.map((image) => image.file));
    manifest.images = [...manifest.images.filter((image) => !ours.has(image.file)), ...images];
    writeFileSync(join(ROOT, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`docs-screenshots: ${images.length} pictures of the site of ${commit.slice(0, 8)} written below ${IMAGE_DIR}`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * The pictures of the scenes (`--scenes`): the plant capture script draws every shipped scene in each theme, this script hashes them
 * into the manifest and then writes the scene pages again, which show them. ZPLC_DOC_SHOTS_OUT writes them below another folder and
 * leaves the manifest and the pages alone, as for `--site`.
 */
function captureScenes(): void {
  const cache = process.env.TMPDIR ?? join(process.env.HOME ?? ROOT, '.cache', 'zplc-doc-shots');
  mkdirSync(cache, { recursive: true });
  const scratch = mkdtempSync(join(cache, 'docs-scene-shots-'));
  const trial = process.env.ZPLC_DOC_SHOTS_OUT;
  const out = trial ?? join(ROOT, IMAGE_DIR);
  const bun = (cwd: string, args: string[]) => {
    const run = spawnSync('bun', args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
    if (run.status !== 0) throw new Error(`bun ${args[0]} failed:\n${run.stdout}\n${run.stderr}`);
  };
  try {
    bun(join(ROOT, 'packages/zplc-ide'), sceneCaptureArguments(scratch));
    const missing = SCENE_PICTURES.filter(({ frame }) => !existsSync(join(scratch, frame)));
    if (missing.length > 0) throw new Error(`the plant capture drew no ${missing.map(({ file }) => file).join(', ')}`);
    const commit = git(['rev-parse', 'HEAD']);
    mkdirSync(join(out, 'plant/scenes'), { recursive: true });
    const images: ManifestImage[] = SCENE_PICTURES.map(({ name, mode, file, frame }) => {
      const bytes = readFileSync(join(scratch, frame));
      writeFileSync(join(out, file), bytes);
      const step = `The scene ${name}, drawn by the renderer of the application, ${mode} display`;
      return { file, step, sha256: sha256(bytes), bytes: bytes.length, ...imageSize(bytes), commit };
    });
    if (trial) {
      console.log(`docs-screenshots: ${images.length} scene pictures written to ${out} (the manifest and the pages are unchanged)`);
      return;
    }
    const manifest = JSON.parse(readFileSync(join(ROOT, MANIFEST), 'utf8')) as Manifest;
    manifest.images = [...manifest.images.filter((image) => !image.file.startsWith('plant/scenes/')), ...images];
    writeFileSync(join(ROOT, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
    bun(ROOT, ['tools/docs/generate_scene_pages.ts']);
    console.log(`docs-screenshots: ${images.length} scene pictures of ${commit.slice(0, 8)} written to ${SCENES_DIR}, and their pages`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/**
 * The run of the first screen of the site (`--landing`): capture-landing-run.ts drives the application and landing-run.ts makes
 * run.json from what it read, or refuses the runs. ZPLC_DOC_SHOTS_OUT works as for `--site`.
 */
async function captureLanding(): Promise<void> {
  const cache = process.env.TMPDIR ?? join(process.env.HOME ?? ROOT, '.cache', 'zplc-doc-shots');
  mkdirSync(cache, { recursive: true });
  const scratch = mkdtempSync(join(cache, 'docs-landing-run-'));
  let kept = false;
  const trial = process.env.ZPLC_DOC_SHOTS_OUT;
  const out = trial ?? join(ROOT, IMAGE_DIR);
  try {
    requireEncoders();
    // imported only here: the check of the pages must not need the application
    const { captureLandingRuns, FRAMES } = await import('./capture-landing-run');
    const run = runJson(sameRun(await captureLandingRuns(scratch)));
    const commit = git(['rev-parse', 'HEAD']);
    const states = ['Start pressed', 'Start released and the belt running', 'EyeFar reached and the belt stopped'];
    const pictures = [
      ...THEMES.map((theme) => ({
        from: `${theme}-en`,
        file: plantStill(theme),
        size: run.size.plant,
        step: `The plant of the lesson belt-to-sensor as Start is pressed, the first frame of its video, ${theme} theme`,
      })),
      ...THEMES.flatMap((theme) =>
        LOCALES.flatMap((locale) =>
          states.map((state, index) => ({
            from: `${theme}-${locale}`,
            file: programFile(theme, locale, index),
            size: run.size.program,
            step: `The program of the same run: ${state}, interface in ${locale === 'en' ? 'English' : 'Spanish'}, ${theme} theme`,
          })),
        ),
      ),
    ];
    // every picture is read and measured before the first is written: a run that failed leaves the folder as it was
    const taken = pictures.map(({ from, file, size, step }) => {
      const bytes = readFileSync(join(scratch, from, file));
      const { width, height } = imageSize(bytes);
      if (width !== size[0] || height !== size[1]) throw new Error(`${file} is ${width}x${height}, not ${size.join('x')}`);
      return { bytes, image: { file, step, sha256: sha256(bytes), bytes: bytes.length, width, height, commit } };
    });
    const json = new TextEncoder().encode(`${JSON.stringify(run)}\n`);
    const videos = THEMES.flatMap((theme) =>
      VIDEOS.map((video) => {
        const file = plantVideo(theme, video);
        const made = join(scratch, `${theme}.${video}`);
        const facts = encode(video, join(scratch, `${theme}-en`, FRAMES), made);
        const problems = videoProblems(video, theme, facts, run);
        if (problems.length > 0) throw new Error(`${file} ${problems.join(', and ')}`);
        console.log(`docs-screenshots: ${file} weighs ${Math.round(facts.bytes / 1000)} KB`);
        return { file, bytes: readFileSync(made), step: `The plant of the same run, ${facts.frames} frames, ${theme} theme` };
      }),
    );
    mkdirSync(join(out, 'landing/run'), { recursive: true });
    for (const { bytes, image } of taken) writeFileSync(join(out, image.file), bytes);
    for (const { file, bytes } of videos) writeFileSync(join(out, file), bytes);
    writeFileSync(join(out, RUN_JSON), json);
    const written = `${taken.length} pictures of the run, its videos and run.json written to`;
    if (trial) {
      console.log(`docs-screenshots: ${written} ${out} (the manifest is unchanged)`);
      return;
    }
    const manifest = JSON.parse(readFileSync(join(ROOT, MANIFEST), 'utf8')) as Manifest;
    const other = ({ file }: { file: string }) => !file.startsWith('landing/run/');
    manifest.images = [...manifest.images.filter(other), ...taken.map(({ image }) => image)];
    const step = 'The times and the signals of the run, read from the runtime scan by scan';
    const data = [...videos, { file: RUN_JSON, step, bytes: json }].map(({ bytes, ...entry }) => ({
      ...entry,
      sha256: sha256(bytes),
      commit,
    }));
    manifest.data = [...(manifest.data ?? []).filter(other), ...data];
    writeFileSync(join(ROOT, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`docs-screenshots: ${written} ${LANDING_RUN_DIR}, of ${commit.slice(0, 8)}`);
  } catch (error) {
    kept = true;
    console.error(`docs-screenshots: the pictures of the refused run are in ${scratch}`);
    throw error;
  } finally {
    if (!kept) rmSync(scratch, { recursive: true, force: true });
  }
}

/** The editor pictures: the helper of the IDE package takes them, this script hashes them into the manifest. */
function captureEditors(): void {
  const cache = process.env.TMPDIR ?? join(process.env.HOME ?? ROOT, '.cache', 'zplc-doc-shots');
  mkdirSync(cache, { recursive: true });
  const scratch = mkdtempSync(join(cache, 'docs-editor-shots-'));
  try {
    const run = spawnSync('bun', ['run', 'scripts/capture-editor-shots.ts', scratch], {
      cwd: join(ROOT, 'packages/zplc-ide'),
      env: { ...process.env, TMPDIR: cache },
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
    });
    if (run.status !== 0) {
      process.stderr.write(`${run.stdout}\n${run.stderr}\n`);
      throw new Error('the editor capture failed, so no picture is written');
    }
    const wanted = EDITOR_LANGUAGES.flatMap((language) =>
      EDITOR_LOCALES.flatMap((locale) =>
        EDITOR_THEMES.map((theme) => ({ language, locale, theme, file: editorFile(language, locale, theme) })),
      ),
    );
    const taken = readdirSync(scratch)
      .filter((name) => name.endsWith('.png'))
      .sort();
    if (
      taken.join() !==
      wanted
        .map(({ file }) => file)
        .sort()
        .join()
    )
      throw new Error(
        `the capture took ${taken.join(', ') || 'no picture'}; this script expects ${wanted.map(({ file }) => file).join(', ')}`,
      );
    mkdirSync(join(ROOT, EDITOR_DIR), { recursive: true });
    const commit = git(['rev-parse', 'HEAD']);
    const images: ManifestImage[] = wanted.map(({ language, locale, theme, file }) => {
      copyFileSync(join(scratch, file), join(ROOT, EDITOR_DIR, file));
      const bytes = readFileSync(join(ROOT, EDITOR_DIR, file));
      return {
        file: `editors/${file}`,
        step:
          `The ${language.toUpperCase()} editor with the Blinky example, interface ` +
          `in ${locale === 'en' ? 'English' : 'Spanish'}, ${theme} theme`,
        sha256: sha256(bytes),
        bytes: bytes.length,
        ...pngSize(bytes),
        commit,
      };
    });
    const manifest = JSON.parse(readFileSync(join(ROOT, MANIFEST), 'utf8')) as Manifest;
    manifest.images = [...manifest.images.filter((image) => !image.file.startsWith('editors/')), ...images];
    writeFileSync(join(ROOT, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`docs-screenshots: ${images.length} editor pictures of ${commit.slice(0, 8)} written to ${EDITOR_DIR}`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/** The pictures that the dated folders of the recorded screen-reader check list in their results.json. */
function recordedImages(): { folders: string[]; images: RecordedImage[] } {
  const base = join(ROOT, RECORDED_DIR);
  if (!existsSync(base)) return { folders: [], images: [] };
  const folders: string[] = [];
  const images: RecordedImage[] = [];
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const folder = `${RECORDED_DIR}/${entry.name}`;
    folders.push(folder);
    const file = join(ROOT, folder, 'results.json');
    if (!existsSync(file)) continue;
    const listedImages =
      (JSON.parse(readFileSync(file, 'utf8')) as { images?: Array<{ file: string; sha256: string; width: number; height: number }> })
        .images ?? [];
    for (const image of listedImages)
      images.push({ path: `${folder}/${image.file}`, sha256: image.sha256, width: image.width, height: image.height });
  }
  return { folders, images };
}

function check(allowPending: boolean): number {
  // With no manifest nothing is published: no page may show an image and no picture may be in the folder.
  const manifest: Manifest = existsSync(join(ROOT, MANIFEST))
    ? (JSON.parse(readFileSync(join(ROOT, MANIFEST), 'utf8')) as Manifest)
    : { schemaVersion: 1, command: '', journey: '', commit: '', worktreeClean: true, productVersion: '', images: [] };
  const hasManifest = manifest.commit !== '';
  const pages = PAGE_DIRS.flatMap((directory) => markdownFiles(ROOT, directory)).map((page) => ({
    page,
    text: readFileSync(join(ROOT, page), 'utf8'),
  }));
  const listed = [PICTURE_DIR, EDITOR_DIR, LEARN_DIR, SCREENS_DIR, SCENES_DIR, LANDING_RUN_DIR].flatMap((directory) =>
    existsSync(join(ROOT, directory)) ? readdirSync(join(ROOT, directory)).map((name) => `${directory}/${name}`) : [],
  );
  const recorded = recordedImages();
  const recordedFiles = recorded.folders.flatMap((folder) => readdirSync(join(ROOT, folder)).map((name) => `${folder}/${name}`));
  const problems = checkManifest(
    manifest,
    pages,
    (path) => (existsSync(join(ROOT, path)) ? new Uint8Array(readFileSync(join(ROOT, path))) : undefined),
    [...listed, ...recordedFiles],
    recorded.images,
  ).filter((problem) => hasManifest || !problem.message.includes('commit must be'));
  const siteSources = readdirSync(join(ROOT, SITE_SOURCES), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(js|jsx|ts|tsx)$/.test(name))
    .map((name) => ({ page: `${SITE_SOURCES}/${name}`, text: readFileSync(join(ROOT, SITE_SOURCES, name), 'utf8') }));
  problems.push(...pendingCaptures([...pages, ...siteSources]));
  if (hasManifest && git(['rev-parse', '--is-shallow-repository']) === 'false') {
    const known = spawnSync('git', ['cat-file', '-e', `${manifest.commit}^{commit}`], { cwd: ROOT });
    if (known.status !== 0)
      problems.push({ where: MANIFEST, message: `commit ${manifest.commit} is not in the history of this repository` });
    for (const image of [...manifest.images, ...(manifest.data ?? [])]) {
      if (image.commit && spawnSync('git', ['cat-file', '-e', `${image.commit}^{commit}`], { cwd: ROOT }).status !== 0)
        problems.push({
          where: MANIFEST,
          message: `${image.file} was captured from commit ${image.commit}, which is not in the history of this repository`,
        });
    }
  }
  for (const problem of problems) console.error(`docs-screenshots: ${problem.where}: ${problem.message}`);
  const failing = failingProblems(problems, allowPending);
  const pending = problems.filter((problem) => !failing.includes(problem));
  if (pending.length > 0) {
    const notice = `${pending.length} capture(s) still to be taken from the candidate: a publishing run fails on them`;
    console.log(`docs-screenshots: ${notice}`);
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(
        process.env.GITHUB_STEP_SUMMARY,
        `### Captures pending\n\n${notice}.\n\n${pending.map((problem) => `- ${problem.where}: ${problem.message}`).join('\n')}\n`,
      );
  }
  if (problems.length === 0) {
    console.log(
      hasManifest
        ? `docs-screenshots: ${manifest.images.length} pictures, all captured from ${manifest.commit.slice(
            0,
            8,
          )}; every image of a page is listed`
        : 'docs-screenshots: no picture is published and no page shows an image',
    );
  }
  return failing.length === 0 ? 0 : 1;
}

if (import.meta.main) {
  if (process.argv.includes('--check')) process.exit(check(process.argv.includes('--allow-pending')));
  if (process.argv.includes('--editors')) captureEditors();
  else if (process.argv.includes('--learn')) captureLearn();
  else if (process.argv.includes('--screens')) captureScreens();
  else if (process.argv.includes('--site')) captureSite();
  else if (process.argv.includes('--scenes')) captureScenes();
  else if (process.argv.includes('--landing')) {
    // exits by itself: a socket of the application that outlives it must not keep a finished run open
    await captureLanding().then(
      () => process.exit(0),
      (error: unknown) => {
        console.error(error);
        process.exit(1);
      },
    );
  } else capture();
}
