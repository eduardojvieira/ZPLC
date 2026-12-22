/**
 * LNK-008, LNK-011: Plant I/O mode belongs to the person who started it, to the board and to the project, not to a component that the
 * layout rebuilds. The real application in headless Chromium, with the fake board in the place of the connected one (rule 8): no
 * action of the interface ends the mode silently, and the fake board counts how many times it was told to leave.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp, type BrowserApp } from '../../test/browser';

setDefaultTimeout(240_000);
afterAll(closeBrowserApp);

const PROJECT = join(import.meta.dir, '../../../projects/plant_colour_separation');
const text = (path: string) => readFileSync(join(PROJECT, path), 'utf8');
const seed = { scene: text('scene.json'), map: text('plant-map.json'), st: text('src/ColourSeparation.st'), config: text('zplc.json') };

const size = (app: BrowserApp, width: number) =>
  app.cdp.command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
const command = (app: BrowserApp, id: string) =>
  app.eval(`import('/src/commands/bus.ts').then((bus) => bus.runCommand(${JSON.stringify(id)}))`);
const setting = (app: BrowserApp, values: object) =>
  app.eval(`import('/src/store/useAppSettings.ts').then((m) => m.useAppSettings.getState().update(${JSON.stringify(values)}))`);
const press = (app: BrowserApp, selector: string) => app.eval(`document.querySelector(${JSON.stringify(selector)}).click()`);
const store = (app: BrowserApp, change: string) =>
  app.eval(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); ${change}; })`);
const plantDocument = (app: BrowserApp, call: string) =>
  app.eval(`import('/src/store/usePlantDocument.ts').then((m) => m.usePlantDocument.getState().${call}())`);

async function open(app: BrowserApp): Promise<void> {
  await size(app, 1440);
  await app.open({ name: 'ColourSeparation.st', language: 'ST', content: seed.st });
  await app.eval(`(async () => {
    const seed = ${JSON.stringify(seed)};
    const { useIDEStore } = await import('/src/store/useIDEStore.ts');
    const { compileMultiTaskProject } = await import('/src/compiler/index.ts');
    const { connectionManager } = await import('/src/runtime/connectionManager.ts');
    const { createFakeBoard } = await import('/src/plant/board/fakeBoard.ts');
    const bus = await import('/src/commands/bus.ts');
    const config = JSON.parse(seed.config);
    window.__compile = () => compileMultiTaskProject(config, [{ name: 'ColourSeparation.st', content: seed.st, language: 'ST' }]).debugMap;
    window.__board = createFakeBoard();
    connectionManager.plantBoardPort = () => window.__board.port;
    const s = useIDEStore.getState();
    const json = (name, content) => ({ id: name, name, path: name, language: 'JSON', content, isModified: false, parentPath: null });
    const loadedFiles = new Map(s.loadedFiles).set('scene.json', json('scene.json', seed.scene));
    loadedFiles.set('plant-map.json', json('plant-map.json', seed.map));
    useIDEStore.setState({ projectConfig: config, loadedFiles, debug: { ...s.debug, debugMap: window.__compile() } });
    window.__online = () => bus.publishCommandState({ mode: 'hardware', connected: true });
  })()`);
}

/** Opens the plant document and starts the mode as a person does: the button and the confirmation. */
async function feed(app: BrowserApp): Promise<void> {
  await command(app, 'view.plant');
  await app.eval('window.__online()');
  const button = 'button[data-command="plant.feedBoard"]';
  await app.until('the action', `!!document.querySelector('${button}:not(:disabled)')`, 30_000);
  await press(app, button);
  await app.until('the question', `!!document.querySelector('[role=alertdialog]')`, 30_000);
  await app.eval(`[...document.querySelectorAll('[role=alertdialog] button')].at(-1).click()`);
  await app.until('the mode', 'window.__board.state.active && window.__board.state.frames > 2', 30_000);
}

interface Outcome {
  fed: boolean;
  exits: number;
}
/** What the action did to the board: whether it is still fed (frames keep arriving) and how often it was told to leave. */
async function outcome(app: BrowserApp, act: () => Promise<unknown>): Promise<Outcome> {
  if (!(await app.eval('window.__board.state.active'))) await feed(app);
  const exits = await app.eval<number>('window.__board.state.exits');
  await act();
  await Bun.sleep(700);
  const frames = await app.eval<number>('window.__board.state.frames');
  await Bun.sleep(200);
  return app.eval<Outcome>(
    `({ fed: window.__board.state.active && window.__board.state.frames > ${frames}, exits: window.__board.state.exits - ${exits} })`,
  );
}

