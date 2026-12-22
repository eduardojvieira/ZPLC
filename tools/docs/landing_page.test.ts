// The landing and the download page of the site as a visitor gets them (PUB-004 of spec 014, with the owner's decision of S-26): what
// ZPLC is, what the release adds, the way to the download and to the first lesson, in every language of the site; no notice about
// evidence and no claim in its place (SR-04 of specs/014-zplc-2-1-release-quality/site-redesign.md); no picture that is missing or
// still to be taken (SR-05).
//
// The rules live in check-site-pages.ts and read the HTML that `bun run docs:build` writes, after it, in `bun run check:docs` and CI.
// Here each rule is tried on small pages. Nothing here or there names a component, a section, a file of texts or the number of
// anything: the composition of the pages is free, and its own tests live beside it, in docs/src.
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { installerNames } from '../ci/release/verify-installers';
import { NOTICE_PAGES, pendingPictures, sitePageProblems } from './check-site-pages';

const ROOT = new URL('../../', import.meta.url).pathname;
const TAG = 'v2.1.0';
const RELEASES = 'https://github.com/eduardojvieira/ZPLC/releases';
const made: string[] = [];
const scratch = (prefix: string) => {
  const dir = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), prefix));
  made.push(dir);
  return dir;
};
afterEach(() => {
  while (made.length) rmSync(made.pop()!, { recursive: true, force: true });
});
const write = (dir: string, name: string, content: string) => {
  mkdirSync(dirname(join(dir, name)), { recursive: true });
  writeFileSync(join(dir, name), content);
};

const landing = {
  en:
    '<h1>Learn and program a PLC</h1><p>ZPLC: write a program, simulate it, try it on a board.</p><h2>New in 2.1</h2>' +
    '<a href="/ZPLC/download/">Download</a><a href="/ZPLC/docs/learn/lessons/first-blink-simulation/">First lesson</a>' +
    '<a href="/ZPLC/docs/release-notes/whats-new/">What is new</a><img src="/ZPLC/img/a.png" alt="A program">',
  es:
    '<h1>Aprenda y programe un PLC</h1><p>ZPLC: aprenda, escriba un programa, simúlelo, pruébelo en una placa.</p><h2>Nuevo en 2.1</h2>' +
    '<a href="/ZPLC/es/download/">Descargar</a><a href="/ZPLC/es/docs/learn/lessons/first-blink-simulation/">Primera lección</a>' +
    '<a href="/ZPLC/es/docs/release-notes/whats-new/">Novedades</a><img src="/ZPLC/es/img/a.png" alt="Un programa">',
};
const files = [...installerNames('2.1.0').map((installer) => installer.name), 'SHA256SUMS'];
const links = files.map((name) => `<a href="${RELEASES}/download/${TAG}/${name}">${name}</a>`).join('');
const download = { en: `<h1>Download ZPLC</h1>${links}`, es: `<h1>Descargar ZPLC</h1>${links}` };
const notice = {
  en: '<h1>First board</h1><p>Nobody has executed it on a board.</p>',
  es: '<h1>Primera placa</h1><p>Nadie la ha ejecutado en una placa.</p>',
};

/** A built site with every page the check reads, some of them changed: a key is an address, `/` or `/es/download/`. */
function site(change: Record<string, (main: string) => string> = {}, more: Record<string, string> = {}): string {
  const dir = scratch('site-pages-');
  const pages: Record<string, string> = { ...more };
  for (const [lang, prefix] of [
    ['en', '/'],
    ['es', '/es/'],
  ] as const) {
    pages[prefix] = landing[lang];
    pages[`${prefix}download/`] = download[lang];
    for (const page of NOTICE_PAGES) pages[`${prefix}${page.slice(1)}`] = notice[lang];
    write(dir, `${prefix}img/a.png`, 'x');
  }
  for (const [address, main] of Object.entries(pages)) {
    const body = change[address]?.(main) ?? main;
    const head = '<head><title>ZPLC</title></head>';
    write(dir, `${address}index.html`, `<!doctype html><html>${head}<body><nav><h1>Nav</h1></nav><main>${body}</main></body></html>`);
  }
  return dir;
}
const problems = (dir: string, pending: string[] = [], locales = ['en', 'es']) => sitePageProblems(dir, TAG, new Set(pending), locales);
const adding = (part: string) => (html: string) => html + part;

