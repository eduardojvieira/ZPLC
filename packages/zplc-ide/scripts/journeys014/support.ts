/**
 * Reading and palette helpers the automated journeys of spec 014 share. The steps of a person in the language of the run (opening a
 * project, a program, the tests, switching the language) are in `persona.ts`, the one place for them.
 */
import { css, type App } from '../journeyApp';

/** The visible text of the first element a selector finds. */
export const text = (app: App, selector: string) =>
  app.eval<string>(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`);

/** Runs a command from the palette as a keyboard user does: its name, the arrow keys to its row, Enter. */
export async function runFromPalette(app: App, command: string, title: string): Promise<void> {
  const row = `document.querySelector('[role="option"][data-command="${command}"]')`;
  await app.press('Ctrl+Shift+P');
  await app.until('the palette field', async () => (await app.visible(css('[role="combobox"]'))) || undefined);
  await app.type(title);
  await app.until(`the palette to list ${command}`, async () => (await app.eval<boolean>(`Boolean(${row})`)) || undefined);
  for (let step = 0; step < 12 && !(await app.eval<boolean>(`${row}?.getAttribute('aria-selected') === 'true'`)); step++)
    await app.press('ArrowDown');
  await app.press('Enter');
  await app.until('the palette to close', async () => !(await app.visible(css('[role="combobox"]'))) || undefined);
}

/**
 * The text of the first code editor, read from its rendered lines in their order (Monaco draws spaces as no-break spaces). It
 * needs no module of the development server, so it runs on a packaged app too. Monaco renders only the lines in view, so it
 * refuses an editor whose lines reach the bottom of its view while its content (the height of `.view-lines`) goes on for a line or
 * more, or whose first line is a line or more below its top (only the editor's padding may sit above it), and an editor with a
 * folded region (Monaco's collapsed-fold marker): a longer text would be read short. A last line partly in view is rendered whole:
 * on macOS Monaco's lines are taller (21 px, 19 px elsewhere) and a program of 25 lines ends there. A text that changes within
 * 300 ms (an editor still being laid out) reads as ''. The live values after a line are not its text: while a program
 * runs, the time of a timer changes at every reading.
 */
export const EDITOR_TEXT =
  `(async () => { const written = (line) => { const copy = line.cloneNode(true); ` +
  `for (const value of copy.querySelectorAll('[class*="inline-debug-value"]')) value.remove(); return copy.textContent; }; ` +
  `const read = () => { ` +
  `const view = document.querySelector('.monaco-editor .monaco-scrollable-element'); if (!view) return ''; ` +
  `const lines = [...view.querySelectorAll('.view-line')].map((line) => ({ top: parseFloat(line.style.top), ` +
  `bottom: parseFloat(line.style.top) + parseFloat(line.style.height), text: written(line) })).sort((a, b) => a.top - b.top); ` +
  `if (view.closest('.monaco-editor').querySelector('.codicon-folding-collapsed, .inline-folded')) ` +
  `throw new Error('the editor has a folded region: its folded lines are not rendered'); ` +
  `const first = lines[0]; const last = lines[lines.length - 1]; ` +
  `const below = () => parseFloat(view.querySelector('.view-lines').style.height) - last.bottom; ` +
  `if (first && (first.top >= first.bottom - first.top || ` +
  `(last.bottom >= view.clientHeight && below() >= last.bottom - last.top))) ` +
  `throw new Error('the editor scrolls: its text is longer than the lines it renders'); ` +
  `return lines.map((line) => line.text.replace(/\\u00a0/g, ' ')).join('\\n'); }; ` +
  // an editor still being laid out renders a few lines first: only a text that holds still for 300 ms is the text
  `const once = read(); await new Promise((settle) => setTimeout(settle, 300)); return read() === once ? once : ''; })()`;

/** The text of the first code editor (EDITOR_TEXT). */
export const editorText = (app: App) => app.eval<string>(EDITOR_TEXT);
