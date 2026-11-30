/**
 * The plant journeys of Task Q2 (spec 012: VIS-006, VIS-009, VIS-010, SCN-014). They run on the development host like every journey
 * of `journeys.ts`, which has no GPU: what needs a graphics context (a forced context loss, the camera by keyboard, the palette of
 * each display mode in 3D) is measured by `scripts/plant/bench.ts` on software GL and on a real window, never here.
 * These journeys give no timing evidence.
 */
import { join } from 'node:path';
import { assert } from '../run-desktop-smoke';
import { button, css, type App } from '../journeyApp';
import { shortcutName } from '../journeyKeys';
import type { Journey } from '../journeys';
import {
  holdPushButton,
  openPlantDocument,
  plantFacts,
  runInSimulation,
  SHIPPED,
  shippedSceneProject,
  writeSceneProject,
} from './plantSupport';

/** The project of a shipped scene, open in the workbench with the plant document showing. */
async function openScene(app: App, root: string, id: string) {
  const scene = shippedSceneProject(id);
  app.answer(writeSceneProject(join(root, `plant-${id}`), scene));
  await app.click(button('Open project', 'contains'), 'the Open project button');
  await app.until('the project workbench', async () => (await app.visible(css('[role="toolbar"]'))) || undefined);
  await openPlantDocument(app, scene);
}