describe('the landing page of the built site (PUB-004)', () => {
  test('passes when it says what ZPLC is and what the release adds, and leads to the download and the first lesson', () => {
    expect(problems(site())).toEqual([]);
  });

  test('needs each of those things in each language', () => {
    const without = (part: string) => (html: string) => html.replaceAll(part, '');
    expect(problems(site({ '/': without('simulate') }))).toEqual(['/: does not say that ZPLC simulates']);
    expect(problems(site({ '/es/': without('placa') }))).toEqual(['/es/: does not say that ZPLC goes on a board']);
    expect(problems(site({ '/es/': without('2.1') }))).toEqual(['/es/: does not name the version it presents, 2.1']);
    for (const address of ['/download/', '/docs/learn/lessons/first-blink-simulation/', '/docs/release-notes/whats-new/'])
      expect(problems(site({ '/': (html) => html.replace(`/ZPLC${address}`, '/ZPLC/') }))).toContain(`/: has no link to ${address}`);
  });

  test('has one title of its own, whatever the navigation around it holds', () => {
    expect(problems(site({ '/': (html) => html.replace(/<h1>.*<\/h1>/, '') }))).toContain('/: has 0 titles (h1) in its main part');
  });

  test('says and offers the same in every language, each in its own words', () => {
    expect(problems(site({ '/': adding('<a href="/ZPLC/docs/learn/">Learn</a>') }))).toEqual([
      '/es/: does not lead to /docs/learn/, as the English page does',
    ]);
    expect(problems(site({ '/es/': (html) => html.replace(/<h1>.*<\/h1>/, '<h1>Learn and program a PLC</h1>') }))).toEqual([
      '/es/: has the title of the English page',
    ]);
    expect(problems(site({ '/es/': adding('<h2>Más</h2>') }))).toEqual(['/es/: has 3 headings, the English page has 2']);
  });

  test('holds a third language to the English page with no rule of its own (SR-23)', () => {
    const dir = site(
      {},
      {
        '/xx/': landing.en.replaceAll('/ZPLC/', '/ZPLC/xx/').replace(/<h1>.*<\/h1>/, '<h1>Zzyzx</h1>'),
        '/xx/download/': download.en.replace('Download', 'Zzyzx'),
        ...Object.fromEntries(NOTICE_PAGES.map((page) => [`/xx${page}`, notice.en])),
      },
    );
    expect(problems(dir, [], ['en', 'es', 'xx'])).toEqual(['/xx/: shows /img/a.png, which the site does not have']);
    write(dir, 'xx/img/a.png', 'x');
    expect(problems(dir, [], ['en', 'es', 'xx'])).toEqual([]);
    expect(problems(dir, [], ['en', 'es', 'yy'])).toContain('/yy/: is not in the site');
  });

  test('never says "Lab"', () => {
    expect(problems(site({ '/': (html) => html.replace('ZPLC:', 'ZPLC Lab:') }))).toEqual(['/: says "Lab"']);
  });
});

