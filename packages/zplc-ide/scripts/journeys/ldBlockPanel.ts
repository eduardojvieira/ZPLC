/**
 * Ladder function-block journeys: starting from a new Ladder project, place a TON, CTU, or CTUD
 * from the palette, edit its pins in the Element properties panel, save, build, run in simulation,
 * and observe its outputs and contacts.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { assert } from '../run-desktop-smoke';
import { button, css, type App } from '../journeyApp';
import { selectOption } from '../journeyKeys';
import {
  answerSearchList,
  compile,
  openDiagram,
  problemsText,
  saveButton,
  toolbar,
  watch,
  watchRow,
  watchValue,
  type Journey,
} from '../journeys';
import { runInSimulation } from './plantSupport';

/** Creates a brand-new Ladder project in a fresh folder through the New Project dialog. */
async function createNewLadderProject(app: App, root: string, folderName: string): Promise<void> {
  const dir = join(root, folderName);
  mkdirSync(dir, { recursive: true });
  app.answer(dir);
  await app.click(button('New project', 'contains'), 'the New project button');
  await app.until('the New project dialog', async () => (await app.visible(css('[data-new-project="name"]'))) || undefined);
  await app.click(button('Choose folder', 'contains'), 'the Choose folder button');
  await app.until(
    'the chosen folder in the dialog',
    async () =>
      (await app.eval<boolean>(`document.querySelector('[data-testid="new-project-folder"]')?.textContent === ${JSON.stringify(folderName)}`)) ||
      undefined,
  );
  await selectOption(app, '[data-new-project="language"]', 'Ladder Diagram');
  await app.click(button('Create project'), 'the Create project button');
  await app.until('the project workbench to appear', async () => (await app.visible(toolbar)) || undefined);
  await openDiagram(app, 'src/main.ld.json', '[data-ld-rung-id]');
}

/** Focuses rung 1's first cell and places a function block from the palette. */
async function placeBlockOnRung1(app: App, fbType: string, col: number): Promise<void> {
  await app.click(
    `[...document.querySelectorAll('[data-ld-rung-id="rung_1"] span')].find((node) => node.textContent === 'Rung 1')`,
    'the label of rung 1',
  );
  for (let i = 0; i < col; i += 1) await app.press('ArrowRight');
  await app.until(
    `the cursor at rung 1 column ${col}`,
    async () =>
      (await app.eval<boolean>(`document.querySelector('[data-ld-rung-id="rung_1"] [data-ld-cursor="0,${col}"]') !== null`)) ||
      undefined,
  );
  await app.click(css(`[data-ld-toolbox-item="function_block:${fbType}"]`), `the ${fbType} palette button`);
  await app.until(
    `${fbType} placed on rung 1`,
    async () =>
      (await app.eval<boolean>(
        `document.querySelector('[data-ld-rung-id="rung_1"] [data-ld-element-id^="fb_${fbType.toLowerCase()}"]') !== null`,
      )) || undefined,
  );
}

/** Opens the Element properties panel for the selected element via Enter. */
async function openElementProperties(app: App): Promise<void> {
  await app.press('Enter');
  await app.until(
    'the Element properties panel to open',
    async () => (await app.visible(css('input[aria-label="Function block instance"]'))) || undefined,
  );
}

/** Sets a labelled input in the Element properties panel. */
async function setPanelField(app: App, ariaLabel: string, value: string): Promise<void> {
  const selector = `input[aria-label=${JSON.stringify(ariaLabel)}]`;
  await app.until(`panel field ${ariaLabel}`, async () => (await app.visible(css(selector))) || undefined);
  await app.eval(
    `(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.focus(); el.select?.(); })()`,
  );
  await app.type(value);
}

/** Saves and closes the Element properties panel. */
async function saveElementProperties(app: App): Promise<void> {
  await app.click(button('Save'), 'the Save button of Element properties');
  await app.until(
    'the Element properties panel to close',
    async () => !(await app.visible(css('input[aria-label="Function block instance"]'))) || undefined,
  );
}

/** Adds a new rung at the end of the diagram and waits for its cursor. */
async function addRungAtEnd(app: App): Promise<string> {
  const count = () => app.eval<number>(`document.querySelectorAll('[data-ld-rung-id]').length`);
  const before = await count();
  await app.press('Ctrl+End');
  await app.press('Ctrl+Enter');
  await app.until('a new rung added at the end', async () => (await count()) === before + 1 || undefined);
  const last = await app.eval<string>(`[...document.querySelectorAll('[data-ld-rung-id]')].at(-1).getAttribute('data-ld-rung-id')`);
  await app.until(
    `cursor on the first cell of ${last}`,
    async () => (await app.eval<boolean>(`document.querySelector('[data-ld-rung-id="${last}"] [data-ld-cursor="0,0"]') !== null`)) || undefined,
  );
  return last;
}

