/**
 * Ladder function-block journeys (2.1.0, logbook L1114 point 1): starting from a new Ladder project and through the editor
 * only, a TON, a CTU and a CTUD are placed from the palette, their pins are set in the Element properties panel, the
 * program is saved, built and run in the simulation, and the Watch tab shows the block timing or counting. Before the fix
 * a block whose preset was saved in the panel lost the rung's power: the build passed and the block never started.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { assert } from '../run-desktop-smoke';
import { button, css, type App } from '../journeyApp';
import { selectOption } from '../journeyKeys';
import { answerSearchList, compile, openDiagram, problemsText, saveButton, toolbar, watch, watchValue, type Journey } from '../journeys';
import { runInSimulation } from './plantSupport';

const rungSelector = (rung: number) => `[...document.querySelectorAll('[data-ld-rung-id]')][${rung - 1}]`;
const INSTANCE_FIELD = 'input[aria-label="Function block instance"]';

/** Creates a new Ladder project in a fresh folder through the New project dialog and adds its first rung. */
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
      (await app.eval<boolean>(
        `document.querySelector('[data-testid="new-project-folder"]')?.textContent === ${JSON.stringify(folderName)}`,
      )) || undefined,
  );
  await selectOption(app, '[data-new-project="language"]', 'Ladder Diagram');
  await app.click(button('Create project'), 'the Create project button');
  await app.until('the project workbench to appear', async () => (await app.visible(toolbar)) || undefined);
  // a new Ladder program has no rung: its editor shows the palette and offers to add one
  await openDiagram(app, 'src/main.ld.json', '[data-ld-toolbox-item]');
  await addRung(app, 1);
}

/** Adds a rung at the end with the Add rung button, and puts the keyboard cursor on its first cell. */
export async function addRung(app: App, number: number): Promise<void> {
  const rungs = () => app.eval<number>(`document.querySelectorAll('[data-ld-rung-id]').length`);
  await app.click(button('Add rung'), 'the Add rung button');
  await app.until(`rung ${number} added`, async () => (await rungs()) === number || undefined);
  await cursorAt(app, number, 0);
}

/** Puts the keyboard cursor on an empty cell of a rung with a click on it, and waits for it there. */
export async function cursorAt(app: App, rung: number, col: number): Promise<void> {
  await app.click(`${rungSelector(rung)}.querySelector('[data-ld-drop-zone="0,${col}"]')`, `cell 0,${col} of rung ${rung}`);
  await app.until(
    `the cursor on cell 0,${col} of rung ${rung}`,
    async () => (await app.eval<boolean>(`${rungSelector(rung)}.querySelector('[data-ld-cursor="0,${col}"]') !== null`)) || undefined,
  );
}

const rungText = (app: App, rung: number) => app.eval<string>(`${rungSelector(rung)}.textContent ?? ''`);

/** Places a function block from the palette at the cursor, and waits for its instance on the rung. */
export async function placeBlock(app: App, rung: number, fbType: string, instance: string): Promise<void> {
  await app.click(css(`[data-ld-toolbox-item="function_block:${fbType}"]`), `the ${fbType} button of the palette`);
  await app.until(`${instance} on rung ${rung}`, async () => (await rungText(app, rung)).includes(instance) || undefined);
}

/** Places a contact (C: normally open, N: normally closed) or a coil (O) at the cursor and binds it from the list of declared symbols. */
export async function placeContact(app: App, rung: number, key: 'C' | 'N' | 'O', reads: string): Promise<void> {
  await app.press(key);
  await answerSearchList(app, reads, reads);
  // a long name is cut on the canvas (GuardClosed shows as GuardClose): the element is found by its accessible name, which is whole
  const bound =
    `[...${rungSelector(rung)}.querySelectorAll('[data-ld-element-id]')]` +
    `.some((el) => (el.getAttribute('aria-label') ?? '').endsWith(${JSON.stringify(` ${reads}`)}))`;
  await app.until(`the element reading ${reads} on rung ${rung}`, async () => (await app.eval<boolean>(bound)) || undefined);
}

