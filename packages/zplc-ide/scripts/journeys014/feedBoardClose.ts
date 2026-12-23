/**
 * The window closes, or goes out of sight, while the plant feeds a board (LNK-008): the close is held by the main process, the question
 * is asked in the real window, the safe answer keeps it, and the other tells the board to leave before the window goes; a window that is
 * minimised ends the mode and says so. The board is the fake one of the tests, put in the place of the connected one: no port, no
 * device (rule 8).
 */
import { join } from 'node:path';
import { assert } from '../run-desktop-smoke';
import { button, css, notPossible, type App } from '../journeyApp';
import { openFolder, type Journey } from '../journeys';

const DIALOG = '[role=alertdialog]';
const FED = 'window.__board.state.active && window.__board.state.frames > 5';

const CONNECT = `(async () => {
  const { useIDEStore } = await import('/src/store/useIDEStore.ts');
  const { compileMultiTaskProject } = await import('/src/compiler/index.ts');
  const { connectionManager } = await import('/src/runtime/connectionManager.ts');
  const { createFakeBoard } = await import('/src/plant/board/fakeBoard.ts');
  const bus = await import('/src/commands/bus.ts');
  const s = useIDEStore.getState();
  const file = [...s.loadedFiles.values()].find((f) => f.name === 'ColourSeparation.st');
  const { debugMap } = compileMultiTaskProject(s.projectConfig, [{ name: file.name, content: file.content, language: 'ST' }]);
  const board = createFakeBoard();
  window.__board = board;
  const exit = board.port.exit;
  board.port.exit = () => { window.__boardLeft('exit'); return exit(); };
  connectionManager.plantBoardPort = () => board.port;
  useIDEStore.setState({ debug: { ...s.debug, debugMap } });
  bus.runCommand('view.plant');
  bus.publishCommandState({ mode: 'hardware', connected: true });
})()`;

const asked = (app: App) => app.eval<string>(`document.querySelector('${DIALOG}')?.textContent ?? ''`);

/** Opens the project and starts the mode as a person does. The answer counts how many times the board was told to leave. */
async function startFeeding(app: App, project: string): Promise<() => number> {
  await openFolder(app, project);
  await app.until('the program', async () =>
    app.eval<boolean>(
      `import('/src/store/useIDEStore.ts').then((m) => ` +
        `[...m.useIDEStore.getState().loadedFiles.values()].some((f) => f.name === 'ColourSeparation.st'))`,
    ),
  );
  // counted here and not in the page: the page goes with the window
  const told: string[] = [];
  const exits = () => told.length;
  await app.cdp.command('Runtime.addBinding', { name: '__boardLeft' });
  app.cdp.on('Runtime.bindingCalled', (params) => {
    const { name } = params as { name?: string };
    if (name === '__boardLeft') told.push(name);
  });
  await app.eval(CONNECT);
  const feed = css('button[data-command="plant.feedBoard"]:not(:disabled)');
  await app.until('the action that feeds the board', () => app.clickable(feed), 45_000);
  await app.click(feed, 'Feed the board from the plant');
  await app.until('the confirmation', async () => (await asked(app)).includes('Feed the board from the plant?'));
  await app.click(button('Feed the board'), 'Feed the board');
  await app.until('the mode', () => app.eval<boolean>(FED));
  return exits;
}

export const journeysFeedBoardClose: Journey[] = [
  {
    name: 'LNK-008 the window asks before it closes while the plant feeds a board',
    example: 'plant_colour_separation',
    proves: [],
    partly: ['LNK-008', 'LNK-011'],
    run: async (app, { project }) => {
      const exits = await startFeeding(app, project);
      // the window manager's close button cannot be pressed on the private display
      const close = () => void app.cdp.command('Browser.close').catch(() => undefined);
      const question = () => app.until('the question', async () => (await asked(app)).includes('Stop feeding the board?'));
      close();
      await question();
      await app.press('Escape');
      await app.until('the question to go', async () => (await asked(app)) === '');
      const fed = await app.eval<boolean>(FED);
      assert(fed && exits() === 0, `Keeping the tab open must leave the board fed (fed: ${fed}, told to leave ${exits()} times).`);

      close();
      await question();
      await app.click(css(`${DIALOG} button:last-of-type`), 'Stop feeding the board');
      await app.until('the window to close', async () => (await app.pages().catch(() => 0)) === 0, 30_000);
      assert(exits() === 1, `The board must be told to leave once before the window goes; it was told ${exits()} times.`);
    },
  },
  {
    name: 'LNK-008 a minimised window ends plant I/O mode and says why',
    example: 'plant_colour_separation',
    proves: [],
    partly: ['LNK-008', 'LNK-011'],
    environment: { NODE_OPTIONS: `--require ${join(import.meta.dir, 'windowControl.cjs')}` },
    run: async (app, { project }) => {
      if (process.env.ZPLC_JOURNEY_EXECUTABLE) notPossible('only the development host loads the script that minimises its window');
      const exits = await startFeeding(app, project);
      const page = <T>(expression: string) => app.eval<T>(expression);
      await page(`console.log('journey: minimise the window')`);
      await app.until('the page to be hidden', () => page<boolean>('document.hidden'), 15_000);
      const frames = await page<number>('window.__board.state.frames');
      await Bun.sleep(3_000);
      const sent = (await page<number>('window.__board.state.frames')) - frames;
      const told = await page<string>(`document.querySelector('[data-plant-io-ending]')?.textContent ?? ''`);
      assert(
        told.includes('the window was minimised or hidden') && exits() === 1,
        `Frames in 3 s: ${sent}. Told to leave ${exits()} times. The reason was: ${told || 'none'}`,
      );
      await page(`console.log('journey: show the window')`);
      await app.until('the notification', async () => {
        const notice = `document.querySelector('[data-notification=feed]')?.innerText ?? ''`;
        return (await page<string>(notice)).includes('the window was minimised or hidden');
      });
    },
  },
];
