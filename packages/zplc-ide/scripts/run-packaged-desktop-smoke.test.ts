import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'bun:test';
import {
  DEV_ONLY_VARIABLES,
  assertAsarHasNoDevOnlyCode,
  discoverPackagedExecutable,
  installedExecutable,
  isReloadOrDevToolsAccelerator,
  PACKAGED_PRELOAD_SURFACE,
  packagedRenderer,
  reloadOrDevToolsAccelerators,
} from './run-packaged-desktop-smoke';
import { buildMenuTemplate } from '../electron/appMenu';
import { menuCategories, menuCommands, menuTranslator } from '../src/commands/menuEntry';
import { compactSource } from '../src/i18n/inlineMessages';

function unpacked(root: string, platform: NodeJS.Platform, name: string): string {
  const directory = platform === 'darwin' ? join(root, name, 'ZPLC.app') : join(root, name);
  mkdirSync(directory, { recursive: true });
  const executable =
    platform === 'darwin' ? join(directory, 'Contents', 'MacOS', 'ZPLC') : join(directory, platform === 'win32' ? 'zplc.exe' : 'zplc');
  mkdirSync(join(executable, '..'), { recursive: true });
  writeFileSync(executable, 'binary');
  if (platform !== 'win32') chmodSync(executable, 0o755);
  return directory;
}

