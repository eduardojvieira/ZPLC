import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** What the stage copies from the repository: everything the compiler, the host runtime and the IDE build read. */
const COPY_TARGETS = [
  { path: 'package.json', directory: false },
  { path: 'bun.lock', directory: false },
  { path: 'docs/package.json', directory: false },
  { path: 'packages/zplc-hil/package.json', directory: false },
  { path: 'packages/zplc-compiler', directory: true },
  { path: 'packages/zplc-ide', directory: true },
  { path: 'packages/zplc-ide/build', directory: true },
  { path: 'firmware/app/boards', directory: true },
  // the Modbus and MQTT handlers of the simulator's communication (COM-009) are the firmware's own sources
  { path: 'firmware/app/src', directory: true },
  { path: 'firmware/app/include', directory: true },
  { path: 'firmware/lib/zplc_core', directory: true },
  { path: 'firmware/apps/posix_host', directory: true },
  { path: 'examples', directory: true },
  // the USB identifiers of the boards: the serial port picker (src/config/serialBoards.ts) and the udev rule read them
  { path: 'tools/hil/usb-ids.json', directory: false },
  // the WebAssembly runtime the Vite build embeds (scripts/wasmRuntimePlugin.ts runs tools/wasm-core/build.ts)
  { path: 'tools/wasm-core', directory: true },
  { path: 'scripts/release-version.ts', directory: false },
  // the licence notices are generated while electron-builder packs (scripts/before-pack.mjs, REL-019)
  { path: 'scripts/release', directory: true },
];

export const STAGED_PATHS = COPY_TARGETS.map((target) => target.path);

function run(command, args, cwd, env = process.env) {
  execFileSync(command, args, {
    cwd,
    env,
    stdio: 'inherit',
  });
}

/**
 * The commit of the repository, for the builds that run in the stage: the stage has no .git, and the native runtime and the
 * WebAssembly runtime would report the commit "unknown" (REL-023).
 */
export function buildIdentity(repoRoot) {
  const git = (...args) => execFileSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8' }).trim();
  return {
    ZPLC_BUILD_COMMIT: git('rev-parse', 'HEAD'),
    ZPLC_BUILD_DIRTY: git('status', '--porcelain', '--untracked-files=no') === '' ? '0' : '1',
  };
}

function copyFileArtifacts(sourceDir, destinationDir) {
  mkdirSync(destinationDir, { recursive: true });

  for (const entry of readdirSync(sourceDir, { withFileTypes: true })) {
    if (!entry.isFile()) {
      continue;
    }

    copyFileSync(path.join(sourceDir, entry.name), path.join(destinationDir, entry.name));
  }
}

function copyPath(source, destination, cwd, isDirectory = false) {
  mkdirSync(path.dirname(destination), { recursive: true });

  if (isDirectory) {
    run(
      'rsync',
      [
        '-a',
        '--delete',
        '--exclude',
        'node_modules',
        '--exclude',
        'dist',
        '--exclude',
        'dist-electron',
        '--exclude',
        'electron-dist',
        '--exclude',
        'dist-native',
        '--exclude',
        'build',
        '--exclude',
        '.DS_Store',
        '--exclude',
        '*.tsbuildinfo',
        `${source}/`,
        `${destination}/`,
      ],
      cwd,
    );
    return;
  }

  run('ditto', ['--noextattr', '--noqtn', source, destination], cwd);
}