const theme = (app: App, value: 'light' | 'dark' | 'high-contrast') =>
  app.eval(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setTheme(${JSON.stringify(value)}))`);
const panelColours = (app: App) =>
  app.eval<string>(
    `(() => { const el = document.querySelector('[data-plant-schematic]') ?? document.querySelector('[data-plant-panel]'); const style = ` +
      `getComputedStyle(el); ` +
      `return style.backgroundColor + '|' + style.color + '|' + document.documentElement.dataset.theme; })()`,
  );

export const journeysPlant: Journey[] = [
  {
    name: 'Q2 With no WebGL 2 the plant offers the schematic and the program and plant keep running',
    example: 'none',
    proves: [],
    partly: ['VIS-006'],
    run: async (app, { root }) => {
      await openScene(app, root, SHIPPED.smallest);
      const failure = await app.until(
        'the plant to say the 3D view is unavailable',
        async () =>
          (await app.eval<string | null>(`document.querySelector('[data-plant-failure]')?.getAttribute('data-plant-failure') ?? null`)) ||
          undefined,
        30_000,
      );
      assert(failure === 'unavailable', `The plant reports "${failure}" instead of "unavailable".`);
      assert((await app.text()).includes('WebGL 2 is not available'), 'The message does not say that WebGL 2 is not available.');
      assert((await app.text()).includes('keep running'), 'The message does not say that the program, plant and grading keep running.');
      await app.click(css('[data-plant-show-schematic]'), 'Show the schematic');
      await app.until('the schematic', async () => (await app.visible(css('[data-plant-schematic]'))) || undefined);
      // the program and the plant run: a press of the push button puts an item on the belt
      await runInSimulation(app);
      await holdPushButton(app, 'StartButton', 'pointer');
      await app.until(
        'an item emitted by the running plant',
        async () => (await plantFacts(app)).includes('Emitted: 1') || undefined,
        30_000,
      );
    },
  },
  {
    name: 'Q2 The push button is operated from the keyboard alone',
    example: 'none',
    proves: [],
    partly: ['VIS-010'],
    run: async (app, { root }) => {
      await openScene(app, root, SHIPPED.smallest);
      await runInSimulation(app);
      const before = await plantFacts(app);
      assert(before.includes('Emitted: 0'), `The plant emitted before anyone pressed: ${before}`);
      await holdPushButton(app, 'StartButton', 'keyboard');
      await app.until('an item emitted by the key press', async () => (await plantFacts(app)).includes('Emitted: 1') || undefined, 30_000);
      // the item travels to the sensor and the belt stops there (the reference program of the scene)
      await app.until('the sensor to see the item', async () => /EyeFar: 1 pulses/.test(await plantFacts(app)) || undefined, 30_000);
    },
  },
  {
    name: 'Q2 Each display mode and reduced motion reach the plant panel',
    example: 'none',
    proves: [],
    partly: ['VIS-009'],
    run: async (app, { root }) => {
      await openScene(app, root, SHIPPED.smallest);
      await app.click(css('[data-plant-show-schematic]'), 'Show the schematic');
      await app.until('the schematic', async () => (await app.visible(css('[data-plant-schematic]'))) || undefined);
      const seen = new Map<string, string>();
      for (const mode of ['light', 'dark', 'high-contrast'] as const) {
        await theme(app, mode);
        const colours = await app.until(`the panel to take the ${mode} colours`, async () =>
          (await panelColours(app)).endsWith(`|${mode}`) ? await panelColours(app) : undefined,
        );
        seen.set(mode, colours);
      }
      assert(new Set(seen.values()).size === 3, `The panel looks the same in two display modes: ${JSON.stringify([...seen])}`);
      // reduced motion: the preference is the operating system's; the panel must still work when it is on
      await app.cdp.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      assert(
        await app.eval<boolean>(`matchMedia('(prefers-reduced-motion: reduce)').matches`),
        'The emulated reduced-motion preference did not apply.',
      );
      await runInSimulation(app);
      await holdPushButton(app, 'StartButton', 'keyboard');
      await app.until(
        'the plant to run with reduced motion',
        async () => (await plantFacts(app)).includes('Emitted: 1') || undefined,
        30_000,
      );
    },
  },
  {
    // SCN-014 asks for a path with no pointer from an empty floor to a running scene. This asserts its first step: the project's scene
    // opens from the plant document and "Edit scene" opens the editor from the keyboard, with the parts in the Plant activity.
    name: 'Q2 A scene is built, bound and run from the keyboard alone',
    example: 'none',
    proves: [],
    partly: ['SCN-014'],
    run: async (app, { root }) => {
      await openScene(app, root, SHIPPED.smallest);
      assert(await app.clickable(css('[data-plant-edit-scene]')), '"Edit scene" cannot be pressed.');
      await app.eval(`document.querySelector('[data-plant-edit-scene]').focus()`);
      await app.press('Enter');
      await app.until('the plant editor', async () => (await app.visible(css('[data-plant-editor]'))) || undefined);
      // the parts of the scene are in the Plant activity, reached from the rail by the keyboard
      await app.eval(`document.querySelector('[data-activity="plant"]').focus()`);
      await app.press('Enter');
      await app.until('the parts of the scene', async () => (await app.visible(css('[data-part]'))) || undefined);
    },
  },
  {
    // FLW-001, PLT-012: a press of Run after Stop is a new run of the program while the plant stays where it stood; Reset plant then
    // returns the scene to its initial state. The rail says Running each time, never Fault.
    name: 'Q2 The plant runs again after Stop, where it stood, and after Reset plant',
    example: 'none',
    proves: [],
    partly: ['FLW-001', 'PLT-012'],
    run: async (app, { root }) => {
      await openScene(app, root, SHIPPED.smallest);
      const rail = () => app.eval<string>(`document.querySelector('[aria-label="Operational status"]')?.innerText ?? ''`);
      const stop = async () => {
        await app.click(button(shortcutName('Stop', 'Shift+F5'), 'prefix'), 'Stop');
        await app.until('the rail to say Stopped', async () => /Stopped/.test(await rail()) || undefined, 30_000);
      };
      const emitted = async (n: number) =>
        app.until(`the plant to have emitted ${n}`, async () => (await plantFacts(app)).includes(`Emitted: ${n}`) || undefined, 30_000);
      await runInSimulation(app);
      await holdPushButton(app, 'StartButton', 'pointer');
      await emitted(1);
      await stop();
      const stood = await plantFacts(app);
      assert(stood.includes('Emitted: 1') && !/EyeFar: 1 pulses/.test(stood), `Stop did not leave the plant where it stood: ${stood}`);
      await runInSimulation(app);
      assert(!/Fault/.test(await rail()), `The rail says Fault after Run, Stop, Run: ${await rail()}`);
      assert((await plantFacts(app)).includes('Emitted: 1'), 'The second Run did not keep the plant where it stood.');
      // the emitter gives one item: the new run's program answers the press by moving the item that stood to the sensor
      await holdPushButton(app, 'StartButton', 'pointer');
      await app.until('the sensor to see the item', async () => /EyeFar: 1 pulses/.test(await plantFacts(app)) || undefined, 60_000);
      await stop();
      await app.click(css('[data-plant-reset]'), 'Reset plant');
      await emitted(0);
      await runInSimulation(app);
      await holdPushButton(app, 'StartButton', 'pointer');
      await emitted(1);
    },
  },
];
