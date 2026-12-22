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
//
// A list of words cannot judge a page: it stops the old phrases and their plain variants from coming back, and a notice or a claim in
// other words passes it. A person reads both pages, in each language, at each stop of site-redesign.md.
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

// The rules of the words read one sentence at a time, without its accents (`plain`).

/** A sentence that says what was not tested, or that something was only built. */
const NOTICE = [
  /\bcross-(?:build|compil)/i,
  /\b(?:untested|unverified|unproven)\b/i,
  /\b(?:builds?|built|compile[sd]?) only\b|\bonly (?:builds?|built|compile[sd]?)\b/i,
  /\b(?:nobody|not? one|none|no (?:run|board))\b.*\b(?:has|have|is|are)\b.*\b(?:run|recorded|tested|tried|verified|proven|flashed)\b/i,
  /\bno program has (?:ever |been )*run\b/i,
  /\b(?:not|never)(?: yet| ever| been)* (?:tested|tried|verified|validated|proven)\b/i,
  /\b(?:not|never)(?: yet| ever| been)* (?:run|recorded|flashed)\b.*\b(?:boards?|hardware)\b/i,
  /\bwhat has been (?:verified|tested|proven)\b/i,
  /\bcompila(?:cion|d[oa]s?) cruzad|\bcompilad[oa]s? de forma cruzada\b/i,
  /\bsolo (?:se |esta |estan |de )?compila/i,
  /\b(?:nadie|ningun[oa]?)\b.*\b(?:ha|han|esta|fue)\b.*\b(?:ejecutad|registrad|probad|verificad|grabad)/i,
  /\b(?:todavia|aun) no (?:hay|se ha|esta)/i,
  /\bno (?:se )?(?:ha|han|esta|estan|fue|fueron) (?:sido )?(?:probad|verificad|validad|comprobad)/i,
  /\b(?:sin probar|sin verificar|no probad[oa]s?)\b/i,
  /\bnunca (?:se )?(?:ha|han)\b.*\b(?:ejecutad|probad|verificad|grabad)/i,
  /\bque se ha (?:verificado|probado)\b/i,
];

const A = '(?:(?:a|an|the|your|any|every|each|all|real|physical|seven) )*';
const UNA = '(?:(?:una|un|la|las|su|sus|cada|cualquier|todas|siete) )*';
const PROVEN = 'tested|verified|validated|proven|certified|supported|ready';
const PROBADA = 'probad|verificad|validad|comprobad|certificad|soportad|admitid|compatible';
/** A sentence that says that a board works, is supported or was proven, or that one controls a machine. */
const CLAIM = [
  new RegExp(`\\bboards?\\b.*\\bcontrol(?:s|ling)? ${A}machines?\\b`, 'i'),
  /\b(?:control|run|drive|operate)(?:s|ling|ning)? (?:a |the |your )?real (?:machine|plant)/i,
  new RegExp(`\\b(?:works?|runs|running|${PROVEN}) (?:on|with|for) ${A}(?:\\w+ )?(?:boards?|hardware)\\b`, 'i'),
  new RegExp(`\\b(?:compatible|working|${PROVEN}) boards?\\b`, 'i'),
  /\bsupports?\b.*\bboards?\b/i,
  new RegExp(`\\bboards? (?:works?|runs?|(?:is|are|was|were|has been|have been) (?:${PROVEN}))\\b`, 'i'),
  new RegExp(`\\bplacas?\\b.*\\bcontrol(?:a|an|ar|e|en) ${UNA}maquinas?\\b(?! simulad)`, 'i'),
  /\bcontrol(?:a|an|ar|e|en) (?:una |la |su |sus |las )?maquinas? real/i,
  new RegExp(`\\b(?:funcionan?|se ejecutan?|(?:${PROBADA})\\w*) (?:en|con) ${UNA}(?:placas?|hardware)\\b`, 'i'),
  new RegExp(`\\bplacas? (?:estan? |fue |fueron |ha sido |han sido |son )?(?:${PROBADA})`, 'i'),
];

/** How a page of NOTICE_PAGES says it, in either language: nobody has done it on a board, or no board has it. */
const HAS_NOTICE = [
  /\b(?:nobody|no one) has\b.*\b(?:executed|run|recorded|flashed|tested)\b.*\bboard\b/i,
  /\bno board has (?:it|a|been)\b/i,
  /\bnadie (?:la |lo |los )?ha\b.*\b(?:ejecutado|registrado|grabado|probado)\b.*\bplaca\b/i,
  /\bninguna placa (?:lo )?(?:tiene|ha)\b/i,
];

/** What separates two elements in `Page.text`, so that no sentence runs from one into the next. */
const BREAK = '\n';
const INLINE = new Set(['a', 'abbr', 'b', 'code', 'em', 'i', 'span', 'strong']);

interface Page {
  /** What it says: the title and the descriptions of its head, its visible text, and the texts that only a reader aid says. */
  text: string;
  /** The same, by sentence and by element. */
  sentences: string[];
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
  const page: Page = { text: '', sentences: [], title: '', titles: 0, headings: 0, links: new Set(), pictures: [] };
  // the texts of attributes are kept apart, so that they do not cut the sentence of the element around them
  let aside = '';
  const say = (text: string | null) => void (aside += text ? `${BREAK}${text}` : '');
  let inTitle = false;
  const show = (address: string | null, noAlt = false) => {
    if (address && !address.startsWith('data:')) page.pictures.push({ file: local(address, prefix), noAlt });
  };
  new HTMLRewriter()
    .on('head title', { text: (chunk) => void (page.text += chunk.text + (chunk.lastInTextNode ? BREAK : '')) })
    .on('meta[name="description"], meta[property="og:title"], meta[property="og:description"]', {
      element: (meta) => say(meta.getAttribute('content')),
    })
    .on('main *', {
      element: (element) => {
        page.text += INLINE.has(element.tagName) ? ' ' : BREAK;
        for (const attribute of ['aria-label', 'title', 'alt']) say(element.getAttribute(attribute));
      },
    })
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
    .on('main img', { element: (image) => show(image.getAttribute('src'), image.getAttribute('alt') === null) })
    .on('main video, main source', { element: (media) => show(media.getAttribute('src')) })
    .on('main video', { element: (video) => show(video.getAttribute('poster')) })
    .on('main img, main source', {
      element: (image) => {
        for (const candidate of (image.getAttribute('srcset') ?? '').split(',')) show(candidate.trim().split(/\s+/)[0] || null);
      },
    })
    .transform(html);
  page.sentences = `${page.text}${aside}`
    .split(BREAK)
    .flatMap((part) =>
      part
        .replace(/\s+/g, ' ')
        .trim()
        .split(/(?<=[.!?]) /),
    )
    .filter(Boolean);
  page.text = page.sentences.join(' ');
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

const plain = (sentence: string) => sentence.normalize('NFD').replace(/\p{M}/gu, '');
/** The first sentence that a rule finds. */
const found = (rules: RegExp[], sentences: string[]): string | undefined =>
  sentences.find((sentence) => rules.some((rule) => rule.test(plain(sentence))))?.slice(0, 160);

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
      const notice = found(NOTICE, page.sentences);
      if (notice) say(`carries a notice about evidence: "${notice}"`);
      const claim = found(CLAIM, page.sentences);
      if (claim && claim !== notice) say(`lets a reader conclude that a board was proven: "${claim}"`);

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
      if (page && !found(HAS_NOTICE, page.sentences))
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
