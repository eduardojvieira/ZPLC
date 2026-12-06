import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { translate } from '../src/i18n/translate';
import { words } from './screen-reader-capture';

/** Every message the app announces when the program runs: the status words and the steps of the run flow (runSequence.ts). */
const RUNNING_KEYS = [
  'toolbarMsg.status.running',
  'toolbarMsg.status.runningRebuild',
  'studio.flow.step.run',
  'studio.flow.step.runPlant',
  'studio.flow.done.run',
  'studio.flow.done.runPlant',
  'studio.status.state.running',
  'studio.status.state.runningOlder',
  'studio.status.state.runningSlow',
];
const OTHER_KEYS = [
  'toolbarMsg.status.paused',
  'toolbarMsg.status.ready',
  'studio.flow.step.build',
  'studio.flow.done.hold',
  'studio.status.state.paused',
  'studio.status.state.pausedOlder',
];

for (const language of ['en', 'es'] as const) {
  test(`in ${language}, every running announcement of the catalogue is heard as running`, () => {
    const { running } = words(language);
    for (const key of RUNNING_KEYS) expect({ key, heard: running.test(translate(language, key)) }).toEqual({ key, heard: true });
  });

  test(`in ${language}, paused, ready and the other steps are not heard as running`, () => {
    const { running } = words(language);
    for (const key of OTHER_KEYS) expect({ key, heard: running.test(translate(language, key)) }).toEqual({ key, heard: false });
  });
}

test('importing the script has no side effect: a lane without the Electron dist can still read its words', () => {
  // The Electron dist path is fixed by the package layout, so a child process hides it by mocking existsSync for that path.
  const probe = `import { mock } from 'bun:test'; import fs from 'node:fs';
    const hidden = (p) => /electron[\\\\/]dist$/.test(String(p));
    mock.module('node:fs', () => ({ ...fs, default: fs, existsSync: (p) => !hidden(p) && fs.existsSync(p) }));
    const { words } = await import(${JSON.stringify(`${import.meta.dir}/screen-reader-capture.ts`)});
    console.log(typeof words);`;
  const child = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8' });
  const seen = { stdout: child.stdout.trim(), refused: child.stderr.includes('Electron is not installed') };
  expect(seen).toEqual({ stdout: 'function', refused: false });
});
