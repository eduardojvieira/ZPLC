// The landing and the download page of the built site say and offer what PUB-004 of spec 014 asks, in every language of the site.
//
//   bun tools/docs/check-site-pages.ts     after `bun run docs:build`
//
// It reads the HTML that a visitor gets (docs/build), so it knows nothing of how a page is composed or where its texts are kept: a new
// design of these pages changes only docs/ (specs/014-zplc-2-1-release-quality/site-redesign.md, SR-23). A page must:
//
//   - have one title, and in each language the headings and the links of the English page, with a title in its own words;
//   - show only pictures that the site has and whose capture is not pending (SR-05), each image with an alt text;
//   - carry no notice about evidence, and say nothing that lets a reader conclude that a board was proven (SR-04, owner 2026-12-22).
//     The notice stays on the pages where a person decides about a board (NOTICE_PAGES), and this check holds that it is there;
//   - landing: say what ZPLC is, name the version it presents, and lead to the download, the first lesson and the what's-new page;
//   - download: link every installer that the release pipeline writes, and their checksums.
//
// The rules about words are written for English and Spanish. Another language is held to the English page by the first two points, and
// the words of a notice in English are refused in it too.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { installerNames } from '../ci/release/verify-installers';

const ROOT = new URL('../../', import.meta.url).pathname;
const BASE = '/ZPLC';
/** The language at the root of the site; the others are below their code. */
const DEFAULT_LOCALE = 'en';
const RELEASES = 'https://github.com/eduardojvieira/ZPLC/releases';

/** The pages where a person decides about a board, by address: they say that none has been proven (SR-04). */
export const NOTICE_PAGES = [
  '/docs/tutorials/first-board/',
  '/docs/guides/flash-firmware/',
  '/docs/getting-started/',
  '/docs/safety-and-limitations/',
  '/docs/reference/capabilities-evidence/',
];

/** What ZPLC is, in the terms of section 2 of the spec: its four legs, by the words of each language. */
const LEGS: Record<string, [string, RegExp][]> = {
  en: [
    ['teaches', /\blearn/i],
    ['programs', /\bprogram/i],
    ['simulates', /\bsimulat/i],
    ['goes on a board', /\bboards?\b|\bmicrocontrollers?\b/i],
  ],
  es: [
    ['teaches', /\baprend/i],
    ['programs', /\bprogram/i],
    ['simulates', /\bsim[uú]l/i],
    ['goes on a board', /\bplacas?\b|\bmicrocontroladores?\b/i],
  ],
};

/** A sentence that says what was not tested, or that something was only checked up to a level. */
const NOTICE = [
  /\bcross-build\b/i,
  /\b(?:nobody|no one|not one)\b[^.]*\b(?:has|have)\b[^.]*\b(?:run|recorded|tested|tried|verified|flashed)\b/i,
  /\bno (?:run|board|program)\b[^.]*\b(?:has|is|was)\b[^.]*\b(?:run|recorded|tested|tried|verified|flashed)\b/i,
  /\bnot (?:yet )?(?:been )?(?:recorded|tested|verified|validated)\b/i,
  /\bwhat has been verified\b/i,
  /\bcompilaci[oó]n cruzada\b/i,
  /\b(?:nadie|ninguna?)\b[^.]*\b(?:ha|han|est[aá]|fue)\b[^.]*\b(?:ejecutado|registrad[oa]|probad[oa]|verificad[oa]|grabado)\b/i,
  /\b(?:todav[ií]a|a[uú]n) no (?:hay|se ha|est[aá])\b/i,
  /\bqu[eé] se ha (?:verificado|probado)\b/i,
];
/** A sentence that says that a board was proven, or that one controls a machine. */
const CLAIM = [
  /\bboards?\b[^.]*\bcontrols? (?:a|the|your) (?:real )?machine/i,
  /\bboards?\b (?:is|are|was|were|has been|have been) (?:tested|verified|validated|proven|certified|ready)\b/i,
  /\b(?:tested|verified|validated|proven) (?:on|with)\b[^.]*\b(?:boards?|hardware)\b/i,
  /\bplacas?\b[^.]*\bcontrolan? (?:una|la|su) m[aá]quina/i,
  /\bplacas?\b (?:est[aá]n?|fue|fueron|ha sido|han sido) (?:probad|verificad|validad|certificad)/i,
  /\b(?:probad|verificad|validad|comprobad)[oa]s? (?:en|con)\b[^.]*\b(?:placas?|hardware)\b/i,
];
/** How a page of NOTICE_PAGES says it, in either language: nobody has done it, no board has it, or the level by its name. */
const HAS_NOTICE =
  /\b(?:nobody|no one|no board|nadie|ninguna placa)\b[^.|]*\b(?:has|ha|tiene)\b|\bcross-build\b|\bcompilaci[oó]n cruzada\b/i;

