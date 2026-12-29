/**
 * Builds the page of ZPLC with its manifest and source maps into a folder, for the tests that read the output.
 *
 * The build runs in a Node process of its own, as `vite build` does for the installer. It needs about 3 GB there and 7 GB under Bun.
 * Node takes its limit from the memory of the computer: 2 GB on a macOS runner of 7 GB, where the source maps did not fit. It is set here.
 * Inside `bun test` that memory stayed taken: on a macOS runner every later test of the shard took 20 to 60 times as long.
 */
import { join } from 'node:path';

const packageRoot = join(import.meta.dir, '..');

export async function buildPage(mode: 'production' | 'development', outDir: string): Promise<void> {
  const options = ['--mode', mode, '--outDir', outDir, '--emptyOutDir', '--manifest', '--sourcemap', '--logLevel', 'error'];
  const child = Bun.spawn(['node', '--max-old-space-size=4096', join('node_modules', 'vite', 'bin', 'vite.js'), 'build', ...options], {
    cwd: packageRoot,
    // `bun test` leaves NODE_ENV at "test", and Vite then bundles the development builds of React in both modes
    env: { ...process.env, NODE_ENV: mode },
    stdout: 'ignore',
    stderr: 'pipe',
  });
  const problem = await new Response(child.stderr).text();
  if ((await child.exited) !== 0) throw new Error(`vite build --mode ${mode} failed: ${problem}`);
}
