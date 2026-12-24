// The captures that the landing page may show, read when the site is built (docusaurus.config.js): a picture appears because its file is
// there, and a section is whole without it (SR-05 of specs/014-zplc-2-1-release-quality/site-redesign.md). So a new language brings its
// captures as files, and no list names them (SR-23). The pages look them up in src/components/LandingPage/captures.js.
import { cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The folders below static/img whose captures the page looks for. */
const FOLDERS = ['landing', 'landing/run', 'learn', 'plant/scenes'];
const RUN = 'landing/run/run.json';

const picturesIn = (img) =>
  FOLDERS.flatMap((folder) => {
    const dir = join(img, folder);
    const names = existsSync(dir) ? readdirSync(dir) : [];
    return names.filter((name) => /\.(png|webp|webm|mp4)$/.test(name)).map((name) => `${folder}/${name}`);
  });

/** The pictures that a `capture-pending:` marker of the sources still waits for: an old file of that name is not shown. */
function pendingIn(src) {
  if (!existsSync(src)) return new Set();
  const texts = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.jsx?$/.test(name))
    .map((name) => readFileSync(join(src, name), 'utf8'));
  return new Set(texts.flatMap((text) => [...text.matchAll(/capture-pending:\s*(\S+)/g)].map((match) => match[1])));
}

/**
 * `{ files, run }`: the captures below `static/img`, and the record of the run that came with its pictures (landing/run/run.json, by
 * tools/docs/landing-run.ts). `preview` is a second static folder with provisional captures, for the preview of a design only (SR-16):
 * they stand for the pending ones and are never committed.
 */
export function siteCaptures(root, preview) {
  const pending = pendingIn(join(root, 'src'));
  const taken = picturesIn(join(root, 'static/img')).filter((file) => !pending.has(file));
  const files = [...new Set([...taken, ...(preview ? picturesIn(join(preview, 'img')) : [])])].sort();
  const record = [preview, !pending.has(RUN) && join(root, 'static')]
    .filter(Boolean)
    .map((dir) => join(dir, 'img', RUN))
    .find((file) => existsSync(file));
  return { files, run: record && JSON.parse(readFileSync(record, 'utf8')) };
}

/**
 * Puts the provisional captures of `preview` in the built site, over the published ones of the same name. Two static folders are not
 * enough: which of two files of one name the build keeps is not said, and the pages would show the old one.
 */
export const previewCaptures = (preview) => () => ({
  name: 'preview-captures',
  async postBuild({ outDir }) {
    cpSync(preview, outDir, { recursive: true });
  },
});