interface Page {
  /** What it says: its description, its visible text and the text of its images, an element apart from the next by a space. */
  text: string;
  title: string;
  titles: number;
  headings: number;
  /** The addresses it links, without the base and the language of the site; an outside link as it is. */
  links: Set<string>;
  /** The files it shows, below the site, with whether an image lacks its alt text. */
  pictures: { file: string; noAlt: boolean }[];
}

/** An address of the site without its base, its language and what follows the path; any other address as it is. */
function local(href: string, prefix: string): string {
  const root = `${BASE}${prefix}`;
  return href.startsWith(root) ? `/${href.slice(root.length).replace(/[?#].*$/, '')}` : href;
}

function readPage(html: string, prefix: string): Page {
  const page: Page = { text: '', title: '', titles: 0, headings: 0, links: new Set(), pictures: [] };
  let inTitle = false;
  const show = (address: string | null, noAlt = false) => {
    if (address && !address.startsWith('data:')) page.pictures.push({ file: local(address, prefix), noAlt });
  };
  new HTMLRewriter()
    .on('meta[name="description"]', { element: (meta) => void (page.text += `${meta.getAttribute('content') ?? ''} `) })
    .on('main *', { element: () => void (page.text += ' ') })
    .on('main', { text: (chunk) => void (page.text += chunk.text) })
    .on('main h1', {
      element: (heading) => {
        page.titles += 1;
        inTitle = true;
        heading.onEndTag(() => void (inTitle = false));
      },
      text: (chunk) => void (page.title += inTitle ? chunk.text : ''),
    })
    .on('main h1, main h2, main h3, main h4', { element: () => void (page.headings += 1) })
    .on('main a[href]', { element: (link) => void page.links.add(local(link.getAttribute('href')!, prefix)) })
    .on('main img', {
      element: (image) => {
        page.text += ` ${image.getAttribute('alt') ?? ''} `;
        show(image.getAttribute('src'), image.getAttribute('alt') === null);
      },
    })
    .on('main video, main source', { element: (media) => show(media.getAttribute('src')) })
    .on('main video', { element: (video) => show(video.getAttribute('poster')) })
    .on('main img, main source', {
      element: (image) => {
        for (const candidate of (image.getAttribute('srcset') ?? '').split(',')) show(candidate.trim().split(/\s+/)[0] || null);
      },
    })
    .transform(html);
  page.text = page.text.replace(/\s+/g, ' ');
  return page;
}

/**
 * The sources of the site's own pages, below the repository, wherever one keeps its texts (SR-23): the guards of the public text read
 * them all, so a new file for a language needs no change in a guard. Tests and types hold no text of the site.
 */
export function siteSources(root = ROOT): string[] {
  const dir = join(root, 'docs/src');
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(?:jsx?|tsx?|mdx?|json)$/.test(name) && !/\.test\.\w+$|\.d\.ts$/.test(name))
    .map((name) => `docs/src/${name}`)
    .sort();
}

/** The pictures that wait for the capture run: the `capture-pending:` markers of the sources of the site. */
export function pendingPictures(root = ROOT): Set<string> {
  const texts = siteSources(root).map((file) => readFileSync(join(root, file), 'utf8'));
  return new Set(texts.flatMap((text) => [...text.matchAll(/capture-pending:\s*(\S+)/g)].map((match) => match[1]!)));
}