function main() {
  const arch = process.argv[2];
  if (arch !== 'x64' && arch !== 'arm64') {
    throw new Error(`Expected mac arch argument 'x64' or 'arm64', got '${arch ?? ''}'`);
  }

  const packageDir = process.cwd();
  const repoRoot = packageDir.endsWith(path.join('packages', 'zplc-ide')) ? path.resolve(packageDir, '../..') : packageDir;
  const outputDir = packageDir.endsWith(path.join('packages', 'zplc-ide'))
    ? path.join(packageDir, 'dist-electron')
    : path.join(repoRoot, 'packages', 'zplc-ide', 'dist-electron');
  const stageDir = mkdtempSync(path.join(tmpdir(), 'zplc-ide-mac-stage-'));
  const stagedRepo = path.join(stageDir, 'ZPLC');
  const identity = buildIdentity(repoRoot);
  const stagedIde = path.join(stagedRepo, 'packages/zplc-ide');
  const stagedDistElectron = path.join(stagedIde, 'dist-electron');

  try {
    mkdirSync(stagedRepo, { recursive: true });

    for (const target of COPY_TARGETS) {
      const source = path.join(repoRoot, target.path);
      const destination = path.join(stagedRepo, target.path);
      copyPath(source, destination, repoRoot, target.directory);
    }

    run('xattr', ['-cr', stagedRepo], repoRoot);
    run('bun', ['install', '--frozen-lockfile'], stagedRepo);

    run('bun', ['run', 'build'], path.join(stagedRepo, 'packages/zplc-compiler'));
    const cmakeArch = arch === 'x64' ? 'x86_64' : 'arm64';
    run(
      'cmake',
      [
        '-S',
        'firmware/lib/zplc_core',
        '-B',
        'firmware/lib/zplc_core/build',
        '-DCMAKE_BUILD_TYPE=Release',
        `-DCMAKE_OSX_ARCHITECTURES=${cmakeArch}`,
        // CMake takes the identity as definitions, tools/wasm-core/build.ts from the environment
        ...Object.entries(identity).map(([name, value]) => `-D${name}=${value}`),
      ],
      stagedRepo,
    );
    run('cmake', ['--build', 'firmware/lib/zplc_core/build', '--target', 'zplc_runtime', '--config', 'Release'], stagedRepo);
    mkdirSync(path.join(stagedIde, 'dist-native'), { recursive: true });
    run('cp', ['firmware/lib/zplc_core/build/zplc_runtime', 'packages/zplc-ide/dist-native/'], stagedRepo);
    // The MCP server the release publishes separately also goes inside the installer (resources/zplc-mcp), signed with the bundle.
    // ZPLC_MCP_DIST names the folder where the release workflow already built it, so it is not built twice.
    const mcpFrom = process.env.ZPLC_MCP_DIST ? ['--from', process.env.ZPLC_MCP_DIST] : [];
    run('bun', ['run', 'stage:mcp', ...mcpFrom], path.join(stagedRepo, 'packages/zplc-ide'));
    run('bun', ['run', 'build:assets'], path.join(stagedRepo, 'packages/zplc-ide'));
    run('bun', ['run', 'build'], path.join(stagedRepo, 'packages/zplc-ide'), { ...process.env, ...identity });
    run('bun', ['run', 'electron:compile'], path.join(stagedRepo, 'packages/zplc-ide'));
    // The signing settings (explicit ad-hoc identity, hardened runtime) live in electron-builder.yml.
    run('bun', ['x', 'electron-builder', '--mac', `--${arch}`, '--publish', 'never'], path.join(stagedRepo, 'packages/zplc-ide'));

    const stagedAppCandidates = [
      path.join(stagedDistElectron, `mac-${arch}`, 'ZPLC.app'),
      path.join(stagedDistElectron, 'mac', 'ZPLC.app'),
    ];
    const stagedAppPath = stagedAppCandidates.find((candidate) => existsSync(candidate));
    if (!stagedAppPath) {
      throw new Error(`Missing staged mac app bundle in any expected path: ${stagedAppCandidates.join(', ')}`);
    }

    run('test', ['-f', path.join(stagedAppPath, 'Contents/Resources/native-runtime/zplc_runtime')], stagedIde);

    run('mkdir', ['-p', outputDir], repoRoot);

    if (process.env.ZPLC_MAC_COPY_APP_BUNDLE === '1') {
      run('ditto', [stagedDistElectron, outputDir], repoRoot);
      return;
    }

    copyFileArtifacts(stagedDistElectron, outputDir);
  } finally {
    rmSync(stageDir, { recursive: true, force: true });
  }
}

if (import.meta.main) main();
