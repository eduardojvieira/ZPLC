/**
 * LNK-008, LNK-011: Plant I/O mode belongs to the person who started it, to the board and to the project, not to a component that the
 * layout rebuilds, and it never goes on with the plant's tab closed (the owner, 2026-12-22). The real application in headless Chromium,
 * with the fake board in the place of the connected one (rule 8), which counts how many times it was told to leave.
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
/** Clicks what the selector names, once it is there: the layout may be building it again. */
const press = (app: BrowserApp, selector: string) =>
  app.until(
    `a click on ${selector}`,
    `(() => { const e = document.querySelector(${JSON.stringify(selector)}); e?.click(); return !!e; })()`,
    30_000,
  );
const store = (app: BrowserApp, change: string) =>
  app.eval(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const s = useIDEStore.getState(); ${change}; })`);
const disconnect = (app: BrowserApp) =>
  app.eval(`import('/src/commands/bus.ts').then((bus) => bus.publishCommandState({ connected: false }))`);

const DIALOG = '[role=alertdialog]';
const NOTICES = `[...document.querySelectorAll('[data-notification]')].map((e) => e.textContent).join(' ')`;
const TAB = `document.querySelector('#editor-tab-plant')`;
const CLOSE_BUTTON = `${TAB}.parentElement.querySelector('button:not([role=tab])')`;
const closeTab = (app: BrowserApp) => app.eval(`${CLOSE_BUTTON}.click()`);
/** Changes an open file of the project: `next` is an expression that gives its new text from its parsed content `v`. */
const rewrite = (app: BrowserApp, name: string, next: string) =>
  store(
    app,
    `const f = s.loadedFiles.get('${name}'); const v = JSON.parse(f.content); ` +
      `useIDEStore.setState({ loadedFiles: new Map(s.loadedFiles).set('${name}', { ...f, content: ${next} }) })`,
  );
const IN_ANOTHER_ORDER = 'JSON.stringify(Object.fromEntries(Object.entries(v).reverse()), null, 4)';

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
    window.__outputs = false; // what the program of the board writes, in every output
    window.__board = createFakeBoard({ program: () => window.__board.state.outputs.map(() => window.__outputs) });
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
  await app.until('the question', `!!document.querySelector('${DIALOG}')`, 30_000);
  await app.eval(`[...document.querySelectorAll('${DIALOG} button')].at(-1).click()`);
  await app.until('the mode', 'window.__board.state.active && window.__board.state.frames > 2', 30_000);
}

interface Outcome {
  fed: boolean;
  exits: number;
}
const exits = (app: BrowserApp) => app.eval<number>('window.__board.state.exits');
/** What the action did to the board: whether it is still fed (frames keep arriving) and how often it was told to leave. */
async function outcome(app: BrowserApp, act: () => Promise<unknown>): Promise<Outcome> {
  if (!(await app.eval('window.__board.state.active'))) await feed(app);
  const before = await exits(app);
  await act();
  await Bun.sleep(700);
  const frames = await app.eval<number>('window.__board.state.frames');
  await Bun.sleep(200);
  return app.eval<Outcome>(
    `({ fed: window.__board.state.active && window.__board.state.frames > ${frames}, exits: window.__board.state.exits - ${before} })`,
  );
}
const each = <T>(names: object, value: T): Record<string, T> => Object.fromEntries(Object.keys(names).map((name) => [name, value]));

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
      'the Learn home over the editor': () => app.eval(`import('/src/learn/learnUi.ts').then((m) => m.openLearnHome())`),
      'show the plant again': () => command(app, 'view.plant'),
      'the preferences over the plant': () => command(app, 'file.preferences'),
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
      'the same program loaded again': () => store(app, `useIDEStore.setState({ debug: { ...s.debug, debugMap: window.__compile() } })`),
      'the files read again': async () => {
        await store(app, `useIDEStore.setState({ loadedFiles: new Map([...s.loadedFiles].map(([k, f]) => [k, { ...f }])) })`);
        await app.eval(`import('/src/store/usePlantDocument.ts').then((m) => m.usePlantDocument.getState().notifyExternalPlantChange())`);
      },
      'the scene saved with the same content': () => rewrite(app, 'scene.json', IN_ANOTHER_ORDER),
      'the plant map saved with the same content': () => rewrite(app, 'plant-map.json', IN_ANOTHER_ORDER),
    };
    const seen: Record<string, Outcome> = {};
    for (const [name, act] of Object.entries(actions)) seen[name] = await outcome(app, act);
    expect(seen).toEqual(each(actions, { fed: true, exits: 0 }));
    // after all of them the person still has the way out, in the plant document
    await press(app, '[data-plant-io-stop]');
    await app.until('the exit', 'window.__board.state.active === false', 30_000);
    expect(await exits(app)).toBe(1);
  });

  test('LNK-007 the plant on screen moves under the program of the board, also after the layout built it again', async () => {
    const app = await browserApp();
    await open(app);
    await feed(app);
    const says = (words: string) => `document.querySelector('[data-plant-document]').textContent.includes('Pusher1: ${words}')`;
    expect(await app.eval(says('retracted'))).toBe(true);
    await app.eval('window.__outputs = true');
    await app.until('the pusher out', says('extended'), 10_000);
    await size(app, 1024);
    await Bun.sleep(500);
    await app.eval('window.__outputs = false');
    await app.until('the pusher back', says('retracted'), 10_000);
    expect(await exits(app)).toBe(0);
  });

  test('LNK-008 a covered plant goes on, and the status bar says so with the way back and the stop', async () => {
    const app = await browserApp();
    await open(app);
    await feed(app);
    await size(app, 1024); // one group: another tab covers the plant
    await command(app, 'file.preferences');
    const plantInView = `!!document.querySelector('[data-plant-document]')?.offsetParent`;
    await app.until('the plant covered', `!${plantInView}`, 30_000);
    const onScreen = (selector: string) =>
      app.eval<boolean>(
        `(() => { const r = document.querySelector('${selector}')?.getBoundingClientRect(); ` +
          `return !!r && r.width > 0 && r.left >= 0 && r.right <= innerWidth; })()`,
      );
    for (const sign of ['[data-io-mode]', '[data-io-mode-show]', '[data-io-mode-stop]'])
      expect([sign, await onScreen(sign)]).toEqual([sign, true]);
    await press(app, '[data-io-mode-show]');
    await app.until('the plant in view', plantInView, 30_000);
    await command(app, 'file.preferences');
    await press(app, '[data-io-mode-stop]');
    await app.until('the exit', 'window.__board.state.active === false', 30_000);
    expect(await exits(app)).toBe(1);
    // the plant is covered, so the result is told where the person is
    // (read where it is told: the text of the page holds the hidden plant document too)
    await app.until('the result', `${NOTICES}.includes('you closed it')`, 30_000);
    // and so is an end that the board decides
    await feed(app);
    await command(app, 'file.preferences');
    await app.until('the plant covered again', `!${plantInView}`, 30_000);
    await app.eval(`window.__board.raiseExit('TIMEOUT')`);
    await app.until('the reason', `${NOTICES}.includes('the board received no frame in time')`, 30_000);
  });

  for (const language of ['en', 'es'])
    test(`LNK-008 at 1024x768 the mark, the mirroring and the stop are seen whole over whatever covers the plant (${language})`, async () => {
      const app = await browserApp();
      await open(app);
      await setting(app, { language });
      await feed(app);
      await app.cdp.command('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
      await press(app, '[data-plant-document] input[type=checkbox]');
      await app.until('the mirroring', 'window.__board.state.mirror', 30_000);
      /** What of the bar is not seen whole, with the bar as it opens: each part is hit at both ends and in the middle. */
      const cut = () =>
        app.eval<string[]>(`(() => {
          const mark = document.querySelector('[data-io-mode]');
          const parts = { stop: document.querySelector('[data-io-mode-stop]'), show: document.querySelector('[data-io-mode-show]') };
          [...(mark?.children ?? [])].forEach((part, i) => (parts[i ? 'mirroring' : 'mark'] = part));
          const whole = (e) => {
            if (!e) return false;
            for (let up = e.parentElement; up; up = up.parentElement) if (up.scrollLeft !== 0) return false;
            const r = e.getBoundingClientRect();
            const y = r.top + r.height / 2;
            return r.width > 0 && r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth + 1 &&
              [r.left + 3, r.left + r.width / 2, r.right - 3].every((x) => e.contains(document.elementFromPoint(x, y)));
          };
          return ['mark', 'mirroring', 'show', 'stop'].filter((name) => !whole(parts[name]));
        })()`);
      const learn = (use: string) =>
        app.eval(`Promise.all([import('/src/learn/learnUi.ts'), import('/src/generated/lessonIndex.ts')]).then(([m, { LESSON_INDEX }]) => {
          const lesson = LESSON_INDEX.lessons.find((l) => l.reading).id; const ui = m.useLearnUi.getState(); ${use}; })`);
      const covers: Record<string, () => Promise<unknown>> = {
        'the plant in view': () => command(app, 'view.plant'),
        'another tab': () => command(app, 'file.preferences'),
        'a maximised document': () => command(app, 'view.maximiseDocument'),
        'the Learn home': async () => {
          await command(app, 'view.maximiseDocument');
          await learn('m.openLearnHome()');
        },
        'a reading page': () => learn('ui.openReading(lesson)'),
      };
      const seen: Record<string, string[]> = {};
      for (const [name, cover] of Object.entries(covers)) {
        await cover();
        await Bun.sleep(500);
        seen[name] = await cut();
      }
      expect(seen).toEqual(each(covers, []));
      expect(await app.eval(`!!document.querySelector('[data-learn-reading]')`)).toBe(true);
      expect(await app.eval<[boolean, number]>('[window.__board.state.active, window.__board.state.exits]')).toEqual([true, 0]);

      // from the reading page, "Show the plant" brings the plant back, and the stop works
      await press(app, '[data-io-mode-show]');
      await app.until('the plant in view', `!!document.querySelector('[data-plant-document]')?.offsetParent`, 30_000);
      expect(await app.eval(`!!document.querySelector('[data-learn-reading]')`)).toBe(false);
      await learn('ui.openReading(lesson)');
      await app.until('the page', `!!document.querySelector('[data-learn-reading]')`, 30_000);
      await press(app, '[data-io-mode-stop]');
      await app.until('the exit', 'window.__board.state.active === false', 30_000);
      expect(await exits(app)).toBe(1);
      await setting(app, { language: 'en' });
    });

  test('LNK-008 another application over the window leaves the board fed at its rate; a minimised window ends the mode', async () => {
    const app = await browserApp();
    await open(app);
    // the window of ZPLC tells the page when it is minimised; here the test does
    await app.eval(
      `window.electronAPI = { ...window.electronAPI, windowView: { onMinimised: (tell) => (window.__minimise = tell, () => {}) } }`,
    );
    await feed(app);
    const { windowId } = (await app.cdp.command('Browser.getWindowForTarget')) as { windowId: number };
    const window = (windowState: string) => app.cdp.command('Browser.setWindowBounds', { windowId, bounds: { windowState } });
    try {
      await window('minimized');
      await app.until('the page to be hidden', 'document.hidden', 30_000);
      await Bun.sleep(1_500); // Chromium slows the timers of the page from here on
      const before = await app.eval<number>('window.__board.state.frames');
      await Bun.sleep(3_000);
      const frames = (await app.eval<number>('window.__board.state.frames')) - before;
      // a frame every 20 ms makes 150; at one a second the board would end the mode by its timeout of 500 ms
      expect(frames).toBeGreaterThan(30);
      expect(await app.eval<[boolean, number]>('[window.__board.state.active, window.__board.state.exits]')).toEqual([true, 0]);
      await app.eval('window.__minimise()');
      await app.until('the exit', 'window.__board.state.active === false', 30_000);
      const why = await app.eval<string>(`import('/src/store/ioModeStatus.ts').then((m) => m.getIoModeStatus().ending?.exit)`);
      expect([why, await exits(app)]).toEqual(['hidden', 1]);
    } finally {
      await window('normal');
    }
  });

  test('LNK-008 what takes the plant away asks first: the safe answer keeps the tab and tells the board nothing', async () => {
    const app = await browserApp();
    await open(app);
    const ways: Record<string, () => Promise<unknown>> = {
      'the button of the tab': () => closeTab(app),
      'the button of the tab, by keyboard': async () => {
        await app.eval(`${CLOSE_BUTTON}.focus()`);
        await app.press(' ');
      },
      'close the project': () => command(app, 'file.closeProject'),
      'open a lesson': () =>
        app.eval(`import('/src/learn/learnUi.ts').then((m) => void m.useLearnUi.getState().startLesson('ld-compare-math'))`),
      'open another project': () => store(app, 'void s.openProjectFromFolder()'),
    };
    const stays: Record<string, string> = {
      'the button of the tab': 'Keep the tab open',
      'the button of the tab, by keyboard': 'Keep the tab open',
    };
    // the folder is chosen before the question: another project, whole and readable
    await app.eval(`window.showDirectoryPicker = async () => {
      const root = await navigator.storage.getDirectory();
      const folder = await root.getDirectoryHandle('another', { create: true });
      const file = await (await folder.getFileHandle('zplc.json', { create: true })).createWritable();
      await file.write(${JSON.stringify(seed.config)});
      await file.close();
      return folder;
    }`);
    const seen: Record<string, Outcome & { focus: string | undefined; before: number }> = {};
    for (const [name, act] of Object.entries(ways)) {
      let focus: string | undefined;
      let before = -1;
      const done = await outcome(app, async () => {
        const told = await exits(app);
        await act();
        await app.until(`the question of ${name}`, `!!document.querySelector('${DIALOG}')`, 30_000);
        await Bun.sleep(300);
        focus = (await app.focused())?.name;
        before = (await exits(app)) - told;
        // the space bar presses what has the focus, and Escape gives the same answer
        await app.press(name === 'close the project' ? 'Escape' : ' ');
        await app.until(`the answer to ${name} (focus: ${focus})`, `!document.querySelector('${DIALOG}')`, 30_000);
      });
      seen[name] = { ...done, focus, before };
    }
    for (const [name, one] of Object.entries(seen))
      expect([name, one]).toEqual([name, { fed: true, exits: 0, focus: stays[name] ?? 'Keep the project open', before: 0 }]);
    expect(await app.eval(`!!${TAB}`)).toBe(true);

    // the starter of the lesson in this workspace: nothing of the folder is written before the answer
    const restoring = await outcome(app, async () => {
      await app.eval(`(async () => {
        const { useIDEStore } = await import('/src/store/useIDEStore.ts');
        const { useLearnUi } = await import('/src/learn/learnUi.ts');
        const { WORKSPACE_MEMORY_KEY } = await import('/src/learn/lessonWorkspace.ts');
        const root = await navigator.storage.getDirectory();
        const folder = await root.getDirectoryHandle('lesson', { create: true });
        window.__written = async () => { const names = []; for await (const name of folder.keys()) names.push(name); return names.length; };
        useIDEStore.setState({ directoryHandle: folder });
        localStorage.setItem(WORKSPACE_MEMORY_KEY, JSON.stringify({ 'ld-compare-math': 'recent' }));
        useLearnUi.setState({ workspace: { lessonId: 'ld-compare-math', session: useIDEStore.getState().projectSession } });
        window.__restored = 'not answered';
        void useLearnUi.getState().restoreLesson('ld-compare-math').then((done) => (window.__restored = done));
      })()`);
      await app.until('the question of the lesson', `!!document.querySelector('${DIALOG}')`, 30_000);
      await app.press('Escape');
      await app.until('the answer', `window.__restored !== 'not answered'`, 30_000);
    });
    expect([restoring, await app.eval('window.__restored'), await app.eval('window.__written()')]).toEqual([
      { fed: true, exits: 0 },
      false,
      0,
    ]);

    // the other answer, by keyboard: the board leaves once, and the tab closes after it
    await closeTab(app);
    await app.until('the question', `!!document.querySelector('${DIALOG}')`, 30_000);
    await app.press('Tab');
    expect((await app.focused())?.name).toBe('Stop feeding the board');
    await app.press(' ');
    await app.until('the tab closed', `!${TAB}`, 30_000);
    expect(await app.eval<[boolean, number]>('[window.__board.state.active, window.__board.state.exits]')).toEqual([false, 1]);
  });

  test('LNK-011 the question goes away when the mode ends by itself, and the tab stays', async () => {
    const app = await browserApp();
    await open(app);
    const ends: Record<string, { act: () => Promise<unknown>; exits: number }> = {
      'the board ends it': { act: () => app.eval(`window.__board.raiseExit('TIMEOUT')`), exits: 0 },
      'the board disconnects': { act: () => disconnect(app), exits: 1 },
    };
    for (const [name, way] of Object.entries(ends)) {
      const done = await outcome(app, async () => {
        await closeTab(app);
        await app.until('the question', `!!document.querySelector('${DIALOG}')`, 30_000);
        await way.act();
        await app.until(`no question: ${name}`, `!document.querySelector('${DIALOG}')`, 30_000);
      });
      const tab = await app.eval<boolean>(`!!${TAB}`);
      expect([name, { ...done, tab }]).toEqual([name, { fed: false, exits: way.exits, tab: true }]);
    }
  });

  test('LNK-011 a real change of the scene, the map or the program, and a plant that goes away, end the mode and say so', async () => {
    const app = await browserApp();
    await open(app);
    const chooseScene = `(() => { const s = document.querySelector('[data-plant-scene-file] select');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'merge-lines');
      s.dispatchEvent(new Event('change', { bubbles: true })); })()`;
    const actions: Record<string, () => Promise<unknown>> = {
      'the scene changed': () => rewrite(app, 'scene.json', 'JSON.stringify({ ...v, shortestPulseMs: 41 })'),
      'the plant map changed': () => rewrite(app, 'plant-map.json', `(delete v.signals['Beacon.green'], JSON.stringify(v))`),
      'another program was loaded': () =>
        store(app, `useIDEStore.setState({ debug: { ...s.debug, debugMap: { ...window.__compile(), programName: 'Another' } } })`),
      'the board was disconnected': () => disconnect(app),
      'the project was closed or another one was opened': () =>
        store(app, 'useIDEStore.setState({ projectSession: s.projectSession + 1 })'),
      'the plant document was closed': () =>
        app.eval(`import('/src/store/usePlantDocument.ts').then((m) => m.usePlantDocument.getState().close())`),
      // the last one: it leaves a plant that is not mapped to the program
      'you chose another plant': () => app.eval(chooseScene),
    };
    const seen: Record<string, Outcome & { told: boolean }> = {};
    for (const [why, act] of Object.entries(actions)) {
      const done = await outcome(app, act);
      const said = await app.eval<string>('document.body.textContent');
      seen[why] = { ...done, told: said.includes(`Plant I/O mode ended: ${why}.`) && said.includes('The board stops its program') };
      await app.eval(`import('/src/store/notifications.ts').then((m) => m.useNotifications.getState().clear())`);
    }
    expect(seen).toEqual(each(actions, { fed: false, exits: 1, told: true }));
  });

  for (const region of ['Toolbar', 'Editor'])
    test(`LNK-011 an error that takes the ${region} region away ends the mode with that reason`, async () => {
      const app = await browserApp();
      await open(app);
      const done = await outcome(app, () =>
        app.eval(`window.dispatchEvent(new CustomEvent('zplc:inject-render-fault', { detail: '${region}' }))`),
      );
      const why = await app.eval<string>(`import('/src/store/ioModeStatus.ts').then((m) => m.getIoModeStatus().ending?.exit)`);
      expect({ ...done, why }).toEqual({ fed: false, exits: 1, why: 'crash' });
    });
});
