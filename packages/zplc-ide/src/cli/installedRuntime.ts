/**
 * The host runtime of an installed ZPLC, for the standalone `zplc-mcp` the installer carries. electron-builder puts that
 * executable at `<resources>/zplc-mcp/zplc-mcp[.exe]` and the runtime at `<resources>/native-runtime/zplc_runtime[.exe]`
 * (`electron-builder.yml`, extraResources), where `<resources>` is `resources` beside the app on Linux and Windows and
 * `ZPLC.app/Contents/Resources` on macOS. Only that fixed path, relative to the running executable, is tried: never PATH or
 * the current folder. ZPLC_NATIVE_SIM_BIN stays first, and every other lookup (a checkout build) is left as it was.
 */
import { statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/** The runtime beside an installed zplc-mcp, or null when `execPath` is not one or the runtime is not there. */
export function installedRuntimeBinary(execPath: string, platform: NodeJS.Platform = process.platform): string | null {
  const name = platform === 'win32' ? 'zplc-mcp.exe' : 'zplc-mcp';
  const folder = dirname(execPath);
  if (basename(execPath) !== name || basename(folder) !== 'zplc-mcp') return null;
  const runtime = join(dirname(folder), 'native-runtime', platform === 'win32' ? 'zplc_runtime.exe' : 'zplc_runtime');
  return isFile(runtime) ? runtime : null;
}

/** The environment with ZPLC_NATIVE_SIM_BIN set to the installed runtime when it names none and one is installed. */
export function withInstalledRuntime(
  environment: NodeJS.ProcessEnv,
  execPath: string = process.execPath,
  platform: NodeJS.Platform = process.platform,
): NodeJS.ProcessEnv {
  if (environment.ZPLC_NATIVE_SIM_BIN) return environment;
  const runtime = installedRuntimeBinary(execPath, platform);
  return runtime ? { ...environment, ZPLC_NATIVE_SIM_BIN: runtime } : environment;
}
