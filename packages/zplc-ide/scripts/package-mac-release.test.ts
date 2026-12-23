// The macOS installers are built from a copy of the repository, so the copy must hold every file the host
// runtime's CMake project and the application build read outside their own folders, or the build fails on the release
// runner only.
import { describe, expect, it } from 'bun:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, posix, relative, sep } from 'node:path';
import { buildIdentity, STAGED_PATHS } from './package-mac-release.mjs';
import { treeIdentity } from '../../../tools/wasm-core/build';
import { WASM_BUILD_SCRIPT } from './wasmRuntimePlugin';

const CORE = 'firmware/lib/zplc_core';
const ROOT = join(import.meta.dir, '..', '..', '..');
const PACKAGE = 'packages/zplc-ide';
const cmake = readFileSync(new URL(`../../../${CORE}/CMakeLists.txt`, import.meta.url), 'utf8');
const staged = (path: string) => STAGED_PATHS.some((stage) => path === stage || path.startsWith(`${stage}/`));

/** Repository paths that the CMake project names through `${CMAKE_CURRENT_*_DIR}/../`. */
function pathsOutsideCore(text: string): string[] {
  const found = new Set<string>();
  for (const match of text.matchAll(/\$\{CMAKE_CURRENT_(?:SOURCE|LIST)_DIR\}\/((?:\.\.\/)+[^\s)"]*)/g)) {
    const path = posix.normalize(posix.join(CORE, match[1]!));
    if (path !== '.' && !path.startsWith('..')) found.add(path);
  }
  return [...found].sort();
}

// Modules only the tests import: the application build never reads them.
const TEST_ONLY = new Set(['src/cli/wasmModuleGuard.ts']);

/** Repository paths that the application's sources import from outside the package, by the module that imports them. */
function importsOutsidePackage(): Map<string, string> {
  const found = new Map<string, string>();
  const walk = (directory: string): void => {
    for (const entry of readdirSync(join(ROOT, PACKAGE, directory), { withFileTypes: true })) {
      const path = posix.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== 'test') walk(path);
        continue;
      }
      if (!/\.(ts|tsx|mts)$/.test(entry.name) || /\.test\.tsx?$/.test(entry.name) || TEST_ONLY.has(path)) continue;
      const text = readFileSync(join(ROOT, PACKAGE, path), 'utf8');
      for (const match of text.matchAll(/(?:from |import\()['"]((?:\.\.\/){2,}[^'"]+)['"]/g)) {
        const target = relative(ROOT, join(ROOT, PACKAGE, dirname(path), match[1]!))
          .split(sep)
          .join('/');
        if (!target.startsWith(`${PACKAGE}/`)) found.set(target, path);
      }
    }
  };
  walk('src');
  walk('electron');
  return found;
}

describe('the macOS stage holds what the host runtime build reads', () => {
  it('copies every path outside the core that CMakeLists.txt names', () => {
    const outside = pathsOutsideCore(cmake);
    expect(outside).toContain('firmware/app/src/zplc_modbus_tcp.c');
    expect(outside.filter((path) => !staged(path))).toEqual([]);
  });

  // Release rehearsal 40118359942: the application build stopped on "Cannot find module
  // '../../../../tools/hil/usb-ids.json'" in src/config/serialBoards.ts.
  // Release rehearsal 40125534053: the Vite build stopped on "Module not found .../tools/wasm-core/build.ts", which the
  // WebAssembly runtime plugin runs from the repository root by path, not by import.
  it('copies what the WebAssembly runtime plugin of the Vite build runs from the repository root', () => {
    expect(staged(WASM_BUILD_SCRIPT)).toBe(true);
  });

  // The stage has no .git: without these the runtimes of the macOS package reported the commit "unknown" (REL-023).
  it('gives the builds of the stage the commit of the repository, which the WebAssembly runtime then reports', () => {
    const inRepository = treeIdentity();
    expect(inRepository.commit).toMatch(/^[0-9a-f]{40}$/);
    const saved = { ...process.env };
    try {
      Object.assign(process.env, buildIdentity(ROOT));
      expect(treeIdentity()).toEqual(inRepository);
      expect(process.env.ZPLC_BUILD_COMMIT).toBe(inRepository.commit);
    } finally {
      for (const name of ['ZPLC_BUILD_COMMIT', 'ZPLC_BUILD_DIRTY']) {
        if (saved[name] === undefined) delete process.env[name];
        else process.env[name] = saved[name];
      }
    }
  });

  // The script itself, with stand-ins for the tools it starts: each writes down its folder, its arguments and the commit it was given.
  it.skipIf(process.platform === 'win32')(
    'hands that commit to the build of the native runtime and to the build of the application',
    () => {
      const work = mkdtempSync(join(tmpdir(), 'zplc-mac-stage-test-'));
      try {
        const log = join(work, 'log');
        const note = 'echo "$PWD: ${0##*/} $* [$ZPLC_BUILD_COMMIT $ZPLC_BUILD_DIRTY]" >> "$STAGE_LOG"';
        const makeFolder = 'for last; do :; done\nmkdir -p "$last"'; // the builds run inside the folders that rsync copies
        for (const tool of ['rsync', 'ditto', 'xattr', 'bun', 'cmake', 'cp'])
          writeFileSync(join(work, tool), `#!/bin/sh\n${note}\n${tool === 'rsync' ? makeFolder : ''}\n`, { mode: 0o755 });
        const env = { ...process.env, PATH: `${work}${delimiter}${process.env.PATH}`, STAGE_LOG: log, TMPDIR: work };
        const script = join(import.meta.dir, 'package-mac-release.mjs');
        const done = Bun.spawnSync([process.execPath, script, 'arm64'], {
          cwd: join(ROOT, PACKAGE),
          env,
          stdout: 'ignore',
          stderr: 'pipe',
        });
        expect(done.stderr.toString()).toContain('Missing staged mac app bundle'); // it went through every build, and none made a bundle
        const { ZPLC_BUILD_COMMIT: commit, ZPLC_BUILD_DIRTY: dirty } = buildIdentity(ROOT);
        const started = readFileSync(log, 'utf8').split('\n');
        const configure = started.find((line) => line.includes(': cmake -S '));
        expect(configure).toContain(` -DZPLC_BUILD_COMMIT=${commit} -DZPLC_BUILD_DIRTY=${dirty} `);
        expect(started.find((line) => line.includes(`${PACKAGE}: bun run build [`))).toEndWith(`[${commit} ${dirty}]`);
      } finally {
        rmSync(work, { recursive: true, force: true });
      }
    },
  );

  it('copies every file that the application imports from outside its package', () => {
    const outside = importsOutsidePackage();
    expect([...outside.keys()]).toContain('tools/hil/usb-ids.json');
    expect([...outside].filter(([path]) => !staged(path)).map(([path, by]) => `${path} (imported by ${by})`)).toEqual([]);
  });
});
