import { describe, expect, it } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import {
  applyAllowlist,
  boardEvidence,
  checkSentence,
  checkSurface,
  publicLessonCount,
  loadRegistry,
  loadTruth,
  numberOf,
  registryErrors,
  sentencesOf,
  surfaces,
  unreleasedSection,
  type Finding,
  type Registry,
  type Truth,
} from './check_capability_claims';
import { alternativePairs } from '../../packages/zplc-ide/src/learn/lessonSiblings';

const FENCE = '`'.repeat(3);
const registry = loadRegistry();
const real = loadTruth();
const truth = (change: Partial<Truth> = {}): Truth => ({ ...real, ...change });
const findings = (sentence: string, using: Truth = real, rules: Registry = registry) => checkSentence('p.md', 1, sentence, rules, using);
const ids = (sentence: string, using: Truth = real) => findings(sentence, using).map((finding) => finding.rule);

// SR-23 (spec 014): the texts of the site's own pages may live in any file of docs/src, one for each language, and stay public text.
it('reads every source of the site, wherever a language keeps its texts, and no test or type of them', () => {
  const root = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'claim-surfaces-'));
  try {
    for (const pages of ['docs/docs', 'docs/i18n/es/docusaurus-plugin-content-docs/current'])
      mkdirSync(join(root, pages), { recursive: true });
    for (const name of ['pages/index.js', 'components/Landing/texts/pt.js', 'data/words.json', 'components/Landing/a.test.js', 'x.d.ts']) {
      mkdirSync(dirname(join(root, 'docs/src', name)), { recursive: true });
      writeFileSync(join(root, 'docs/src', name), "'ZPLC is certified.'");
    }
    const site = surfaces(root).filter((surface) => surface.kind === 'site');
    expect(site.map((surface) => surface.file).sort()).toEqual([
      'docs/src/components/Landing/texts/pt.js',
      'docs/src/data/words.json',
      'docs/src/pages/index.js',
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

describe('capability claims: what the public text says ZPLC can do is backed by a check (DOC-012)', () => {
  it('reads sentences across wrapped lines, and leaves out code, front matter and generated blocks', () => {
    const text = [
      '---',
      'title: A page',
      '---',
      '',
      'ZPLC runs on every board',
      'and it is certified.',
      '',
      `${FENCE}text`,
      'certified in a code block',
      FENCE,
      '',
      '{/* >>> GENERATED (tool): x. Do not edit. >>> */}',
      'certified in a generated block',
      '{/* <<< END GENERATED: x <<< */}',
      '',
      '- A list item that mentions `certified` as code.',
      '- A second item.',
    ].join('\n');
    expect(sentencesOf(text).map((found) => [found.line, found.sentence])).toEqual([
      [5, 'ZPLC runs on every board and it is certified.'],
      [16, 'A list item that mentions as code.'],
      [17, 'A second item.'],
    ]);
  });

  it('lets the header row of a table limit its rows, as "What it does not establish" does', () => {
    const table = [
      '| Level | What it establishes | What it does not establish |',
      '| --- | --- | --- |',
      '| Production-qualified | A package exists. | Safety certification. |',
    ].join('\n');
    expect(ids(sentencesOf(table)[0]!.sentence)).toEqual([]);
    expect(ids('Production-qualified: safety certification.')).toEqual(['safety']);
  });

  it('flags a capability that no executed check shows, and not the sentence that limits it', () => {
    expect(ids('Full ST support: variables, arrays, structs.')).toEqual(['full-language']);
    expect(ids('ZPLC is a hard real-time PLC.')).toEqual(['timing']);
    expect(ids('The runtime is SIL 2 certified.').sort()).toEqual(['safety']);
    expect(ids('ZPLC is tested on real hardware.')).toEqual(['hardware-tested']);
    expect(ids('The Raspberry Pi Pico runs your program.')).toEqual(['board-capability']);
    expect(ids('Modbus TCP is supported on every network board.')).toEqual(['communication-protocols']);
    // the browser runtime ships with a capability profile whose features are not all unavailable (IDE-025): the claim is
    // backed by it, and it is flagged again when a build has no such runtime
    expect(ids('The browser simulator runs your program.')).toEqual([]);
    expect(ids('The browser simulator runs your program.', truth({ wasmAvailable: false }))).toEqual(['browser-simulator']);
    // WORK is the memory region of the program and not the verb: a sentence that names it makes no claim
    expect(ids('The Modbus server serves every variable of WORK and RETAIN.')).toEqual([]);
    expect(ids('Modbus RTU works on every serial board.')).toEqual(['communication-protocols']);
    // the same words, as a limitation, are the honest text
    expect(ids('ZPLC is not SIL 2 certified.')).toEqual([]);
    expect(ids('No board has been tested on real hardware yet.')).toEqual([]);
    expect(ids('The Raspberry Pi Pico only cross-builds today.')).toEqual([]);
    expect(ids('The browser simulator is disabled until a verified artifact exists.')).toEqual([]);
  });

  it('flags a published timing figure that cites no hardware record, and passes one that links a record of a board (HIL-016)', () => {
    const cited = (sentence: string, cites: string[], using: Truth = real) =>
      checkSentence('p.md', 1, sentence, registry, using, cites).map((finding) => finding.rule);
    const withRecord = truth({ recordRefs: ['records/rpi-pico-rp2040-2026-10-11-ab12cd34.json'] });
    // a figure that was measured, said as a fact
    expect(ids('A scan of the blink program takes 120 µs on the Pico.')).toEqual(['timing-figure']);
    expect(ids('The measured jitter of the scan is 40 µs.')).toEqual(['timing-figure']);
    expect(ids('El jitter medido del scan es de 40 µs.')).toEqual(['timing-figure']);
    // with no record of any board there is nothing to cite, and a link to something else is not a record
    expect(cited('A scan takes 120 µs on the Pico.', ['../reference/boards.md'], withRecord)).toEqual(['timing-figure']);
    expect(cited('A scan takes 120 µs on the Pico.', [], withRecord)).toEqual(['timing-figure']);
    expect(cited('A scan takes 120 µs on the Pico.', ['records/rpi-pico-rp2040-2026-10-11-ab12cd34.json'], real)).toEqual([
      'timing-figure',
    ]);
    // the figure cites a record that the manifest lists
    expect(cited('A scan takes 120 µs on the Pico.', ['../../records/rpi-pico-rp2040-2026-10-11-ab12cd34.json'], withRecord)).toEqual([]);
    // a value that a person configures, a limit, or a sentence that limits what it says is not a measured figure
    expect(ids('A task interval is a whole number of milliseconds, from 1 to 3 600 000 ms.')).toEqual([]);
    expect(ids('The timeout of the watchdog is 1000 ms by default.')).toEqual([]);
    expect(ids('No scan time has been measured: a sleep of 20 ms is not a result.')).toEqual([]);
  });

  it('flags a channel or a signature that does not exist, and not the sentence that limits it (REL-028, REL-003)', () => {
    expect(ids('Install ZPLC with Homebrew.')).toEqual(['distribution-channel']);
    expect(ids('ZPLC is on the Microsoft Store and in winget.')).toEqual(['distribution-channel']);
    expect(ids('The macOS app is notarized and opens on every Mac.')).toEqual(['notarized-or-developer-signed']);
    expect(ids('The installer is signed through SignPath.')).toEqual(['notarized-or-developer-signed']);
    // the honest text of the install page
    expect(ids('Homebrew cask, Arch User Repository: not set up.')).toEqual([]);
    expect(ids('The app is signed only ad hoc and is not notarized, because notarization needs a paid Apple account.')).toEqual([]);
    expect(ids('Never notarized: macOS treats it as an app from an unidentified developer.')).toEqual([]);
  });

  it('takes the state of a language element from the executed cases, so a row that works backs its claim', () => {
    const rule: Registry = {
      schemaVersion: 1,
      counts: [],
      rules: [{ id: 'structures', pattern: '\\bstructs?\\b', evidence: { rows: ['data-types.struct'] } }],
    };
    expect(findings('Structs are supported.', truth({ rows: new Map([['data-types.struct', 'works']]) }), rule)).toEqual([]);
    expect(findings('Structs are supported.', truth({ rows: new Map([['data-types.struct', 'broken']]) }), rule)[0]!.message).toContain(
      'data-types.struct is broken',
    );
    expect(
      registryErrors({ ...rule, rules: [{ id: 'x', pattern: 'x', evidence: { rows: ['no.such.row'] } }] }, new Set(real.rows.keys()))[0],
    ).toContain('no.such.row');
  });

  it('backs a board claim only by a hardware record, and the browser simulator only by its capability profile', () => {
    expect(ids('The Raspberry Pi Pico runs your program.', truth({ hilBoards: ['rpi_pico'] }))).toEqual([]);
    expect(ids('The browser simulator runs your program.', truth({ wasmAvailable: true }))).toEqual([]);
    expect(real.hilBoards).toEqual([]);
    // the browser runtime ships, with a capability profile that has features that are not unavailable (IDE-025)
    expect(real.wasmAvailable).toBe(true);
  });

  it('takes a serial-hil board for no human-hil one, and its record only in a sentence that says the level', () => {
    const root = mkdtempSync(join(tmpdir(), 'zplc-claims-'));
    try {
      const record = (level: string) => ({
        schema: 'zplc.hil-record/1',
        firmware_version: '2.1.0',
        commit: '0'.repeat(40),
        image_sha256: 'a'.repeat(64),
        result: 'pass',
        evidence: level,
        evidence_level: level,
        ...(level === 'serial-hil' ? { exception: { by: 'a', order: 'b', date: '2026-12-28' } } : {}),
      });
      const place = (file: string, text: string) => {
        mkdirSync(dirname(join(root, file)), { recursive: true });
        writeFileSync(join(root, file), text);
      };
      const board = (id: string, ref: string) => ({ board_id: id, ide_id: id, evidence_refs: [ref] });
      place('firmware/app/boards/boards.json', JSON.stringify([board('serial', 'records/s.json'), board('person', 'records/p.json')]));
      place('records/s.json', JSON.stringify({ ...record('serial-hil'), board_id: 'serial' }));
      place('records/p.json', JSON.stringify({ ...record('hardware'), board_id: 'person' }));
      const library = 'firmware/zephyr/scripts/zplc_boards.py';
      place(library, '');
      cpSync(new URL(`../../${library}`, import.meta.url), join(root, library)); // the check runs it
      expect(boardEvidence(root)).toEqual({ hilBoards: ['person'], recordRefs: ['records/p.json'], serialRefs: ['records/s.json'] });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
    const using = truth({ hilBoards: [], recordRefs: [], serialRefs: ['records/s.json'] });
    const cited = (markdown: string) =>
      sentencesOf(markdown).flatMap((found) =>
        checkSentence('p.md', 1, found.sentence, registry, using, found.cites).map((one) => one.rule),
      );
    expect(cited('The Raspberry Pi Pico runs your program.')).toEqual(['board-capability']);
    expect(cited('ZPLC is tested on real hardware.')).toEqual(['hardware-tested']);
    expect(cited('The round trip took 9 ms at worst ([record](../records/s.json)).')).toEqual(['timing-figure']);
    expect(cited('Evidence level `serial-hil`: the round trip took 9 ms at worst ([record](../records/s.json)).')).toEqual([]);
    expect(cited('Evidence level `serial-hil`: the round trip took 9 ms at worst.')).toEqual(['timing-figure']);
  });

  it('holds a number that counts a thing to what the repository has, and a sentence about a release to nothing', () => {
    expect(real.counts.boards).toBeGreaterThanOrEqual(7);
    // a wrong number is wrong in a sentence that limits a capability too
    expect(ids(`Only ${numberWord(real.counts.boards - 1)} boards cross-build.`)).toEqual(['count-boards']);
    expect(ids(`The runtime builds for all ${numberWord(real.counts.boards - 1)} Zephyr boards.`)).toEqual(['count-boards']);
    expect(ids(`The runtime builds for ${numberWord(real.counts.boards)} Zephyr boards.`)).toEqual([]);
    // a subset is not a total
    expect(ids('The two boards of the STM32 family use plain TCP.')).toEqual([]);
    expect(ids(`Seis placas tienen un perfil de compilación.`)).toEqual(real.counts.boards === 6 ? [] : ['count-boards']);
    expect(ids('Start from 16 example projects.')).toEqual(['count-examples']);
    // "of N" names the whole set when no article follows, so a stale total is caught; "of the N" stays a subset
    expect(ids(`Start from one of ${real.counts.examples + 1} example projects.`)).toEqual(['count-examples']);
    expect(ids(`Start from one of ${real.counts.examples} example projects.`)).toEqual([]);
    expect(ids('Start from one of the 16 example projects.')).toEqual([]);
    expect(ids('Pick one of two learner boards.')).toEqual([]);
    expect(ids('Release 2.0.0-rc.3 cross-built the six board profiles.')).toEqual([]);
    expect(numberOf('Seis')).toBe(6);
    expect(numberOf('12')).toBe(12);
  });

  it('counts a Ladder sibling pair as one lesson, the way the public text does', () => {
    const lesson = (id: string, sha256: string, prerequisites: string[] = []) => ({ id, prerequisites, scenario: { sha256 } });
    const index = {
      lessons: [lesson('a', 'x'), lesson('a-ladder', 'x'), lesson('b', 'y'), lesson('b-ladder', 'y', ['b']), lesson('c', 'z')],
    };
    // a and a-ladder are alternatives (one lesson); b-ladder requires b, so it is a lesson of its own
    expect(publicLessonCount(index as never)).toBe(4);
    expect(real.counts.lessons).toBe(
      publicLessonCount(JSON.parse(readFileSync('packages/zplc-ide/src/generated/lessonIndex.json', 'utf8'))),
    );
  });

  it(
    'holds "N of them in two languages" to the number of Ladder sibling pairs (owner, 2026-11-13: "97 lessons, 14 in two ' + 'languages")',
    () => {
      const pairs = real.counts['two-language-lessons'];
      expect(pairs).toBe(alternativePairs(JSON.parse(readFileSync('packages/zplc-ide/src/generated/lessonIndex.json', 'utf8'))).length);
      const say = (n: number, es = false) => ({
        file: 'README.md',
        kind: 'readme' as const,
        text: es
          ? `El curso tiene ${real.counts.lessons} lecciones, ${n} de ellas en dos lenguajes.`
          : `The course has ${real.counts.lessons} lessons, ${n} of them in two languages.`,
      });
      expect(checkSurface(say(pairs), registry, real)).toEqual([]);
      expect(checkSurface(say(pairs, true), registry, real)).toEqual([]);
      expect(checkSurface(say(pairs + 1), registry, real).map((finding) => finding.rule)).toEqual(['count-two-language-lessons']);
      expect(checkSurface(say(pairs + 1, true), registry, real).map((finding) => finding.rule)).toEqual(['count-two-language-lessons']);
    },
  );

  it('holds the counts of a release page to the release, not to the present', () => {
    const text = 'Learn has ' + (real.counts.lessons + 5) + ' lessons in English and Spanish.';
    const surface = { file: 'docs/docs/release-notes/index.md', kind: 'page' as const, text };
    expect(checkSurface(surface, registry, real).map((finding) => finding.rule)).toEqual(['count-lessons']);
    expect(checkSurface({ ...surface, historical: true }, registry, real)).toEqual([]);
    // a capability claim of a release page is still checked
    expect(checkSurface({ ...surface, text: 'ZPLC is certified.', historical: true }, registry, real).length).toBeGreaterThan(0);
  });

  it('keeps only the unreleased part of a changelog', () => {
    const text = ['# Changelog', '', '## Unreleased', '', '- New.', '', '## 2.0.0-rc.3 - 2026-01-01', '', '- Old.'].join('\n');
    expect(unreleasedSection(text).split('\n').filter(Boolean)).toEqual(['## Unreleased', '- New.']);
  });

  it('can only shrink its allowlist: an entry that matches no finding is an error', () => {
    const finding: Finding = { file: 'a.md', line: 1, rule: 'board-capability', message: 'm', sentence: 'A plan for the Pico runs.' };
    expect(applyAllowlist([finding], [{ file: 'a.md', startsWith: 'A plan', reason: 'A plan, not a claim.' }])).toEqual({
      kept: [],
      errors: [],
    });
    const unused = applyAllowlist([], [{ file: 'a.md', startsWith: 'A plan', reason: 'A plan, not a claim.' }]);
    expect(unused.errors[0]).toContain('matches no finding');
  });

  it('holds for the public text of this repository', () => {
    const result = Bun.spawnSync(['bun', 'tools/docs/check_capability_claims.ts'], {
      cwd: new URL('../../', import.meta.url).pathname,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    expect({ code: result.exitCode, output: result.stdout.toString() + result.stderr.toString() }).toMatchObject({ code: 0 });
  }, 60_000); // the wait is the child process reading 266 files, not what the test measures: a loaded machine needs more than 5 s
});

function numberWord(value: number): string {
  return (
    ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][value] ?? String(value)
  );
}
