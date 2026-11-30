import { afterEach, describe, expect, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { checkOssLicences, EN_LICENCE_DOC, ES_LICENCE_DOC } from './oss-licences';

const dirs: string[] = [];

function write(root: string, rel: string, content: string): void {
  const full = join(root, rel);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function gitAddAll(root: string): void {
  const init = Bun.spawnSync(['git', '-C', root, 'init', '-q'], { stdout: 'pipe', stderr: 'pipe' });
  if (init.exitCode !== 0) throw new Error(`git init failed: ${init.stderr.toString()}`);
  const add = Bun.spawnSync(['git', '-C', root, 'add', '-A'], { stdout: 'pipe', stderr: 'pipe' });
  if (add.exitCode !== 0) throw new Error(`git add failed: ${add.stderr.toString()}`);
}

function makeFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), 'zplc-oss-licences-'));
  dirs.push(dir);
  write(dir, 'LICENSE', 'MIT License\n');
  write(dir, 'NOTICE.md', '# Notices\n');
  write(dir, 'README.md', `See [LICENSE](LICENSE), [NOTICE.md](NOTICE.md) and [Licences](${EN_LICENCE_DOC}).\n`);
  write(dir, 'firmware/README.md', '# fw\n');
  write(dir, 'packages/zplc-ide/lessons/course.json', '{}');
  write(dir, 'packages/zplc-ide/src/plant/assets/textures/steel/basecolor.png', 'png');
  write(
    dir,
    'packages/zplc-ide/src/plant/assets/textures/steel/provenance.json',
    JSON.stringify({
      tool: 'agy',
      model: 'img-model',
      prompt: 'brushed steel',
      date: '2026-11-23',
      postProcessing: 'converted to png',
      licence: 'MIT',
    }),
  );
  write(dir, 'packages/zplc-ide/src/assets/fonts/Inter-Variable-latin.woff2', 'font');
  write(
    dir,
    'scripts/release/font-licences.json',
    JSON.stringify({ schema: 1, fonts: [{ pattern: '^Inter-Variable-latin\\.woff2$', licence: 'OFL-1.1' }] }),
  );
  write(dir, 'docs/static/fonts/Inter-Variable-wght400-700-latin.woff2', 'font');
  write(dir, 'docs/static/fonts/Inter-OFL.txt', 'OFL-1.1\n');
  write(
    dir,
    'docs/static/fonts/LICENSES.md',
    [
      '| File | Family | Use | Licence | Copyright |',
      '| --- | --- | --- | --- | --- |',
      '| `Inter-Variable-wght400-700-latin.woff2` | Inter | Text | `Inter-OFL.txt` | Inter Authors |',
    ].join('\n'),
  );
  write(dir, 'docs/design/prompts/hero.txt', 'prompt text\n');
  write(dir, 'docs/static/img/generated/hero.avif', 'avif');
  write(
    dir,
    'docs/static/img/generated/provenance.json',
    JSON.stringify({
      schema: 1,
      assets: {
        'hero.avif': {
          tool: 'agy',
          model: 'img-model',
          prompt: 'docs/design/prompts/hero.txt',
          date: '2026-10-24',
          postProcessing: 'magick',
          licence: 'MIT',
        },
      },
    }),
  );
  write(dir, 'docs/static/img/logo.svg', '<svg/>');
  const table = [
    '| Component | Location | Licence | Notes |',
    '| --- | --- | --- | --- |',
    '| Code | `firmware/`, `packages/`, `tools/` | MIT | ok |',
    '| Course | `packages/zplc-ide/lessons/` | MIT | ok |',
    '| Textures | `packages/zplc-ide/src/plant/assets/textures/` | MIT | ok |',
    '| App Fonts | `packages/zplc-ide/src/assets/fonts/` | OFL-1.1 | ok |',
    '| Docs Fonts | `docs/static/fonts/` | OFL-1.1 | ok |',
    '| Brand | `docs/static/img/logo.svg` | MIT | ok |',
    '| Generated | `docs/static/img/generated/` | MIT | ok |',
    '| Firmware | `scripts/release/firmware-images.ts` | MIT; Apache-2.0 | ok |',
    '| Bun | `scripts/release/binaries.ts` | MIT | ok |',
    '',
    'Electron: LICENSE.electron.txt and LICENSES.chromium.html ship beside the executable.',
  ].join('\n');
  write(dir, 'scripts/release/firmware-images.ts', '//\n');
  write(dir, 'scripts/release/binaries.ts', '//\n');
  write(dir, EN_LICENCE_DOC, table);
  write(dir, ES_LICENCE_DOC, table);
  gitAddAll(dir);
  return dir;
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('OSS-002 licence and origin-record guard', () => {
  test('passes on the real repository', () => {
    expect(checkOssLicences()).toEqual([]);
  });

  test('passes on a complete git-tracked fixture', () => {
    expect(checkOssLicences(makeFixture())).toEqual([]);
  });

  test('fails when a new tracked asset family (audio/3D/image) is added without a table row', () => {
    const dir = makeFixture();
    write(dir, 'packages/zplc-ide/public/audio/beep.wav', 'wav');
    write(dir, 'packages/zplc-ide/src/models/arm.glb', 'glb');
    gitAddAll(dir);
    const findings = checkOssLicences(dir);
    expect(findings.some((f) => f.rule === 'asset-family' && f.message.includes('beep.wav'))).toBe(true);
    expect(findings.some((f) => f.rule === 'asset-family' && f.message.includes('arm.glb'))).toBe(true);
  });

  test('fails when the firmware or Bun rows or the Electron licence note are removed from a licence page', () => {
    const dir = makeFixture();
    write(dir, EN_LICENCE_DOC, '| Code | `firmware/`, `packages/zplc-ide/lessons/` | MIT | ok |\n');
    const findings = checkOssLicences(dir);
    expect(findings.some((f) => f.file === EN_LICENCE_DOC && f.message.includes('firmware-images.ts'))).toBe(true);
    expect(findings.some((f) => f.file === EN_LICENCE_DOC && f.message.includes('binaries.ts'))).toBe(true);
    expect(findings.some((f) => f.file === EN_LICENCE_DOC && f.message.includes('LICENSE.electron.txt'))).toBe(true);
  });

  test('fails when a table row covering a tracked asset is deleted from a licence page', () => {
    const dir = makeFixture();
    const withoutLogo = [
      '| Component | Location | Licence | Notes |',
      '| --- | --- | --- | --- |',
      '| Code | `firmware/`, `packages/`, `tools/` | MIT | ok |',
      '| Course | `packages/zplc-ide/lessons/` | MIT | ok |',
      '| Textures | `packages/zplc-ide/src/plant/assets/textures/` | MIT | ok |',
      '| App Fonts | `packages/zplc-ide/src/assets/fonts/` | OFL-1.1 | ok |',
      '| Docs Fonts | `docs/static/fonts/` | OFL-1.1 | ok |',
      '| Generated | `docs/static/img/generated/` | MIT | ok |',
    ].join('\n');
    write(dir, EN_LICENCE_DOC, withoutLogo);
    const findings = checkOssLicences(dir);
    expect(findings.some((f) => f.rule === 'asset-family' && f.file === EN_LICENCE_DOC && f.message.includes('logo.svg'))).toBe(true);
  });

  test('fails when a table licence cell is replaced with TBD, None, or Unknown', () => {
    for (const placeholder of ['TBD', 'None', 'Unknown']) {
      const dir = makeFixture();
      const broken = [
        '| Component | Location | Licence | Notes |',
        '| --- | --- | --- | --- |',
        '| Code | `firmware/`, `packages/`, `tools/` | MIT | ok |',
        '| Course | `packages/zplc-ide/lessons/` | MIT | ok |',
        '| Textures | `packages/zplc-ide/src/plant/assets/textures/` | MIT | ok |',
        '| App Fonts | `packages/zplc-ide/src/assets/fonts/` | OFL-1.1 | ok |',
        '| Docs Fonts | `docs/static/fonts/` | OFL-1.1 | ok |',
        `| Brand | \`docs/static/img/logo.svg\` | ${placeholder} | ok |`,
        '| Generated | `docs/static/img/generated/` | MIT | ok |',
      ].join('\n');
      write(dir, EN_LICENCE_DOC, broken);
      const findings = checkOssLicences(dir);
      expect(findings.some((f) => f.rule === 'asset-family' && f.file === EN_LICENCE_DOC)).toBe(true);
    }
  });

  test('fails when a docs font is added without an entry in docs/static/fonts/LICENSES.md', () => {
    const dir = makeFixture();
    write(dir, 'docs/static/fonts/Extra.woff2', 'font');
    gitAddAll(dir);
    const findings = checkOssLicences(dir);
    expect(findings.some((f) => f.rule === 'font-licence' && f.file.includes('docs/static/fonts/Extra.woff2'))).toBe(true);
  });

  test('fails when scripts/release/font-licences.json is missing', () => {
    const dir = makeFixture();
    rmSync(join(dir, 'scripts/release/font-licences.json'));
    const findings = checkOssLicences(dir);
    expect(findings.some((f) => f.rule === 'font-licence' && f.file === 'scripts/release/font-licences.json')).toBe(true);
  });

  test('fails when a nested generated image has no entry in provenance.json', () => {
    const dir = makeFixture();
    write(dir, 'docs/static/img/generated/nested/extra.avif', 'avif');
    gitAddAll(dir);
    const findings = checkOssLicences(dir);
    expect(findings.some((f) => f.rule === 'origin-record' && f.file.includes('nested/extra.avif'))).toBe(true);
  });

  test('fails when an svg generated image has no entry in provenance.json', () => {
    const dir = makeFixture();
    write(dir, 'docs/static/img/generated/diagram.svg', '<svg/>');
    gitAddAll(dir);
    const findings = checkOssLicences(dir);
    expect(findings.some((f) => f.rule === 'origin-record' && f.file.includes('diagram.svg'))).toBe(true);
  });

  test('fails when a provenance record points at a missing prompt file', () => {
    const dir = makeFixture();
    rmSync(join(dir, 'docs/design/prompts/hero.txt'));
    const findings = checkOssLicences(dir);
    expect(findings.some((f) => f.rule === 'origin-record' && f.message.includes('docs/design/prompts/hero.txt'))).toBe(true);
  });

  test('fails when a texture folder lacks provenance.json', () => {
    const dir = makeFixture();
    write(dir, 'packages/zplc-ide/src/plant/assets/textures/wood/basecolor.png', 'png');
    gitAddAll(dir);
    const findings = checkOssLicences(dir);
    expect(findings.some((f) => f.rule === 'origin-record' && f.file.includes('wood/provenance.json'))).toBe(true);
  });

  test('fails when a bundled app font is missing from font-licences.json', () => {
    const dir = makeFixture();
    write(dir, 'packages/zplc-ide/src/assets/fonts/Unknown.woff2', 'font');
    gitAddAll(dir);
    const findings = checkOssLicences(dir);
    expect(findings.some((f) => f.rule === 'font-licence' && f.file.includes('Unknown.woff2'))).toBe(true);
  });
});

describe('--root inside an ignored folder of a repository', () => {
  test('an ignored folder of a repository is checked like a plain folder, not skipped', () => {
    const outer = mkdtempSync(join(tmpdir(), 'zplc-oss-ignored-'));
    dirs.push(outer);
    write(outer, '.gitignore', 'red/\n');
    gitAddAll(outer);
    const red = join(outer, 'red');
    const fixture = makeFixture();
    rmSync(join(fixture, '.git'), { recursive: true, force: true });
    cpSync(fixture, red, { recursive: true });
    write(red, 'docs/static/img/launch/hero.png', 'png');
    expect(checkOssLicences(red).some((finding) => JSON.stringify(finding).includes('hero.png'))).toBe(true);
  });
});
