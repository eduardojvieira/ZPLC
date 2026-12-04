import type { App } from './journeyApp';
import { formatShortcut, shortcutFor, type Platform } from '../src/commands/shortcuts';

const EDIT_COMMANDS: Record<string, string> = { A: 'selectAll', C: 'copy', V: 'paste', X: 'cut', Z: 'undo' };

/**
 * The CDP key event of a chord such as `Ctrl+Shift+Z`. `Ctrl` stands for the primary modifier of the platform: Control, or Meta
 * (Cmd) on macOS, where the editing commands travel with the key as Chromium's own keyboard map would send them.
 */
export function chordEvent(
  platform: NodeJS.Platform,
  chord: string,
): { key: string; code: string; keyCode: number; modifiers: number; commands?: string[] } {
  const parts = chord.split('+');
  const name = parts.pop()!;
  const mac = platform === 'darwin';
  const shift = parts.includes('Shift');
  const modifiers = (parts.includes('Alt') ? 1 : 0) | (parts.includes('Ctrl') ? (mac ? 4 : 2) : 0) | (shift ? 8 : 0);
  const letter = name.toUpperCase();
  const command = mac && parts.includes('Ctrl') ? (letter === 'Z' && shift ? 'redo' : EDIT_COMMANDS[letter]) : undefined;
  return {
    key: name.toLowerCase(),
    code: `Key${letter}`,
    keyCode: letter.charCodeAt(0),
    modifiers,
    ...(command ? { commands: [command] } : {}),
  };
}

/** Sends an editing chord (select all, undo, paste, save) with the primary modifier of the platform; other platforms send it unchanged. */
export async function pressMod(app: App, chord: string, platform: NodeJS.Platform = process.platform): Promise<void> {
  if (platform !== 'darwin') return app.press(chord);
  const event = chordEvent(platform, chord);
  const { commands, ...base } = event;
  await app.cdp.command('Input.dispatchKeyEvent', { type: 'keyDown', ...base, windowsVirtualKeyCode: event.keyCode, commands });
  await app.cdp.command('Input.dispatchKeyEvent', { type: 'keyUp', ...base, windowsVirtualKeyCode: event.keyCode });
}

/** A shortcut as the app names it on this platform (`Shift+F5`, or `⇧F5` on macOS). */
export function shortcutText(shortcut: string, platform: NodeJS.Platform = process.platform): string {
  return formatShortcut(shortcut, platform as Platform);
}

/** The accessible name of a control that carries its shortcut: `Stop (Shift+F5)`. */
export function shortcutName(label: string, shortcut: string, platform: NodeJS.Platform = process.platform): string {
  return `${label} (${shortcutText(shortcut, platform)})`;
}

/**
 * Chooses the option at `index` of the native select the expression `element` yields, through the element: it is set and told the way a
 * choice from the popup tells React.
 */
export async function setSelectIndex(app: Pick<App, 'eval'>, element: string, index: number): Promise<void> {
  await app.eval(
    `(() => { const select = ${element}; select.focus(); select.selectedIndex = ${index}; ` +
      `select.dispatchEvent(new Event('input', { bubbles: true })); select.dispatchEvent(new Event('change', { bubbles: true })); })()`,
  );
}

export const KEYBOARD_CHOOSING_NOT_MEASURED = 'keyboard choosing of a native select is not measured on macOS';
const told = new WeakSet<object>();

/**
 * Chooses an option of a native select by keyboard. `pressKeys` is the key presses the journey has always sent, and they are what
 * linux and win32 get. On macOS the arrow keys, End and Home only open the popup of a closed select, so the option is set through the
 * element instead, and the journey says once that the keyboard choosing was not measured there.
 */