/**
 * Opens the Element properties panel of the block just placed (the cursor and the focus are on it) with Enter, sets its pins and
 * closes the panel.
 */
export async function setPins(app: App, instance: string, pins: Record<string, string>): Promise<void> {
  await app.press('Enter');
  await app.until(
    `the Element properties panel of ${instance}`,
    async () =>
      (await app.eval<string | null>(`document.querySelector(${JSON.stringify(INSTANCE_FIELD)})?.value ?? null`)) === instance || undefined,
  );
  for (const [label, value] of Object.entries(pins)) {
    const field = `input[aria-label=${JSON.stringify(label)}]`;
    await app.until(`the field ${label}`, async () => (await app.visible(css(field))) || undefined);
    await app.eval(`(() => { const el = document.querySelector(${JSON.stringify(field)}); el.focus(); el.select(); })()`);
    await app.type(value);
    await app.until(
      `${label} to hold ${value}`,
      async () => (await app.eval<string>(`document.querySelector(${JSON.stringify(field)}).value`)) === value || undefined,
    );
  }
  // what is typed is in the diagram already: Enter in a field closes the panel (R4-05)
  await app.press('Enter');
  await app.until('the Element properties panel to close', async () => !(await app.visible(css(INSTANCE_FIELD))) || undefined);
}

/** Saves the file, builds it, and runs it in the simulation. */
async function saveBuildRun(app: App, what: string): Promise<void> {
  await app.click(saveButton, 'the Save button');
  const built = await compile(app);
  assert(built.kind === 'built', `The ${what} Ladder program does not build: ${built.message}: ${await problemsText(app)}`);
  await runInSimulation(app);
}

/** The milliseconds a TIME value of the Watch tab holds (T#1s200ms, 1s200ms, 1200ms or a plain number). */
function millis(value: string | null): number {
  if (value === null) return NaN;
  const text = value.replace(/^T#/i, '').toLowerCase();
  if (/^\d+$/.test(text)) return Number(text);
  let total = 0;
  for (const [, amount, unit] of text.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g))
    total += Number(amount) * { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }[unit as 'ms' | 's' | 'm' | 'h'];
  return total;
}

/** A pulse of one scan every `pt` on rung 1: a TON whose own Q, read by a normally closed contact, restarts it. */
async function pulseRung(app: App, pt: string): Promise<void> {
  await cursorAt(app, 1, 1);
  await placeBlock(app, 1, 'TON', 'TON_1');
  await setPins(app, 'TON_1', { 'Input PT (TIME)': pt });
  await cursorAt(app, 1, 0);
  await placeContact(app, 1, 'N', 'TON_1.Q');
}