test('discovers exactly one real platform executable and rejects unsafe candidates', () => {
  for (const [platform, name] of [
    ['linux', 'linux-unpacked'],
    ['win32', 'win-unpacked'],
    ['darwin', 'mac'],
  ] as const) {
    const root = mkdtempSync(join(tmpdir(), 'zplc-packaged-smoke-'));
    try {
      expect(() => discoverPackagedExecutable(root, platform)).toThrow('exactly one');
      const app = unpacked(root, platform, name);
      const executable =
        platform === 'darwin' ? join(app, 'Contents', 'MacOS', 'ZPLC') : join(app, platform === 'win32' ? 'zplc.exe' : 'zplc');
      expect(discoverPackagedExecutable(root, platform)).toBe(executable);
      // The executable bit is POSIX: a Windows host keeps no mode, so this check needs a POSIX host.
      if (platform !== 'win32' && process.platform !== 'win32') {
        chmodSync(executable, 0o644);
        expect(() => discoverPackagedExecutable(root, platform)).toThrow('not executable');
        chmodSync(executable, 0o755);
      }
      unpacked(root, platform, platform === 'darwin' ? 'other' : 'other-unpacked');
      expect(() => discoverPackagedExecutable(root, platform)).toThrow('exactly one');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }

  const symlinkRoot = mkdtempSync(join(tmpdir(), 'zplc-packaged-smoke-'));
  try {
    const source = unpacked(symlinkRoot, 'linux', 'source');
    symlinkSync(source, join(symlinkRoot, 'linux-unpacked'));
    expect(() => discoverPackagedExecutable(symlinkRoot, 'linux')).toThrow('symlink');
  } finally {
    rmSync(symlinkRoot, { recursive: true, force: true });
  }
});

test('names an installed application by its executable, and refuses a missing file, a directory and a link (REL-036)', () => {
  const root = mkdtempSync(join(tmpdir(), 'zplc-packaged-smoke-'));
  try {
    const executable = join(root, 'zplc');
    writeFileSync(executable, 'binary');
    chmodSync(executable, 0o755);
    expect(installedExecutable(executable, 'linux')).toBe(executable);
    expect(() => installedExecutable(join(root, 'missing'), 'linux')).toThrow('not a real file');
    expect(() => installedExecutable(root, 'linux')).toThrow('not a real file');
    symlinkSync(executable, join(root, 'link'));
    expect(() => installedExecutable(join(root, 'link'), 'linux')).toThrow('not a real file');
    // The executable bit is POSIX: a Windows host keeps no mode, so this check needs a POSIX host.
    if (process.platform !== 'win32') {
      chmodSync(executable, 0o644);
      expect(() => installedExecutable(executable, 'linux')).toThrow('not executable');
    }
    // Windows has no executable bit: the file is enough
    expect(installedExecutable(executable, 'win32')).toBe(executable);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('release runs the packaged launch smoke in every native matrix lane', () => {
  const workflow = readFileSync(join(import.meta.dir, '../../../.github/workflows/release.yml'), 'utf8');
  const packageJson = JSON.parse(readFileSync(join(import.meta.dir, '../package.json'), 'utf8')) as { scripts?: Record<string, string> };
  const releaseJob = (name: string) => workflow.match(new RegExp(` {2}${name}:\\n[\\s\\S]*?(?=\\n {2}[a-z-]+:|$)`))?.[0] ?? '';
  const linux = releaseJob('build-linux');
  expect(linux).toContain('runner: ubuntu-24.04\n');
  expect(linux).toContain('runner: ubuntu-24.04-arm\n');
  const sandbox = linux.match(/ {6}- name: Prepare Linux Electron sandbox[\s\S]*?(?=\n {6}- name:|$)/)?.[0] ?? '';
  const launch = linux.match(/ {6}- name: Launch packaged Linux app[\s\S]*?(?=\n {6}- name:|$)/)?.[0] ?? '';
  expect(packageJson.scripts?.['smoke:desktop-packaged']).toBe('bun run scripts/run-packaged-desktop-smoke.ts');
  expect(sandbox).toContain('dist-electron/*-unpacked');
  expect(sandbox).toContain('find "$unpacked" -type f -name chrome-sandbox -print');
  expect(sandbox).toContain('sudo chown root:root "$sandbox"');
  expect(sandbox).toContain('sudo chmod 4755 "$sandbox"');
  expect(sandbox).toContain('stat -c \'%U:%G:%a\' "$sandbox"');
  expect(linux).toContain('sudo apt-get install -y rpm xvfb');
  expect(launch).toContain('run: xvfb-run --auto-servernum bun run smoke:desktop-packaged');
  expect(launch).not.toContain('if:');
  expect(linux).not.toContain('--no-sandbox');

  for (const [jobName, platform] of [
    ['build-macos', 'macOS'],
    ['build-windows', 'Windows'],
    ['build-linux', 'Linux'],
  ] as const) {
    const job = releaseJob(jobName);
    const validation = `- name: Validate ${platform} build artifacts`;
    const launchName = `- name: Launch packaged ${platform} app`;
    expect(job.indexOf(validation)).toBeGreaterThanOrEqual(0);
    expect(job.indexOf(launchName)).toBeGreaterThan(job.indexOf(validation));
    const launchStep = job.slice(job.indexOf(launchName), job.indexOf('\n      - name:', job.indexOf(launchName) + 1));
    expect(launchStep).toContain('bun run smoke:desktop-packaged');
    expect(launchStep).not.toContain('if:');
  }
});

// IDE-005 asks for no reload and no developer tools by keyboard in a packaged build; F5 is Studio's Resume and Ctrl+Alt+I its
// secondary sidebar, keys of the command registry that reload nothing.
test('the packaged menu check refuses the reload and developer-tools keys and only those', () => {
  for (const accelerator of [
    'CmdOrCtrl+R',
    'CmdOrCtrl+Shift+R',
    'Shift+CommandOrControl+R',
    'Ctrl+R',
    'Command+R',
    'F12',
    'CmdOrCtrl+Shift+I',
  ])
    expect([accelerator, isReloadOrDevToolsAccelerator(accelerator)]).toEqual([accelerator, true]);
  for (const accelerator of [
    'F5',
    'Shift+F5',
    'CmdOrCtrl+Alt+I',
    'CmdOrCtrl+Alt+R',
    'CmdOrCtrl+S',
    'CmdOrCtrl+Shift+P',
    'R',
    'CmdOrCtrl+I',
  ])
    expect([accelerator, isReloadOrDevToolsAccelerator(accelerator)]).toEqual([accelerator, false]);
});

// The menu of the real command registry, as main.ts builds it: a command that takes one of those keys fails here first (rehearsal
// 51379154641 would have stopped on the F12 of Go to Definition).
test('the packaged menu check passes the menu of the command registry, and still refuses a second F12', () => {
  for (const platform of ['linux', 'win32', 'darwin'] as const) {
    const template = buildMenuTemplate(platform, menuCommands, menuTranslator('en'), {
      isPackaged: true,
      appName: 'ZPLC',
      categories: menuCategories,
      run: () => undefined,
      requestReload: () => undefined,
    });
    const accelerators = template
      .flatMap((menu) => (Array.isArray(menu.submenu) ? menu.submenu : []))
      .flatMap((item) => (item.accelerator ? [String(item.accelerator)] : []));
    expect(accelerators).toContain('F12');
    expect(reloadOrDevToolsAccelerators(accelerators)).toEqual([]);
    expect(reloadOrDevToolsAccelerators([...accelerators, 'F12', 'CmdOrCtrl+R'])).toEqual(['F12', 'CmdOrCtrl+R']);
  }
});

test('finds the packaged page through the port that the application wrote in its profile folder', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'zplc-packaged-smoke-'));
  const page = { type: 'page', url: 'file:///app.asar/dist/index.html', webSocketDebuggerUrl: 'ws://127.0.0.1/devtools/page/1' };
  let targets: object[] = [{ ...page, type: 'worker' }];
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => Response.json(targets) });
  try {
    expect(await packagedRenderer(profile)).toBeUndefined(); // still unpacking: no file yet
    writeFileSync(join(profile, 'DevToolsActivePort'), '');
    expect(await packagedRenderer(profile)).toBeUndefined(); // created, not written yet
    writeFileSync(join(profile, 'DevToolsActivePort'), `${server.port}\n/devtools/browser/x`);
    expect(await packagedRenderer(profile)).toBeUndefined(); // listening, no page yet
    targets = [page];
    expect(await packagedRenderer(profile)).toEqual({ port: server.port!, url: page.webSocketDebuggerUrl });
  } finally {
    await server.stop(true);
    rmSync(profile, { recursive: true, force: true });
  }
});