describe('the life of Plant I/O mode in the window (LNK-008, LNK-011)', () => {
  test('LNK-011 no harmless action of the interface tells the board to leave the mode', async () => {
    const app = await browserApp();
    await open(app);
    const actions: Record<string, () => Promise<unknown>> = {
      'narrow the window to one group': () => size(app, 1024),
      'widen the window to two groups': () => size(app, 1440),
      'move the plant to the other group': () => command(app, 'view.moveToOtherGroup'),
      'split to the right': () => command(app, 'view.splitRight'),
      'maximise the document': () => command(app, 'view.maximiseDocument'),
      'restore the document': () => command(app, 'view.maximiseDocument'),
      'show another activity': () => command(app, 'view.showLearn'),
      'show the project again': () => command(app, 'view.showProject'),
      'open the preferences over it': () => command(app, 'file.preferences'),
      'reset the layout': () => command(app, 'view.resetLayout'),
      'compact density': () => setting(app, { density: 'compact' }),
      'another language': () => setting(app, { language: 'es' }),
      'the first language again': () => setting(app, { language: 'en' }),
      'another theme': () => command(app, 'view.themeDark'),
      'the schematic in place of the 3D view': async () => {
        await command(app, 'view.plant');
        await app.until('the fallback', `!!document.querySelector('[data-plant-show-schematic]')`, 30_000);
        await press(app, '[data-plant-show-schematic]');
      },
      'reset the plant': () => press(app, '[data-plant-reset]'),
      'build the program again': () => store(app, `useIDEStore.setState({ debug: { ...s.debug, debugMap: window.__compile() } })`),
      'a scene file changed outside': async () => {
        await store(
          app,
          `const f = s.loadedFiles.get('scene.json'); useIDEStore.setState({ loadedFiles: new Map(s.loadedFiles)` +
            `.set('scene.json', { ...f, content: f.content + ' ' }) })`,
        );
        await plantDocument(app, 'notifyExternalPlantChange');
      },
      'close the plant tab': () => plantDocument(app, 'close'),
      'open the plant tab again': () => command(app, 'view.plant'),
    };
    const seen: Record<string, Outcome> = {};
    for (const [name, act] of Object.entries(actions)) seen[name] = await outcome(app, act);
    expect(seen).toEqual(Object.fromEntries(Object.keys(actions).map((name) => [name, { fed: true, exits: 0 }])));
    // after all of them the person still has the way out
    await app.until('the stop button', `!!document.querySelector('[data-plant-io-stop]')`, 30_000);
    await press(app, '[data-plant-io-stop]');
    await app.until('the exit', 'window.__board.state.active === false', 30_000);
    expect(await app.eval<number>('window.__board.state.exits')).toBe(1);
  });

  test('LNK-011 a board that goes away, another project and another plant end the mode, and the person is told', async () => {
    const app = await browserApp();
    await open(app);
    const actions: Record<string, () => Promise<unknown>> = {
      'the board disconnected': () =>
        app.eval(`import('/src/commands/bus.ts').then((bus) => bus.publishCommandState({ connected: false }))`),
      'another project': () => store(app, 'useIDEStore.setState({ projectSession: s.projectSession + 1 })'),
      'another plant': () =>
        app.eval(
          `(() => { const s = document.querySelector('[data-plant-scene-file] select'); ` +
            `Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'merge-lines'); ` +
            `s.dispatchEvent(new Event('change', { bubbles: true })); })()`,
        ),
    };
    const seen: Record<string, Outcome & { told: boolean }> = {};
    for (const [name, act] of Object.entries(actions)) {
      const done = await outcome(app, act);
      seen[name] = { ...done, told: await app.eval<boolean>(`document.body.textContent.includes('The board stops its program')`) };
      await app.eval(`import('/src/store/notifications.ts').then((m) => m.useNotifications.setState({ notifications: [] }))`);
    }
    expect(seen).toEqual(Object.fromEntries(Object.keys(actions).map((name) => [name, { fed: false, exits: 1, told: true }])));
  });
});