export async function chooseByKeys(
  app: Pick<App, 'eval'> & Partial<Pick<App, 'note'>>,
  element: string,
  index: number,
  pressKeys: () => Promise<void>,
  platform: NodeJS.Platform = process.platform,
): Promise<void> {
  if (platform !== 'darwin') return pressKeys();
  await setSelectIndex(app, element, index);
  if (!told.has(app)) {
    told.add(app);
    app.note?.(KEYBOARD_CHOOSING_NOT_MEASURED);
    console.log(KEYBOARD_CHOOSING_NOT_MEASURED);
  }
}

async function optionState(app: Pick<App, 'eval'>, selector: string, label: string) {
  const element = `document.querySelector(${JSON.stringify(selector)})`;
  const state = () =>
    app.eval<{ labels: string[]; index: number }>(
      `(() => { const select = ${element}; return { labels: [...select.options].map((option) => option.textContent), ` +
        `index: select.selectedIndex }; })()`,
    );
  const { labels, index } = await state();
  const wanted = labels.indexOf(label);
  if (wanted < 0) throw new Error(`${selector} offers ${JSON.stringify(labels)}, not ${label}`);
  return { element, state, index, wanted };
}

/**
 * Chooses the option with this text in the native select by keyboard, strictly: if the arrow keys do not move the select to it, the
 * journey fails. On macOS, where the keys only open the popup, it sets the option through the element and says so once.
 */
export async function chooseOption(
  app: Pick<App, 'eval' | 'until' | 'press'> & Partial<Pick<App, 'note'>>,
  selector: string,
  label: string,
  platform: NodeJS.Platform = process.platform,
): Promise<void> {
  const { element, state, index, wanted } = await optionState(app, selector, label);
  await chooseByKeys(
    app,
    element,
    wanted,
    async () => {
      await app.eval(`${element}.focus()`);
      for (let step = 0; step < Math.abs(wanted - index); step++) await app.press(wanted > index ? 'ArrowDown' : 'ArrowUp');
    },
    platform,
  );
  await app.until(`${selector} to show ${label}`, async () => (await state()).index === wanted || undefined);
}

/**
 * Chooses the option with this text in the native select; fails when the select does not offer it or does not end on it. It walks the
 * select with the arrow keys and, if the select did not move (macOS), sets the option through the element.
 */
export async function selectOption(
  app: Pick<App, 'eval' | 'until' | 'press'>,
  selector: string,
  label: string,
  platform: NodeJS.Platform = process.platform,
): Promise<void> {
  const { element, state, index, wanted } = await optionState(app, selector, label);
  if (platform === 'darwin') await setSelectIndex(app, element, wanted);
  else {
    await app.eval(`${element}.focus()`);
    for (let step = 0; step < Math.abs(wanted - index); step++) await app.press(wanted > index ? 'ArrowDown' : 'ArrowUp');
    // a select that did not move with the keys is set through the element, as before
    if ((await state()).index !== wanted) await setSelectIndex(app, element, wanted);
  }
  await app.until(`${selector} to show ${label}`, async () => (await state()).index === wanted || undefined);
}

/** Monaco's Tab focus mode: Ctrl+M, and Ctrl+Shift+M on macOS (toggleTabFocusMode.js). */
export async function toggleTabFocus(app: Pick<App, 'press'>, platform: NodeJS.Platform = process.platform): Promise<void> {
  await app.press(platform === 'darwin' ? 'Ctrl+Shift+M' : 'Ctrl+M');
}

/**
 * Presses the shortcut the app itself declares for this platform (the registry's `shortcut`, or its `shortcutMac` on macOS), so a
 * journey never hard-codes a chord that a platform gives to the text. `Ctrl` stays the Control key; `Mod` goes through `pressMod`.
 */
