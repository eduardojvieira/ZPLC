import { describe, expect, mock, test } from 'bun:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { setupDom } from '../../src/test/dom';
import { projectLoaderStub } from '../../src/test/projectLoaderStub';
import { BASELINE, RESET } from './capture';

await setupDom();
await mock.module('../../src/utils/projectLoader', () => projectLoaderStub());

describe('a picture does not depend on the routes before it (UXV-003)', () => {
  test('UXV-003 the surfaces after the Instance monitor start with the watch list the workbench opened with', async () => {
    // the page scripts import the product's stores from the development server; here they come from the source tree,
    // by file URL: a Windows path spliced into evaluated code loses its backslashes (nightly-quality 47613945745)
    const source = pathToFileURL(join(import.meta.dir, '..', '..', 'src')).href;
    expect(new URL(source).protocol).toBe('file:');
    const local = (script: string) => script.replaceAll("import('/src/", `import('${source}/`);
    const run = <T>(script: string) => (0, eval)(local(script)) as Promise<T>;
    const { useIDEStore } = await import('../../src/store/useIDEStore');
    useIDEStore.getState().clearWatchVariables();
    const baseline = await run<unknown>(BASELINE);
    // what the Instance monitor of editor.fbInstance adds on mount (InstanceMonitor.tsx)
    for (const port of ['IN', 'PT', 'Q', 'ET']) useIDEStore.getState().addWatchVariable(`OnTimer.${port}`);
    await run(RESET(baseline));
    expect(useIDEStore.getState().debug.watchVariables).toEqual([]);
  });
});