export const journeysLdBlockPanel: Journey[] = [
  {
    // a TON on the rail with its preset set in the panel times: ET advances while Q is FALSE, then Q turns TRUE
    name: 'LD block panel: a TON whose PT is set in the panel times',
    example: 'none',
    proves: [],
    partly: [],
    run: async (app, { root }) => {
      await createNewLadderProject(app, root, 'ld-ton');
      await placeBlock(app, 1, 'TON', 'TON_1');
      await setPins(app, 'TON_1', { 'Input PT (TIME)': 'T#4s' });
      await saveBuildRun(app, 'TON');
      await watch(app, 'TON_1.Q');
      await watch(app, 'TON_1.ET');
      await app.until(
        'TON_1.ET to advance while TON_1.Q is still FALSE',
        async () => (millis(await watchValue(app, 'TON_1.ET')) > 0 && (await watchValue(app, 'TON_1.Q')) === 'FALSE') || undefined,
        15_000,
      );
      await app.until(
        'TON_1.Q to turn TRUE once ET reaches PT',
        async () => (await watchValue(app, 'TON_1.Q')) === 'TRUE' || undefined,
        15_000,
      );
      const et = await watchValue(app, 'TON_1.ET');
      assert(millis(et) === 4000, `TON_1.ET must stop at PT (4 s), it shows ${et}.`);
    },
  },
  {
    // a CTU fed by a contact on a pulse, with PV set in the panel, counts the pulses and turns Q TRUE at PV
    name: 'LD block panel: a CTU whose PV is set in the panel counts',
    example: 'none',
    proves: [],
    partly: [],
    run: async (app, { root }) => {
      await createNewLadderProject(app, root, 'ld-ctu');
      await pulseRung(app, 'T#500ms');
      await addRung(app, 2);
      await placeContact(app, 2, 'C', 'TON_1.Q');
      await cursorAt(app, 2, 1);
      await placeBlock(app, 2, 'CTU', 'CTU_1');
      // it counts while the two rows are added to Watch: on a loaded machine that takes longer than a few pulses
      await setPins(app, 'CTU_1', { 'Input PV (INT)': '24' });
      await saveBuildRun(app, 'CTU');
      await watch(app, 'CTU_1.Q');
      await watch(app, 'CTU_1.CV');
      await app.until(
        'CTU_1.CV to count a pulse while CTU_1.Q is FALSE',
        async () => (Number(await watchValue(app, 'CTU_1.CV')) >= 1 && (await watchValue(app, 'CTU_1.Q')) === 'FALSE') || undefined,
        15_000,
      );
      await app.until('CTU_1.Q to turn TRUE at PV', async () => (await watchValue(app, 'CTU_1.Q')) === 'TRUE' || undefined, 45_000);
      const cv = await watchValue(app, 'CTU_1.CV');
      assert(Number(cv) >= 24, `CTU_1.Q is TRUE with CV ${cv}.`);
    },
  },
  {
    // a CTUD: CU by the rung, CD, R, LD and PV through the panel; contacts read its QD and QU and drive one TON each
    name: 'LD block panel: a CTUD set in the panel counts and contacts read QU and QD',
    example: 'none',
    proves: [],
    partly: [],
    run: async (app, { root }) => {
      await createNewLadderProject(app, root, 'ld-ctud');
      // it runs while three rows are added to Watch: on a loaded machine that takes longer than three seconds
      await pulseRung(app, 'T#12s');
      await addRung(app, 2);
      await placeContact(app, 2, 'C', 'TON_1.Q');
      await cursorAt(app, 2, 1);
      await placeBlock(app, 2, 'CTUD', 'CTUD_1');
      await setPins(app, 'CTUD_1', {
        'Input CD (BOOL)': 'FALSE',
        'Input R (BOOL)': 'FALSE',
        'Input LD (BOOL)': 'FALSE',
        'Input PV (INT)': '2',
      });
      await addRung(app, 3);
      await placeContact(app, 3, 'C', 'CTUD_1.QD');
      await cursorAt(app, 3, 1);
      await placeBlock(app, 3, 'TON', 'TON_2');
      await addRung(app, 4);
      await placeContact(app, 4, 'C', 'CTUD_1.QU');
      await cursorAt(app, 4, 1);
      await placeBlock(app, 4, 'TON', 'TON_3');
      await saveBuildRun(app, 'CTUD');
      // QD is TRUE while CV is 0, until the first pulse
      await watch(app, 'TON_2.Q');
      await watch(app, 'TON_3.Q');
      await watch(app, 'CTUD_1.CV');
      await app.until(
        'the contact on CTUD_1.QD to pass power (TON_2.Q TRUE) while QU is FALSE (TON_3.Q FALSE)',
        async () => ((await watchValue(app, 'TON_2.Q')) === 'TRUE' && (await watchValue(app, 'TON_3.Q')) === 'FALSE') || undefined,
        15_000,
      );
      await app.until(
        'CTUD_1 to count up to PV: the contact on QU passes power (TON_3.Q TRUE) and the one on QD does not (TON_2.Q FALSE)',
        async () => ((await watchValue(app, 'TON_3.Q')) === 'TRUE' && (await watchValue(app, 'TON_2.Q')) === 'FALSE') || undefined,
        45_000,
      );
      const cv = await watchValue(app, 'CTUD_1.CV');
      assert(Number(cv) >= 2, `QU is TRUE with CV ${cv}.`);
    },
  },
];
