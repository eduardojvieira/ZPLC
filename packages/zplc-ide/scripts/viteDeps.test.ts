/**
 * The development server prepares every dependency of the renderer at its start. Vite keeps the prepared ones in node_modules/.vite and
 * looks for them again only when bun.lock or its configuration changes. A checkout with a cache older than an import of the source
 * found that dependency with the page open, and reloaded it: smoke:desktop and journey 37 failed that way. `optimizeDeps.include` is
 * part of the configuration, so a list that always equals what the source imports makes every older cache prepare them again.
 */
import { afterAll, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, loadConfigFromFile } from 'vite';

const packageRoot = join(import.meta.dir, '..');
const cacheDir = mkdtempSync(join(tmpdir(), 'zplc-vite-deps-'));
afterAll(() => rmSync(cacheDir, { recursive: true, force: true }));

it('the list of vite.config.ts is what the source imports: add a new import there, and take one that is gone out', async () => {
  const { config } = (await loadConfigFromFile({ command: 'serve', mode: 'development' }, join(packageRoot, 'vite.config.ts')))!;
  const listed = config.optimizeDeps?.include ?? [];
  // the scan of a server with an empty cache and no list
  const server = await createServer({
    ...config,
    configFile: false,
    root: packageRoot,
    cacheDir,
    logLevel: 'silent',
    optimizeDeps: {},
    server: { middlewareMode: true, ws: false, watch: null },
  });
  try {
    const optimizer = server.environments.client.depsOptimizer!;
    await optimizer.scanProcessing;
    const found = [...Object.keys(optimizer.metadata.discovered), ...Object.keys(optimizer.metadata.optimized)];
    expect([...listed].sort()).toEqual([...new Set(found)].sort());
  } finally {
    await server.close();
  }
}, 60_000);