test('desktop smoke exercises real renderer accessibility and packaged isolation', () => {
  const developmentSmoke = readFileSync(join(import.meta.dir, 'run-desktop-smoke.ts'), 'utf8');
  const packagedSmoke = compactSource(readFileSync(join(import.meta.dir, 'run-packaged-desktop-smoke.ts'), 'utf8'));

  expect(developmentSmoke).toContain('Emulation.setEmulatedMedia');
  expect(developmentSmoke).toContain('prefers-reduced-motion');
  expect(developmentSmoke).toContain('forced-colors');
  expect(developmentSmoke).toContain('select[data-theme-control]');
  expect(developmentSmoke).toContain('The language control in Preferences is not keyboard focusable.');
  expect(developmentSmoke).not.toContain('nativeVirtualKeyCode');
  expect(packagedSmoke).toContain('Node globals leaked into packaged renderer');
  expect(packagedSmoke).toContain('Unexpected packaged preload surface');
  // the renderer's keys are sorted before they are compared, so the expected list must be sorted too
  expect([...PACKAGED_PRELOAD_SURFACE]).toEqual([...PACKAGED_PRELOAD_SURFACE].sort());
  expect(packagedSmoke).toContain('Packaged renderer opened a new window');
  // startPage.ts: PreferencesDocument.dom.test.tsx finds both on the rendered start page
  expect(packagedSmoke).toContain('focusable(START_PAGE.preferencesEntry)');
  expect(packagedSmoke).toContain('focusable(START_PAGE.themeControl)');
  expect(packagedSmoke).not.toContain('nativeVirtualKeyCode');
  expect(packagedSmoke).toContain("await waitFor('packaged high-contrast keyboard activation'");
});

/** An archive laid out like asar's (four 32-bit words, the JSON header, then the file bytes) holding one file with `body`. */
function asarWith(body: string): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify({ files: { 'electron-dist': { files: { 'main.js': { size: 1, offset: '0' } } } } }));
  const bytes = new Uint8Array(16 + json.length + body.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 4, true);
  view.setUint32(4, json.length + 8, true);
  view.setUint32(8, json.length + 4, true);
  view.setUint32(12, json.length, true);
  bytes.set(json, 16);
  bytes.set(new TextEncoder().encode(body), 16 + json.length);
  return bytes;
}

test('the packaged archive holds neither test hook variable: the folder dialog answer nor the update feed answer', () => {
  expect([...DEV_ONLY_VARIABLES]).toEqual(['ZPLC_SMOKE_FOLDER_ANSWER_FILE', 'ZPLC_SMOKE_UPDATE_ANSWER_FILE']);
  expect(() => assertAsarHasNoDevOnlyCode(asarWith('const ok = 1;'))).not.toThrow();
  for (const variable of DEV_ONLY_VARIABLES)
    expect(() => assertAsarHasNoDevOnlyCode(asarWith(`const f = env.${variable};`))).toThrow(variable);
});