describe('neither page carries a notice about evidence, and neither claims anything in its place (SR-04)', () => {
  // what the two pages said until 2026-12-22, in both languages
  const NOTICES = [
    'The board builds are cross-build only: they compile.',
    'No run on a physical board is recorded yet.',
    'Nobody has run a program on a board yet.',
    'Not one of them has run a program on hardware yet.',
    'At every step it says what has been verified, and at what level.',
    'Las compilaciones para placa son solo de compilación cruzada.',
    'Todavía no hay registrada ninguna ejecución en una placa física.',
    'Nadie ha ejecutado todavía un programa en una placa.',
    'Ninguna ha ejecutado todavía un programa en hardware.',
    'En cada paso indica qué se ha verificado y a qué nivel.',
    // the same in other words (the verifier of W0)
    'The boards have not been tried yet.',
    'Untested on hardware',
    'It has never run on a board.',
    'No board has been proven.',
    'Cross-compiled only',
    'The firmware is only built, never flashed.',
    'Las placas no se han probado.',
    'Sin probar en hardware',
    'Solo compilación',
    'Nunca se ha ejecutado en una placa.',
    'El firmware solo se compila.',
  ];
  const CLAIMS = [
    'From a first rung of Ladder to a board that controls a machine.',
    'It is tested with a fake board, the simulator and the board builds.',
    'Every board is tested.',
    'De un primer peldaño de escalera a una placa que controla una máquina.',
    'Está probado con una placa simulada.',
    'Todas las placas están verificadas.',
    'Works on real hardware',
    'Your program runs on seven boards.',
    'Supported boards',
    'ZPLC supports your board.',
    'Seven tested boards',
    'Boards that control machines',
    'Control a real machine with your board.',
    'Funciona en siete placas',
    'Su programa se ejecuta en su placa.',
    'Siete placas probadas',
    'Placas compatibles',
    'Placas que controlan máquinas',
    'Controle una máquina real con una placa.',
  ];
  const INNOCENT = [
    'Programs run here with no board. You need no board on the desk.',
    'It never forces a value, flashes, deploys, or starts or stops a program on a board.',
    'Try it on your board and tell us how it went. Watch the program run a simulated machine.',
    'Aquí los programas se ejecutan sin placa. No necesita hardware.',
    'Véalo controlar una máquina simulada y pruébelo después en una placa.',
    'No program is recorded.',
    'The runtime builds for seven boards: try it on yours.',
    'Your program runs in the simulator on your computer. Run it on your own board next.',
    'El runtime se compila para siete placas: pruébelo en la suya.',
    'Las máquinas simuladas que controla su programa. ¿Probó una placa? Cuéntenos.',
  ];

  test('refuses each notice they carried, on both pages', () => {
    for (const address of ['/', '/es/', '/download/', '/es/download/'])
      for (const text of NOTICES)
        expect({ text, problems: problems(site({ [address]: adding(`<p>${text}</p>`) })) }).toEqual({
          text,
          problems: [expect.stringMatching(new RegExp(`^${address}: carries a notice about evidence: "`))],
        });
  });

  test('refuses a sentence that says a board was tested or controls a machine', () => {
    for (const text of CLAIMS)
      expect({ text, problems: problems(site({ '/': adding(`<p>${text}</p>`) })) }).toEqual({
        text,
        problems: [expect.stringMatching(/^\/: lets a reader conclude that a board was proven: "/)],
      });
  });

  test('lets the pages say what needs no board and invite people to try one', () => {
    for (const text of INNOCENT)
      expect({ text, problems: problems(site({ '/': adding(`<p>${text}</p>`) })) }).toEqual({ text, problems: [] });
  });

  test('reads what a search engine, a shared link and a screen reader say too', () => {
    for (const [at, words] of [
      ['<title>ZPLC', '<title>Untested on hardware'],
      ['<head>', '<head><meta name="description" content="Untested on hardware">'],
      ['<head>', '<head><meta property="og:title" content="Untested on hardware">'],
      ['<head>', '<head><meta property="og:description" content="Untested on hardware">'],
      ['</main>', '<figure aria-label="Untested on hardware"></figure></main>'],
      ['</main>', '<abbr title="Untested on hardware">ZPLC</abbr></main>'],
      ['</main>', '<img src="/ZPLC/img/a.png" alt="Untested on hardware"></main>'],
    ] as const) {
      const dir = site();
      write(dir, 'index.html', readFileSync(join(dir, 'index.html'), 'utf8').replace(at, words));
      expect({ words, problems: problems(dir) }).toEqual({
        words,
        problems: ['/: carries a notice about evidence: "Untested on hardware"'],
      });
    }
  });

  test('reads one sentence or element at a time: two that are innocent alone make no notice and no claim', () => {
    expect(
      problems(site({ '/': adding('<ul><li>Boards</li><li>Tested in the simulator</li></ul><p>Works. On a board, try it.</p>') })),
    ).toEqual([]);
  });

  test('keeps the notice where a person decides about a board', () => {
    expect(NOTICE_PAGES).toEqual([
      '/docs/tutorials/first-board/',
      '/docs/guides/flash-firmware/',
      '/docs/getting-started/',
      '/docs/safety-and-limitations/',
      '/docs/reference/capabilities-evidence/',
    ]);
    // the name of the level, or a "nobody" about something else, is not the notice
    const empty = ['Pruébela.', 'Every level: cross-build, target.', 'Nadie ha terminado el curso.', 'Nobody has time. Choose a board.'];
    for (const page of NOTICE_PAGES)
      for (const text of empty)
        expect({ text, problems: problems(site({ [`/es${page}`]: () => `<h1>Placa</h1><p>${text}</p>` })) }).toEqual({
          text,
          problems: [`/es${page}: does not say that no board has been proven, and a person decides about a board there`],
        });
  });
});

describe('the pictures of both pages', () => {
  test('exist in the site, whatever element shows them, and say what they show', () => {
    const shown = (part: string) => problems(site({ '/download/': adding(part) })).filter((problem) => problem.startsWith('/download/'));
    expect(shown('<img src="/ZPLC/img/gone.png" alt="">')).toEqual(['/download/: shows /img/gone.png, which the site does not have']);
    expect(shown('<picture><source srcset="/ZPLC/img/a.png 1x, /ZPLC/img/gone.webp 2x"></picture>')).toEqual([
      '/download/: shows /img/gone.webp, which the site does not have',
    ]);
    expect(shown('<video src="/ZPLC/img/gone.webm" poster="/ZPLC/img/a.png"></video>')).toEqual([
      '/download/: shows /img/gone.webm, which the site does not have',
    ]);
    expect(shown('<img src="https://example.org/a.png" alt="">')).toEqual([
      '/download/: shows https://example.org/a.png, which the site does not have',
    ]);
    expect(shown('<img src="/ZPLC/img/a.png">')).toEqual(['/download/: shows /img/a.png with no alt text']);
  });

  test('are never one that is still to be taken from the candidate, even when an old file has its name (SR-05)', () => {
    expect(problems(site(), ['a.png'])).toEqual([
      '/: shows /img/a.png, whose capture is pending',
      '/es/: shows /img/a.png, whose capture is pending',
    ]);
  });

  test('are pending while a source of the site holds their marker', () => {
    const src = scratch('site-src-');
    write(src, 'docs/src/any/file.js', "// capture-pending: editors/st-en.png (PUB-003)\nconst x = 'editors/ld-en.png';\n");
    expect(pendingPictures(src)).toEqual(new Set(['editors/st-en.png']));
  });
});

describe('the download page of the built site', () => {
  test('links every installer the release pipeline writes, and their checksums, in every language', () => {
    const missing = files[3]!;
    expect(problems(site({ '/es/download/': (html) => html.replaceAll(missing, 'other.exe') }))).toEqual([
      `/es/download/: has no link to ${missing} of ${TAG}`,
    ]);
    expect(problems(site({ '/download/': (html) => html.replaceAll('SHA256SUMS', 'x') }))).toEqual([
      `/download/: has no link to SHA256SUMS of ${TAG}`,
    ]);
  });
});

test('no source of the site writes a version of the product by hand: it comes from the release tag', () => {
  const found: string[] = [];
  const dir = join(ROOT, 'docs/src');
  for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    if (!/\.(jsx?|tsx?|mdx?|json)$/.test(name) || /\.test\.|\.d\.ts$/.test(name)) continue;
    readFileSync(join(dir, name), 'utf8')
      .split('\n')
      .forEach((line, index) => {
        const comment = /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line);
        if (!comment && /\bv?2\.\d+(\.\d+)?\b/.test(line)) found.push(`${name}:${index + 1}: ${line.trim()}`);
      });
  }
  expect(found).toEqual([]);
});
