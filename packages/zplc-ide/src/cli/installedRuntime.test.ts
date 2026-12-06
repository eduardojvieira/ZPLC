import { describe, expect, it } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { nativeSimulatorReady } from '../mcp/resources';
import { withInstalledRuntime } from './installedRuntime';

/** A fake installed tree: the files an installer puts there, empty, under $TMPDIR. */
function tree(files: string[]): string {
  const root = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'zplc-installed-'));
  for (const file of files) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), '');
    chmodSync(join(root, file), 0o755);
  }
  return root;
}

const LAYOUTS = [
  { system: 'Linux', platform: 'linux', resources: 'zplc/resources', mcp: 'zplc-mcp', runtime: 'zplc_runtime' },
  { system: 'Windows', platform: 'win32', resources: 'ZPLC/resources', mcp: 'zplc-mcp.exe', runtime: 'zplc_runtime.exe' },
  { system: 'macOS', platform: 'darwin', resources: 'ZPLC.app/Contents/Resources', mcp: 'zplc-mcp', runtime: 'zplc_runtime' },
] as const;

describe('the zplc_runtime an installer puts beside its zplc-mcp', () => {
  for (const layout of LAYOUTS) {
    it(`is found from the installed zplc-mcp on ${layout.system}`, () => {
      const root = tree([`${layout.resources}/zplc-mcp/${layout.mcp}`, `${layout.resources}/native-runtime/${layout.runtime}`]);
      try {
        const execPath = join(root, layout.resources, 'zplc-mcp', layout.mcp);
        const environment = withInstalledRuntime({ HOME: '/home/someone' }, execPath, layout.platform);
        expect(environment.ZPLC_NATIVE_SIM_BIN).toBe(join(root, layout.resources, 'native-runtime', layout.runtime));
        expect(environment.HOME).toBe('/home/someone');
        expect(nativeSimulatorReady({}, execPath, layout.platform)).toBe(true);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    });
  }

  it('leaves ZPLC_NATIVE_SIM_BIN first, even beside an installed runtime', () => {
    const root = tree(['zplc/resources/zplc-mcp/zplc-mcp', 'zplc/resources/native-runtime/zplc_runtime', 'chosen/zplc_runtime']);
    try {
      const execPath = join(root, 'zplc/resources/zplc-mcp/zplc-mcp');
      const chosen = join(root, 'chosen/zplc_runtime');
      expect(withInstalledRuntime({ ZPLC_NATIVE_SIM_BIN: chosen }, execPath, 'linux').ZPLC_NATIVE_SIM_BIN).toBe(chosen);
      // a chosen binary that is not there is not replaced by the installed one
      expect(nativeSimulatorReady({ ZPLC_NATIVE_SIM_BIN: join(root, 'missing') }, execPath, 'linux')).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('adds nothing outside the installed layout: another executable, another folder, or no runtime beside it', () => {
    const root = tree(['bin/bun', 'loose/zplc-mcp', 'zplc/resources/native-runtime/zplc_runtime', 'bare/resources/zplc-mcp/zplc-mcp']);
    try {
      for (const execPath of ['bin/bun', 'loose/zplc-mcp', 'bare/resources/zplc-mcp/zplc-mcp'])
        expect(withInstalledRuntime({}, join(root, execPath), 'linux').ZPLC_NATIVE_SIM_BIN).toBeUndefined();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('still finds the runtime of a checkout build from the folder it runs in', () => {
    const root = tree(['firmware/lib/zplc_core/build/zplc_runtime']);
    const before = process.cwd();
    try {
      process.chdir(root);
      expect(nativeSimulatorReady({}, join(root, 'bin/bun'), 'linux')).toBe(true);
    } finally {
      process.chdir(before);
      rmSync(root, { recursive: true, force: true });
    }
  });
});