export async function pressShortcut(
  app: Pick<App, 'press' | 'cdp'>,
  command: { shortcut?: string; shortcutMac?: string },
  platform: NodeJS.Platform = process.platform,
): Promise<void> {
  const shortcut = shortcutFor(command, platform as Platform);
  if (!shortcut) throw new Error('The command has no shortcut on this platform.');
  const parts = shortcut.split('+');
  const name = parts.pop()!;
  const shift = parts.includes('Shift');
  if (name === 'Minus') {
    const base = { key: shift ? '_' : '-', code: 'Minus', windowsVirtualKeyCode: 189 };
    const modifiers = (parts.includes('Alt') ? 1 : 0) | (parts.includes('Ctrl') ? 2 : 0) | (shift ? 8 : 0);
    await app.cdp.command('Input.dispatchKeyEvent', { type: 'keyDown', ...base, modifiers });
    await app.cdp.command('Input.dispatchKeyEvent', { type: 'keyUp', ...base, modifiers });
    return;
  }
  const arrow: Record<string, string> = { Left: 'ArrowLeft', Right: 'ArrowRight', Up: 'ArrowUp', Down: 'ArrowDown' };
  const press = [...parts.map((part) => (part === 'Mod' ? 'Ctrl' : part)), arrow[name] ?? name].join('+');
  await (parts.includes('Mod') ? pressMod(app as App, press, platform) : app.press(press));
}

/** One keydown as the page received it (the journeys' recorder, installed by journeyApp.ts). */
export interface Keydown {
  seq: number;
  key: string;
  code: string;
  /** `tag[role=…][data-testid=…]#id` of the event's target. */
  target: string;
  /** Whether a handler of the page prevented it, read once the event is over (null until then). */
  defaultPrevented: boolean | null;
  time: number;
  hasFocus: boolean;
}
/** The recorder's position before a key is sent: the document it lives in and how many keydowns it has seen. */
export interface KeyMark {
  document: string;
  count: number;
}
export interface KeyRead {
  document: string;
  entries: Keydown[];
}
export interface KeyDump {
  entries: Keydown[];
  active: string;
}

/** A non-enumerable property of the page's window: the product never lists or reads it. */
export const KEY_RECORDER_NAME = '__zplcJourneyKeydowns';
/**
 * The recorder: one passive capture-phase keydown listener on the window that keeps the last 20 keydowns. It never prevents or stops
 * anything. Installing it twice in one document does nothing.
 */
export const KEY_RECORDER_SOURCE = `
if (!Object.prototype.hasOwnProperty.call(window, ${JSON.stringify(KEY_RECORDER_NAME)})) {
  const ring = [];
  let count = 0;
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const describe = (el) => {
    if (!el || !el.tagName) return String(el && el.nodeName ? el.nodeName : el);
    const role = el.getAttribute('role');
    const testId = el.getAttribute('data-testid');
    return el.tagName.toLowerCase() + (role ? '[role=' + role + ']' : '') + (testId ? '[data-testid=' + testId + ']' : '') +
      (el.id ? '#' + el.id : '');
  };
  const since = (after) => ({ document: id, entries: ring.filter((entry) => entry.seq > after) });
  window.addEventListener('keydown', (event) => {
    const entry = { seq: ++count, key: event.key, code: event.code, target: describe(event.target), defaultPrevented: null,
      time: Date.now(), hasFocus: document.hasFocus() };
    ring.push(entry);
    if (ring.length > 20) ring.shift();
    setTimeout(() => { entry.defaultPrevented = event.defaultPrevented; }, 0);
  }, { capture: true, passive: true });
  Object.defineProperty(window, ${JSON.stringify(KEY_RECORDER_NAME)}, { enumerable: false, value: Object.freeze({
    mark: () => ({ document: id, count }),
    wait: (after, key, ms) => new Promise((resolve) => {
      const started = Date.now();
      const check = () => {
        const read = since(after);
        if (read.entries.some((entry) => entry.key.toLowerCase() === key.toLowerCase()) || Date.now() - started >= ms) resolve(read);
        else setTimeout(check, 10);
      };
      check();
    }),
    dump: () => ({ entries: ring.slice(), active: describe(document.activeElement) }),
  }) });
}`;
const recorder = `window[${JSON.stringify(KEY_RECORDER_NAME)}]`;
/**
 * The mark before a key, or null when the key cannot be followed: no recorder, or the focus is in a select (its native popup takes the
 * keys) or in a frame (the keys go to another window).
 */
