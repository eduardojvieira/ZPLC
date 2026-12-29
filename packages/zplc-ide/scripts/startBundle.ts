/**
 * Measures what the Welcome screen loads at start: builds the application in production mode, follows the entry's
 * static imports in the Vite manifest, and shares each start chunk's bytes out among its modules by source length,
 * grouped by folder. Run: `bun packages/zplc-ide/scripts/startBundle.ts`.
 */
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';

interface ManifestChunk {
  file: string;
  imports?: string[];
}

export interface StartReport {
  chunks: Array<{ file: string; bytes: number }>;
  folders: Array<{ folder: string; bytes: number }>;
  totalBytes: number;
}

const packageRoot = join(import.meta.dir, '..');

/** A module id from the build, relative to the repository and without a machine path. */
export function normalizeSource(source: string): string {
  const path = source.replace(/\\/g, '/');
  for (const marker of ['/packages/zplc-ide/', '/packages/zplc-compiler/']) {
    const at = path.lastIndexOf(marker);
    if (at >= 0) return path.slice(at + 1);
  }
  const modules = path.lastIndexOf('/node_modules/');
  if (modules >= 0) return `node_modules/${path.slice(modules + '/node_modules/'.length)}`;
  if (path.startsWith('virtual:')) return path;
  return path.replace(/^(\.\.\/)+/, '').replace(/^\/+/, '');
}

/** The folder key of a module: a library, all projects, or a first source folder. */
export function sourceFolder(source: string): string {
  const path = normalizeSource(source);
  if (path.startsWith('node_modules/')) {
    const parts = path.slice('node_modules/'.length).split('/');
    return `node_modules/${parts[0]!.startsWith('@') ? `${parts[0]}/${parts[1]}` : parts[0]}`;
  }
  if (path.startsWith('projects/')) return 'projects';
  if (path.startsWith('lessons/')) return 'lessons';
  if (path.startsWith('packages/zplc-compiler/')) return 'packages/zplc-compiler';
  if (path.startsWith('packages/zplc-ide/src/')) {
    const parts = path.slice('packages/zplc-ide/src/'.length).split('/');
    return parts.length > 1 ? `src/${parts[0]}` : 'src';
  }
  if (path.startsWith('packages/zplc-ide/')) return path.split('/').slice(2, 3)[0] ?? 'packages/zplc-ide';
  if (path.startsWith('packages/')) return path.split('/').slice(0, 2).join('/');
  if (path.startsWith('virtual:')) return 'virtual';
  return 'other';
}

export function reportFrom(outDir: string, chunkModules: Record<string, Record<string, number>>): StartReport {
  const manifest = JSON.parse(readFileSync(join(outDir, '.vite', 'manifest.json'), 'utf8')) as Record<string, ManifestChunk>;
  const seen = new Set<string>();
  const visit = (key: string): void => {
    const chunk = manifest[key];
    if (!chunk || seen.has(chunk.file)) return;
    if (chunk.file.endsWith('.js')) seen.add(chunk.file);
    for (const imported of chunk.imports ?? []) visit(imported);
  };
  visit('index.html');

  const byFolder = new Map<string, number>();
  const chunks: Array<{ file: string; bytes: number }> = [];
  let totalBytes = 0;
  for (const file of [...seen].sort()) {
    const bytes = readFileSync(join(outDir, file)).length;
    totalBytes += bytes;
    chunks.push({ file, bytes });
    const map = JSON.parse(readFileSync(join(outDir, `${file}.map`), 'utf8')) as { sources: string[]; sourcesContent?: string[] };
    const entries: Array<[string, number]> = map.sources.map((source, index) => [source, map.sourcesContent?.[index]?.length ?? 1]);
    const listed = new Set(map.sources.map((source) => normalizeSource(source).split('?')[0]));
    // Vite omits some JSON modules from the source map: count their source length from the module id.
    for (const id of Object.keys(chunkModules[file] ?? {})) {
      if (listed.has(normalizeSource(id).split('?')[0])) continue;
      let length = 1;
      try {
        length = statSync(id).size;
      } catch {
        // a virtual module has no file
      }
      entries.push([id, length]);
    }
    const sum = entries.reduce((total, [, length]) => total + length, 0) || 1;
    for (const [id, length] of entries) {
      const folder = sourceFolder(id);
      byFolder.set(folder, (byFolder.get(folder) ?? 0) + (bytes * length) / sum);
    }
  }
  const folders = [...byFolder.entries()].map(([folder, size]) => ({ folder, bytes: size })).sort((a, b) => b.bytes - a.bytes);
  return { chunks, folders, totalBytes };
}

export async function buildAndReport(): Promise<StartReport> {
  const outDir = mkdtempSync(join(tmpdir(), 'zplc-start-bundle-'));
  const chunkModules: Record<string, Record<string, number>> = {};
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    await build({
      root: packageRoot,
      plugins: [
        {
          name: 'plant-engine-fixture',
          resolveId: (id) => (id === '\0plant-engine-fixture' ? id : null),
          load: (id) =>
            id === '\0plant-engine-fixture'
              ? `import { loadPlantEngine } from ${JSON.stringify(join(packageRoot, 'src/plant/ui/loadPlantEngine.ts'))}; ` +
                'globalThis.plantEngineFixture = loadPlantEngine;'
              : null,
        },
        {
          name: 'module-lengths',
          generateBundle(_options, bundle) {
            for (const output of Object.values(bundle)) {
              if (output.type !== 'chunk') continue;
              chunkModules[output.fileName] = Object.fromEntries(
                Object.entries(output.modules).map(([id, module]) => [id, module.renderedLength]),
              );
            }
          },
        },
      ],
      configFile: join(packageRoot, 'vite.config.ts'),
      mode: 'production',
      logLevel: 'silent',
      build: {
        outDir,
        emptyOutDir: true,
        manifest: true,
        sourcemap: true,
        reportCompressedSize: false,
        rollupOptions: { input: { index: join(packageRoot, 'index.html'), plantEngine: '\0plant-engine-fixture' } },
      },
    });
    return reportFrom(outDir, chunkModules);
  } finally {
    if (nodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = nodeEnv;
    rmSync(outDir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const report = await buildAndReport();
  const kb = (bytes: number) => (bytes / 1024).toFixed(0).padStart(7);
  console.log(`Start chunks (${report.chunks.length}):`);
  for (const chunk of report.chunks) console.log(`  ${kb(chunk.bytes)} KB  ${chunk.file}`);
  console.log(`Total: ${(report.totalBytes / 1024).toFixed(0)} KB`);
  console.log('By folder:');
  for (const folder of report.folders) console.log(`  ${kb(folder.bytes)} KB  ${folder.folder}`);
}