/** Forces a BOOL variable in the Watch table to the given value. */
async function setWatchBool(app: App, variable: string, value: 'TRUE' | 'FALSE'): Promise<void> {
  const box = css(`input[aria-label="Force ${variable}"]`);
  const checked = await app.eval<boolean>(`document.querySelector('input[aria-label="Force ${variable}"]')?.checked === true`);
  if (!checked) {
    await app.click(box, `the Force checkbox of ${variable}`);
    await app.until(
      `${variable} forced in Watch`,
      async () => (await app.eval<boolean>(`${watchRow(variable)}?.querySelector('[data-forced="true"]') !== null`)) || undefined,
    );
  }
  await app.eval(`${watchRow(variable)}?.children[1]?.querySelector('[tabindex="0"]')?.focus()`);
  await app.press('Enter');
  await app.until(
    `inline editor for ${variable} in Watch`,
    async () => (await app.eval<boolean>(`document.activeElement === ${watchRow(variable)}?.querySelector('input[type="text"]')`)) || undefined,
  );
  await app.type(value);
  await app.press('Enter');
  await app.until(
    `${variable} to show ${value} in Watch`,
    async () => (await watchValue(app, variable)) === value || undefined,
  );
}

export const journeysLdBlockPanel: Journey[] = [
  {
    name: 'LD block panel: TON keeps rung power when PT is set',
    example: 'none',
    proves: [],
    partly: [],
    run: async (app, { root }) => {
      await createNewLadderProject(app, root, 'ld-ton');
      await placeBlockOnRung1(app, 'TON', 1);
      await openElementProperties(app);
      await setPanelField(app, 'Input PT (TIME)', 'T#300ms');
      await saveElementProperties(app);

      await app.click(saveButton, 'the Save button');
      const built = await compile(app);
      assert(built.kind === 'built', `TON Ladder project failed to build: ${built.message}: ${await problemsText(app)}`);

      await runInSimulation(app);
      await watch(app, 'TON_1.ET');
      await watch(app, 'TON_1.Q');

      await app.until(
        'TON_1.ET to advance in simulation',
        async () => {
          const et = await watchValue(app, 'TON_1.ET');
          return (et !== null && et !== 'T#0ms' && et !== '0ms') || undefined;
        },
        15_000,
      );
      await app.until(
        'TON_1.Q to become TRUE after PT',
        async () => (await watchValue(app, 'TON_1.Q')) === 'TRUE' || undefined,
        15_000,
      );
    },
  },
  {
    name: 'LD block panel: CTU keeps rung power when PV is set',
    example: 'none',
    proves: [],
    partly: [],
    run: async (app, { root }) => {
      await createNewLadderProject(app, root, 'ld-ctu');
      await placeBlockOnRung1(app, 'CTU', 1);
      await openElementProperties(app);
      await setPanelField(app, 'Input PV (INT)', '2');
      await saveElementProperties(app);

      await app.click(saveButton, 'the Save button');
      const built = await compile(app);
      assert(built.kind === 'built', `CTU Ladder project failed to build: ${built.message}: ${await problemsText(app)}`);

      await runInSimulation(app);
      await watch(app, 'CTU_1.CV');
      await watch(app, 'CTU_1.Q');

      // Pulse the rung contact variable if present, or verify Q reaches TRUE when counted
      const rungVar = await app.eval<string | null>(
        `document.querySelector('[data-ld-rung-id="rung_1"] [data-ld-cell="0,0"] title')?.textContent ?? null`,
      );
      if (rungVar) {
        await watch(app, rungVar);
        await setWatchBool(app, rungVar, 'FALSE');
        await setWatchBool(app, rungVar, 'TRUE');
        await setWatchBool(app, rungVar, 'FALSE');
        await setWatchBool(app, rungVar, 'TRUE');
      }
      await app.until(
        'CTU_1.Q to become TRUE when PV is reached',
        async () => (await watchValue(app, 'CTU_1.Q')) === 'TRUE' || undefined,
        15_000,
      );
    },
  },
  {
    name: 'LD block panel: CTUD edits pins and contacts read QU and QD',
    example: 'none',
    proves: [],
    partly: [],
    run: async (app, { root }) => {
      await createNewLadderProject(app, root, 'ld-ctud');
      await placeBlockOnRung1(app, 'CTUD', 1);
      await openElementProperties(app);
      await setPanelField(app, 'Input CD (BOOL)', 'FALSE');
      await setPanelField(app, 'Input R (BOOL)', 'FALSE');
      await setPanelField(app, 'Input LD (BOOL)', 'FALSE');
      await setPanelField(app, 'Input PV (INT)', '1');
      await saveElementProperties(app);

      await addRungAtEnd(app);
      await app.press('C');
      await answerSearchList(app, 'CTUD_1.QU', 'CTUD_1.QU');

      await addRungAtEnd(app);
      await app.press('C');
      await answerSearchList(app, 'CTUD_1.QD', 'CTUD_1.QD');

      await app.click(saveButton, 'the Save button');
      const built = await compile(app);
      assert(built.kind === 'built', `CTUD Ladder project failed to build: ${built.message}: ${await problemsText(app)}`);

      await runInSimulation(app);
      await watch(app, 'CTUD_1.QU');
      await watch(app, 'CTUD_1.QD');
      await app.until(
        'CTUD_1.QU or CTUD_1.QD to be readable in simulation',
        async () => {
          const qu = await watchValue(app, 'CTUD_1.QU');
          const qd = await watchValue(app, 'CTUD_1.QD');
          return (qu !== null && qd !== null && qu !== '...' && qd !== '...') || undefined;
        },
        15_000,
      );
    },
  },
];