export const KEY_MARK =
  `(() => { const tag = document.activeElement?.tagName; ` +
  `return !${recorder} || ['SELECT', 'IFRAME', 'OBJECT', 'EMBED'].includes(tag) ? null : ${recorder}.mark(); })()`;
/** Waits in the page, at most `ms`, for a keydown of `key` after the mark. */
export const keyWait = (mark: KeyMark, key: string, ms: number) =>
  `${recorder}?.wait(${mark.count}, ${JSON.stringify(key)}, ${ms}) ?? null`;
export const KEY_DUMP = `${recorder}?.dump() ?? null`;

export type KeyArrival = 'received' | 'missing' | 'unreadable';
/** Whether a keydown of `key` reached the page after the mark; a different document (the key closed or reloaded it) tells nothing. */
export function keyArrival(mark: KeyMark, read: KeyRead | undefined, key: string): KeyArrival {
  if (!read || read.document !== mark.document) return 'unreadable';
  return read.entries.some((entry) => entry.seq > mark.count && entry.key.toLowerCase() === key.toLowerCase()) ? 'received' : 'missing';
}

export const lostKeyNote = (chord: string) => `key ${chord} never reached the page; sent again`;

/**
 * Sends a key and checks that its keydown reached the page. A key the page never received is sent once more, and the run says so; a
 * key the page received is never sent again, so a key the product ignores stays its failure. When the recorder cannot be read, the key
 * is sent once, as before the recorder.
 */
export async function deliverKey(
  io: {
    mark(): Promise<KeyMark | undefined>;
    send(): Promise<void>;
    read(mark: KeyMark): Promise<KeyRead | undefined>;
    note(text: string): void;
  },
  chord: string,
  key: string,
): Promise<KeyArrival> {
  const mark = await io.mark();
  await io.send();
  if (!mark) return 'unreadable';
  const arrival = keyArrival(mark, await io.read(mark), key);
  if (arrival === 'missing') {
    io.note(lostKeyNote(chord));
    await io.send();
  }
  return arrival;
}

/** The lines a failed journey prints: the focused element and the last keydowns the page received. */
export function keydownLines(dump: KeyDump | undefined | null): string[] {
  if (!dump) return ['  keydowns: recorder not readable'];
  return [
    `  active element: ${dump.active}`,
    ...dump.entries.map(
      (entry) =>
        `  keydown ${entry.seq} ${entry.key} (${entry.code}) -> ${entry.target} prevented=${entry.defaultPrevented} ` +
        `hasFocus=${entry.hasFocus} t=${entry.time}`,
    ),
  ];
}

/**
 * Run in the page right after text was inserted: waits, at most `ms`, until the focused field shows the text, when the field is an input,
 * a textarea or a contenteditable whose value can be read (Monaco's hidden textarea cannot); otherwise for one animation frame.
 */
export const typeSettle = (text: string, ms: number) =>
  `(async () => { const field = document.activeElement; const tag = field?.tagName; ` +
  `const frame = () => new Promise((resolve) => { requestAnimationFrame(() => resolve()); setTimeout(resolve, 100); }); ` +
  `if (!field || field.closest?.('.monaco-editor') || !(tag === 'INPUT' || tag === 'TEXTAREA' || field.isContentEditable)) ` +
  `{ await frame(); return 'frame'; } ` +
  `const want = tag === 'INPUT' ? ${JSON.stringify(text)}.replace(/[\\r\\n]/g, '') : ${JSON.stringify(text)}.replace(/\\r\\n/g, '\\n'); ` +
  `const started = Date.now(); while (Date.now() - started < ${ms}) { ` +
  `if (String((field.isContentEditable ? field.textContent : field.value) ?? '').includes(want)) return 'reached'; ` +
  `await new Promise((resolve) => setTimeout(resolve, 10)); } return 'late'; })()`;
