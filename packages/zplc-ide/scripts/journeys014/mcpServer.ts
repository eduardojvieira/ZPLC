/**
 * The `zplc-mcp` a journey starts: on a packaged app the copy the installer carries (electron-builder `extraResources`),
 * started with no ZPLC_NATIVE_SIM_BIN so it uses the runtime beside it; on a development run the source entry with the
 * repository's native runtime. Shared by journeys 1 and 5 so neither keeps a second copy.
 */
import { dirname, join } from 'node:path';

import { assert } from '../run-desktop-smoke';
import { journeyExecutable } from '../journeyApp';

/** The zplc-mcp the packaged app carries, or undefined on a development run. */
export function installedMcp(): string | undefined {
  const executable = journeyExecutable();
  if (!executable) return undefined;
  const resources = process.platform === 'darwin' ? join(dirname(executable), '..', 'Resources') : join(dirname(executable), 'resources');
  return join(resources, 'zplc-mcp', process.platform === 'win32' ? 'zplc-mcp.exe' : 'zplc-mcp');
}

/** The installed zplc-mcp says it is ready with no ZPLC_NATIVE_SIM_BIN: it finds the runtime its installer put beside it. */
export function assertInstalledServerReady(server: string, workspace: string): void {
  const env = { ...process.env };
  delete env.ZPLC_NATIVE_SIM_BIN;
  const report = JSON.parse(Bun.spawnSync([server, '--workspace', workspace, '--self-check'], { env }).stdout.toString() || '{}');
  assert(report.ready === true, `The installed zplc-mcp is not ready: ${JSON.stringify(report.problems ?? report).slice(0, 400)}`);
}

/** How a journey launches `zplc-mcp`: the installed copy on a packaged app, else the source entry with the native runtime. */
export function journeyMcp(runtime: string): { command?: string; env: Record<string, string | undefined> } {
  const command = installedMcp();
  return command ? { command, env: { ZPLC_NATIVE_SIM_BIN: undefined } } : { env: { ZPLC_NATIVE_SIM_BIN: runtime } };
}