/** The words around what a rule found, to be told which sentence it is. */
const found = (rules: RegExp[], text: string): string | undefined =>
  rules
    .map((rule) => rule.exec(text)?.[0])
    .find((words) => words !== undefined)
    ?.slice(0, 160);

export function sitePageProblems(buildDir: string, tag: string, pending: ReadonlySet<string>, locales: readonly string[]): string[] {
  const problems: string[] = [];
  const version = tag.replace(/^v/, '');
  const english = new Map<string, Page>();
  for (const locale of locales) {
    const prefix = locale === DEFAULT_LOCALE ? '/' : `/${locale}/`;
    const read = (address: string): Page | undefined => {
      const file = join(buildDir, prefix, address, 'index.html');
      if (existsSync(file)) return readPage(readFileSync(file, 'utf8'), prefix);
      problems.push(`${prefix}${address.slice(1)}: is not in the site`);
      return undefined;
    };
    for (const address of ['/', '/download/']) {
      const page = read(address);
      if (!page) continue;
      const say = (problem: string) => problems.push(`${prefix}${address.slice(1)}: ${problem}`);
      if (page.titles !== 1) say(`has ${page.titles} titles (h1) in its main part`);
      if (/\bLab\b/.test(page.text)) say('says "Lab"');
      const notice = found(NOTICE, page.text);
      if (notice) say(`carries a notice about evidence: "${notice}"`);
      const claim = found(CLAIM, page.text);
      if (claim && !notice) say(`lets a reader conclude that a board was proven: "${claim}"`);

      for (const { file, noAlt } of page.pictures) {
        if (!file.startsWith('/') || !existsSync(join(buildDir, prefix, file))) say(`shows ${file}, which the site does not have`);
        else if (pending.has(file.replace(/^\/img\//, ''))) say(`shows ${file}, whose capture is pending`);
        if (noAlt) say(`shows ${file} with no alt text`);
      }

      if (address === '/') {
        for (const [leg, words] of LEGS[locale] ?? []) if (!words.test(page.text)) say(`does not say that ZPLC ${leg}`);
        const label = version.split('.').slice(0, 2).join('.');
        if (!page.text.includes(label)) say(`does not name the version it presents, ${label}`);
        for (const target of ['/download/', '/docs/learn/lessons/first-blink-simulation/', '/docs/release-notes/whats-new/'])
          if (!page.links.has(target)) say(`has no link to ${target}`);
      } else {
        for (const name of [...installerNames(version).map((installer) => installer.name), 'SHA256SUMS'])
          if (!page.links.has(`${RELEASES}/download/${tag}/${name}`)) say(`has no link to ${name} of ${tag}`);
      }

      const model = english.get(address);
      if (!model) {
        english.set(address, page);
        continue;
      }
      if (page.title === model.title) say('has the title of the English page');
      if (page.headings !== model.headings) say(`has ${page.headings} headings, the English page has ${model.headings}`);
      for (const link of model.links)
        if (link.startsWith('/') && !page.links.has(link)) say(`does not lead to ${link}, as the English page does`);
    }
    for (const address of NOTICE_PAGES) {
      const page = read(address);
      if (page && !HAS_NOTICE.test(page.text))
        problems.push(`${prefix}${address.slice(1)}: does not say that no board has been proven, and a person decides about a board there`);
    }
  }
  return problems;
}

if (import.meta.main) {
  const { default: config } = (await import(join(ROOT, 'docs/docusaurus.config.js'))) as {
    default: { customFields: { releaseTag: string }; i18n: { locales: string[] } };
  };
  const { locales } = config.i18n;
  const problems = sitePageProblems(join(ROOT, 'docs/build'), config.customFields.releaseTag, pendingPictures(), locales);
  if (problems.length > 0) {
    console.error(problems.map((message) => `site pages: ${message}`).join('\n'));
    process.exit(1);
  }
  console.log(`site pages: the landing and the download page hold in ${locales.join(', ')}`);
}
