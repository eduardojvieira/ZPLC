/**
 * The app under test for the journeys (VF-008): a real Electron development host on a private user-data directory, driven
 * only by input events over the DevTools protocol (mouse, wheel, keyboard, text insertion). The native folder dialog is
 * answered by the main-process hook that exists only when the app is not packaged. Native POSIX only, never HIL.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { trustedDevelopmentRendererUrl } from '../electron/security';
import {
  assert,
  assertSmokePortAvailable,
  Cdp,
  drain,
  electronExecutable,
  freePort,
  HOST,
  packageRoot,
  preflight,
  smokeVitePort,
  stop,
  type OwnedProcess,
} from './run-desktop-smoke';
import { DEV_ONLY_VARIABLE, DEV_ONLY_VARIABLES } from './run-packaged-desktop-smoke';
import { checkWithin, pause, timedOut, waitBound, waiting, waitFor } from './journeyTiming';
import { deliverKey, KEY_MARK, KEY_RECORDER_SOURCE, keyWait, typeSettle, type KeyMark, type KeyRead } from './journeyKeys';

export class NotPossible extends Error {}
/** A journey that cannot be performed because the product has no way to do it. */
export const notPossible = (reason: string): never => {
  throw new NotPossible(reason);
};

/** What a journey or a capture needs that the packaged app does not have: the development server or a dev-only test hook. */
export class NotRunnablePackaged extends NotPossible {
  constructor(reason: string) {
    super(`not runnable on a packaged app: ${reason}`);
  }
}

/**
 * ZPLC_JOURNEY_EXECUTABLE names the executable of an unpacked packaged app (`dist-electron/linux-unpacked/zplc`, `win-unpacked\ZPLC.exe`):
 * set, the journeys (run-journeys.ts) and the capture (ux/capture.ts) start it through launchPackagedApp instead of Vite and Electron.
 */
export const journeyExecutable = (env: Record<string, string | undefined> = process.env): string | undefined =>
  env.ZPLC_JOURNEY_EXECUTABLE || undefined;

/** Why a launch environment or a page script cannot run on a packaged app, or undefined when it can. */
export function packagedRefusal(request: { environment?: Record<string, string>; expression?: string }): string | undefined {
  const hook = DEV_ONLY_VARIABLES.find((name) => request.environment?.[name] !== undefined);
  if (hook) return `it needs ${hook}, a test hook the packaged app refuses`;
  const module = /import\(\s*['"](\/src\/[^'"]+)['"]/.exec(request.expression ?? '')?.[1];
  if (module) return `it imports ${module} from the development server (Vite), which the packaged file:// renderer does not serve`;
  if (request.expression?.includes('zplc:inject-render-fault'))
    return 'it raises the render fault of DevFaultProbe, which only the development build has';
  return undefined;
}

/** A JavaScript expression, evaluated in the page, that yields the element a user would aim at (or null). */
export type Target = string;
const names = (label: string, mode: 'exact' | 'prefix' | 'contains') =>
  `[el.getAttribute('aria-label'), el.textContent?.trim()].some((text) => text !== undefined && text !== null ` +
  `&& ${
    mode === 'exact'
      ? `text === ${JSON.stringify(label)}`
      : mode === 'prefix'
        ? `text.startsWith(${JSON.stringify(label)})`
        : `text.includes(${JSON.stringify(label)})`
  })`;
const query = (selector: string, label: string, mode: 'exact' | 'prefix' | 'contains') =>
  `[...document.querySelectorAll(${JSON.stringify(selector)})].find((el) => ${names(label, mode)})`;
export const button = (label: string, mode: 'exact' | 'prefix' | 'contains' = 'exact'): Target => query('button', label, mode);
/** A button of the Watch panel by its whole name: the variables of a program have an Add variable too, above it in the page. */
export const watchButton = (label: string): Target => query('#console-panel-watch button', label, 'exact');
export const tab = (label: string, mode: 'exact' | 'prefix' | 'contains' = 'prefix'): Target => query('[role="tab"]', label, mode);
export const menuItem = (label: string): Target => query('[role="menuitem"]', label, 'prefix');
export const css = (selector: string): Target => `document.querySelector(${JSON.stringify(selector)})`;

/** Where the user would aim at an element: its centre, once it is enabled, on screen and not covered by something else. */
const centre = (target: Target) =>
  `(() => { const el = ${target}; if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return null; ` +
  `el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const box = el.getBoundingClientRect(); if (box.width === 0 || ` +
  `box.height === 0) return null; const x = box.x + box.width / 2; const y = box.y + box.height / 2; const hit = ` +
  `document.elementFromPoint(x, y); return hit && (el === hit || el.contains(hit)) ? { x, y } : null; })()`;

const KEYS: Record<string, { key: string; code: string; keyCode: number }> = {
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13 },
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  F2: { key: 'F2', code: 'F2', keyCode: 113 },
  F5: { key: 'F5', code: 'F5', keyCode: 116 },
  F6: { key: 'F6', code: 'F6', keyCode: 117 },
  S: { key: 's', code: 'KeyS', keyCode: 83 },
  P: { key: 'p', code: 'KeyP', keyCode: 80 },
  B: { key: 'b', code: 'KeyB', keyCode: 66 },
  Z: { key: 'z', code: 'KeyZ', keyCode: 90 },
  A: { key: 'a', code: 'KeyA', keyCode: 65 },
  R: { key: 'r', code: 'KeyR', keyCode: 82 },
  End: { key: 'End', code: 'End', keyCode: 35 },
  Home: { key: 'Home', code: 'Home', keyCode: 36 },
  // the keys of the keyboard editing of the visual editors (LNG-012)
  Delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  Backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  Insert: { key: 'Insert', code: 'Insert', keyCode: 45 },
  PageUp: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
  PageDown: { key: 'PageDown', code: 'PageDown', keyCode: 34 },
  C: { key: 'c', code: 'KeyC', keyCode: 67 },
  N: { key: 'n', code: 'KeyN', keyCode: 78 },
  O: { key: 'o', code: 'KeyO', keyCode: 79 },
  I: { key: 'i', code: 'KeyI', keyCode: 73 },
  Space: { key: ' ', code: 'Space', keyCode: 32 },
  E: { key: 'e', code: 'KeyE', keyCode: 69 },
  M: { key: 'm', code: 'KeyM', keyCode: 77 },
  T: { key: 't', code: 'KeyT', keyCode: 84 },
  V: { key: 'v', code: 'KeyV', keyCode: 86 },
  K: { key: 'k', code: 'KeyK', keyCode: 75 },
  // the keys of the gestures of the visual editors (UX-033)
  '0': { key: '0', code: 'Digit0', keyCode: 48 },
  F9: { key: 'F9', code: 'F9', keyCode: 120 },
  F10: { key: 'F10', code: 'F10', keyCode: 121 },
  H: { key: 'h', code: 'KeyH', keyCode: 72 },
};

export interface App {
  readonly cdp: Cdp;
  /** The folder the next native dialog "chooses" (null cancels it). */
  answer(folder: string | null): void;
  /** Main-process and renderer output, for evidence. */
  log(): string;
  eval<T = unknown>(expression: string): Promise<T>;
  /**
   * Polls an observable condition until it yields a value (not undefined or false), or throws when `timeoutMs` (20 s by default) passes.
   */
  until<T>(description: string, check: () => Promise<T | undefined | false> | T | undefined | false, timeoutMs?: number): Promise<T>;
  /** A real mouse click (or double click) at the centre of the target. */
  click(target: Target, description?: string, clicks?: number): Promise<void>;
  /** A real right click at the centre of the target (the context menu of an item). */
  rightClick(target: Target, description?: string): Promise<void>;
  /** A real key chord such as `Ctrl+S` or `F5`, sent to whatever has focus. */
  press(chord: string): Promise<void>;
  /** Text inserted as the user would type or paste it, into whatever has focus. */
  type(text: string): Promise<void>;
  /** A real mouse click, and a real wheel turn, at page coordinates. */
  clickAt(x: number, y: number, clicks?: number): Promise<void>;
  wheel(x: number, y: number, deltaY: number): Promise<void>;
  visible(target: Target): Promise<boolean>;
  /** True when a user could click the target now: enabled, on screen, not covered. */
  clickable(target: Target): Promise<boolean>;
  text(): Promise<string>;
  /** Records a step the journey needed that a user should not need (shown in the table). */
  note(text: string): void;
  /** Loads the window again and waits for the Welcome screen, as drawWindow does. */
  reload(): Promise<void>;
  /** Renderer errors logged since the page settled. */
  readonly errors: string[];
  /** How many page targets (windows) the application has open now, from the DevTools endpoint. */
  pages(): Promise<number>;
}

async function mouse(cdp: Cdp, x: number, y: number, clicks = 1, button: 'left' | 'right' = 'left'): Promise<void> {
  const buttons = button === 'left' ? 1 : 2;
  await cdp.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  for (let clickCount = 1; clickCount <= clicks; clickCount++) {
    await cdp.command('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons, clickCount });
    await cdp.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount });
  }
}

/**
 * What moved the page of the running journey (run-journeys.ts empties it at each start and prints it when the journey fails): the
 * navigations of the main frame, and the lines in which Vite says that it reloads the page or why. `at` is Date.now().
 */
export const pageEvents: Array<{ at: number; what: string }> = [];

/** The lines of Vite's output that name a reload or its cause, without their time and colours. */
export const viteReloads = (output: string): string[] =>
  Bun.stripANSI(output)
    .split('\n')
    .filter((line) => /\[vite\].*(?:dependencies optimized|reload)/.test(line))
    .map((line) => line.replace(/^.*\[vite\]\s*(?:\(\w+\)\s*)?/, '').trim());

export const pageEventLines = (events: typeof pageEvents, started: number): string[] =>
  events.length === 0
    ? ['  no page navigation and no reload by Vite']
    : events.map(({ at, what }) => `  at ${((at - started) / 1000).toFixed(1)} s ${what}`);

export interface Harness {
  vitePort: number;
  rendererUrl: string;
  runtime: string;
  output: string[];
  /** ZPLC_JOURNEY_EXECUTABLE: every launch starts this packaged app instead of Electron on the Vite server. */
  executable?: string;
}

/** Process ids whose command line carries this exact `--user-data-dir`: the Electron main process and the helpers it started. */
function processesOfProfile(profile: string): number[] {
  if (process.platform !== 'linux') return [];
  const needle = `--user-data-dir=${profile}`;
  const found: number[] = [];
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    try {
      if (readFileSync(`/proc/${name}/cmdline`, 'utf8').split('\0').includes(needle)) found.push(Number(name));
    } catch {
      /* it exited meanwhile */
    }
  }
  return found;
}

/**
 * A crash: SIGKILL on the process this runner started, no shutdown of any kind. Its helpers follow it; any that stay are ours by
 * profile.
 */
async function crashProfile(electron: OwnedProcess, profile: string): Promise<void> {
  electron.kill('SIGKILL');
  await electron.exited;
  for (let attempt = 0; attempt < 50 && processesOfProfile(profile).length > 0; attempt++) {
    if (attempt >= 10)
      for (const pid of processesOfProfile(profile)) {
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          /* gone */
        }
      }
    await Bun.sleep(100);
  }
}

/** The value of `work`, or undefined when it fails or takes longer than `ms`: the harness's own checks never fail a journey. */
const bounded = <T>(work: Promise<T>, ms: number): Promise<T | undefined> =>
  Promise.race([work.catch(() => undefined), Bun.sleep(ms).then(() => undefined)]);

/** How many times longer than its alone-on-the-machine bound a journey waits for a condition (see `until`). */
const LOAD_PATIENCE = 3;

// The bound of a wait is a hang guard, not a measurement (a wait ends the moment its condition holds), and the renderer of a
// machine at a load average of 40 to 100 needs several times the seconds it needs alone. Journeys that measure time do so
// with Date.now() around their own work, never through this bound.
export const until: App['until'] = async (description, check, bound = 20_000) => {
  waiting.what = description;
  const limit = waitBound(bound * LOAD_PATIENCE);
  const started = Date.now();
  let last: unknown;
  // A look that answers ends the reason of an earlier one; a look cut by the deadline answered nothing.
  const look = async () => {
    const value = await check();
    last = undefined;
    return value;
  };
  do {
    try {
      const value = waiting.deadline === undefined ? await look() : await checkWithin(look, started + limit.ms - Date.now());
      if (value !== undefined && value !== false) {
        if (process.env.ZPLC_JOURNEY_TRACE && Date.now() - started > 1_000)
          console.log(`  slow wait ${Date.now() - started} ms: ${description}`);
        return value;
      }
    } catch (error) {
      if (error instanceof NotRunnablePackaged) throw error;
      last = error;
    }
    await Bun.sleep(100);
  } while (Date.now() - started < limit.ms);
  throw timedOut(description, limit, last);
};

const BLOCKED = `JSON.parse(sessionStorage.getItem('__zplcBlocked') ?? '[]')`;
/**
 * The loads the content security policy stopped, which never reach the network: the script that records them and how to read them.
 * They are kept in the session storage, so what a document recorded outlives the reload that drawWindow starts again.
 */
export const BLOCKED_LOADS = {
  install:
    `document.addEventListener('securitypolicyviolation', (event) => ` +
    `sessionStorage.setItem('__zplcBlocked', JSON.stringify([...${BLOCKED}, event.blockedURI])));`,
  read: BLOCKED,
};

/**
 * Waits for the window to draw the Welcome screen, after loading it again when `reload` is set. Chromium aborts every request in
 * flight when an interface of the host comes or goes (a container that restarts adds and drops one), and a window whose modules
 * died with its load never draws. As BrowserApp.reload() does, a load that met that change is started again, twice at most, and
 * the table notes it; a load that fails any other way waits out the bound. The launch and every journey reload share this, so
 * a click that follows a reload (a recent project) starts on the new document.
 */
export async function drawWindow(
  page: { errors: string[]; command(method: string): Promise<unknown> },
  until: App['until'],
  evaluate: <T>(expression: string) => Promise<T>,
  note: (line: string) => void,
  reload: boolean,
): Promise<void> {
  const errorsAtStart = page.errors.length;
  for (let attempt = 1; ; attempt++) {
    // each load answers only for the network change it met itself
    const errorsOfLoad = page.errors.length;
    if (reload || attempt > 1) {
      // the old document answers for a moment after Page.reload: a mark on it keeps it from passing for the new one
      await evaluate('window.__zplcReplaced = true').catch(() => undefined);
      await page.command('Page.reload');
    }
    const outcome = await until('real preload bridge and Welcome screen', async () => {
      // a look that lands while the old document goes away is not an answer: it is asked again, and never becomes the last error
      const drawn = await evaluate<boolean>(
        `Boolean(!window.__zplcReplaced && window.electronAPI?.isElectron && document.querySelector('h1')?.textContent === 'ZPLC')`,
      ).catch((error: Error) => {
        if (error.message.includes('Inspected target navigated or closed')) return false;
        throw error;
      });
      if (drawn) return 'drawn';
      const aborted = page.errors.slice(errorsOfLoad).some((error) => error.includes('net::ERR_NETWORK_CHANGED'));
      return aborted && attempt < 3 ? 'aborted' : undefined;
    }).catch(async (error: Error) => {
      // A window that never drew says why only in its own log: name what it shows and the last renderer errors.
      const shown = await evaluate<string>(
        `JSON.stringify({ url: location.href, readyState: document.readyState, h1: document.querySelector('h1')?.textContent ?? null })`,
      ).catch((reason: Error) => reason.message);
      throw new Error(
        `${error.message} (load ${attempt} of at most 3); the window: ${shown}; ${page.errors.length} renderer errors: ` +
          `${[...new Set(page.errors)].slice(-5).join(' | ')}`,
      );
    });
    if (outcome === 'drawn') {
      // only the discarded loads lose their network changes: what came before them and what this load logged stays
      const discarded = page.errors.slice(errorsAtStart, errorsOfLoad);
      const kept = discarded.filter((error) => !error.includes('net::ERR_NETWORK_CHANGED'));
      page.errors.splice(errorsAtStart, discarded.length, ...kept);
      return;
    }
    note(`the window was loaded again: its load ${attempt} met net::ERR_NETWORK_CHANGED`);
  }
}

/**
 * Connects to a renderer target over the DevTools protocol and builds the `App` a journey drives: the same real clicks,
 * keys and text insertion for the development host and for a packaged application.
 */
async function connectApp(
  target: string,
  context: {
    answerFile: string | undefined;
    output: string[];
    notes: string[];
    cdpPort: number;
    connected(cdp: Cdp): void;
    /** The profile of a packaged app launched for the journeys: its scripts are checked by packagedRefusal. */
    packagedProfile?: string;
  },
): Promise<App> {
  const { answerFile, output, notes, packagedProfile } = context;
  const page = await Cdp.connect(target);
  context.connected(page);
  const send = page.command.bind(page);
  page.command = (method, params) =>
    send(method, params).catch((error: Error) => {
      throw new Error(`${method}${method.startsWith('Input.') ? ` ${JSON.stringify(params)}` : ''}: ${error.message}`);
    });
  page.on('Page.frameNavigated', (params) => {
    const { frame } = params as { frame: { url: string; parentId?: string } };
    if (frame.parentId === undefined) pageEvents.push({ at: Date.now(), what: `page: ${frame.url}` });
  });
  for (const method of ['Runtime.enable', 'Log.enable', 'Page.enable', 'Page.bringToFront']) await page.command(method);
  await page.command('Emulation.setFocusEmulationEnabled', { enabled: true });
  // The window asks for 1440x900 (electron/main.ts) but the private display is smaller; lay the page out at the size the app asks for.
  await page.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  const evaluate = <T>(expression: string) => {
    const refused = packagedProfile === undefined ? undefined : packagedRefusal({ expression });
    return refused ? Promise.reject(new NotRunnablePackaged(refused)) : (page.evaluate(expression) as Promise<T>);
  };
  // The keydown recorder (journeyKeys.ts), in every document of this page from now on and in the current one; without it a key is
  // sent as before.
  await page.command('Page.addScriptToEvaluateOnNewDocument', { source: KEY_RECORDER_SOURCE }).catch(() => undefined);
  await evaluate(KEY_RECORDER_SOURCE).catch(() => undefined);
  await drawWindow(page, until, evaluate, (line) => notes.push(line), false);
  page.errors.splice(0);
  page.errorDetails.splice(0); // the headless bootstrap diagnostics are asserted by run-desktop-smoke.ts
  /** The folder a packaged app's journey answered for the next native dialog: only the Welcome screen's Open project can take it. */
  let answered: { folder: string | null } | undefined;
  /**
   * A packaged app has no folder dialog hook. The Open project of the Welcome screen is reached as a person who chose the folder
   * earlier does: from Recent projects (the folder is put there, the window loaded again, its entry clicked). Any other dialog is not
   * runnable.
   */
  const openAnswered = async (folder: string | null, target: Target, description: string): Promise<void> => {
    await until(`${description} to be clickable`, async () => (await evaluate<unknown>(centre(target))) ?? undefined);
    const isOpenProject = await evaluate<boolean>(
      `(() => { const el = ${target}; const start = document.querySelector('[aria-labelledby="project-start-heading"]'); ` +
        `return Boolean(el && start && el === start.querySelector('button')); })()`,
    );
    if (folder === null || !isOpenProject)
      throw new NotRunnablePackaged(
        `it answers a native file dialog (${description}) through ${DEV_ONLY_VARIABLE}, a test hook the packaged app refuses`,
      );
    const real = realpathSync.native(folder); // the 8.3 name of a Windows temp folder expanded, as the app does
    const id = createHash('sha256').update(real, 'utf8').digest('hex');
    const file = join(packagedProfile!, 'zplc-recent-projects.v1.json');
    const kept = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { projects: Array<{ path: string }> }).projects : [];
    const projects = [{ id, path: real, lastOpenedAt: Date.now() }, ...kept.filter((entry) => entry.path !== real)];
    writeFileSync(file, JSON.stringify({ schemaVersion: 1, projects }));
    await app.reload();
    await app.click(css(`[data-recent-project="${id}"] button`), `the recent project ${basename(real)}`);
    app.note('a folder was opened from Recent projects: the packaged app has no folder dialog hook');
  };
  const app: App = {
    cdp: page,
    answer: (folder) => {
      if (answerFile === undefined && packagedProfile === undefined)
        throw new Error('This packaged application was launched without journey options: it has no folder dialog hook');
      if (answerFile === undefined) answered = { folder };
      else writeFileSync(answerFile, folder ?? '');
    },
    log: () => `${output.join('')}\nrenderer errors: ${page.errorDetails.join(' | ')}`,
    eval: evaluate,
    until,
    click: async (target, description = target.slice(0, 120), clicks = 1) => {
      if (answered) {
        const { folder } = answered;
        answered = undefined;
        return openAnswered(folder, target, description);
      }
      const point = await until(
        `${description} to be clickable`,
        async () => (await evaluate<{ x: number; y: number } | null>(centre(target))) ?? undefined,
      );
      assert(Number.isFinite(point.x) && Number.isFinite(point.y), `${description} has no usable click point: ${JSON.stringify(point)}`);
      await mouse(page, point.x, point.y, clicks);
    },
    rightClick: async (target, description = target.slice(0, 120)) => {
      const point = await until(
        `${description} to be clickable`,
        async () => (await evaluate<{ x: number; y: number } | null>(centre(target))) ?? undefined,
      );
      await mouse(page, point.x, point.y, 1, 'right');
    },
    press: async (chord) => {
      const parts = chord.split('+');
      const name = parts.pop()!;
      const definition = KEYS[name.length === 1 ? name.toUpperCase() : name];
      assert(definition, `Unknown key ${chord}`);
      const modifiers = (parts.includes('Alt') ? 1 : 0) | (parts.includes('Ctrl') ? 2 : 0) | (parts.includes('Shift') ? 8 : 0);
      const text = definition.key === 'Enter' ? '\r' : definition.key === ' ' ? ' ' : undefined;
      const send = async () => {
        await page.command('Input.dispatchKeyEvent', {
          type: 'keyDown',
          key: definition.key,
          code: definition.code,
          text,
          unmodifiedText: text,
          windowsVirtualKeyCode: definition.keyCode,
          modifiers,
        });
        await page.command('Input.dispatchKeyEvent', {
          type: 'keyUp',
          key: definition.key,
          code: definition.code,
          windowsVirtualKeyCode: definition.keyCode,
          modifiers,
        });
      };
      await deliverKey(
        {
          mark: async () => (await bounded(evaluate<KeyMark | null>(KEY_MARK), 1_000)) ?? undefined,
          send,
          // 1 s in the page, and a little more for the reply: a key that opened a dialog or closed the page leaves no reply
          read: async (mark) => (await bounded(evaluate<KeyRead | null>(keyWait(mark, definition.key, 1_000)), 1_500)) ?? undefined,
          note: (line) => {
            app.note(line);
            console.log(`  ${line}`);
          },
        },
        chord,
        definition.key,
      );
    },
    type: async (text) => {
      await page.command('Input.insertText', { text });
      await bounded(evaluate(typeSettle(text, 1_000)), 1_500);
    },
    clickAt: (x, y, clicks) => mouse(page, x, y, clicks),
    wheel: async (x, y, deltaY) => {
      await page.command('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY });
    },
    note: (text) => {
      if (!notes.includes(text)) notes.push(text);
    },
    reload: () => drawWindow(page, until, evaluate, (line) => app.note(line), true),
    clickable: async (target) => (await evaluate<unknown>(centre(target))) !== null,
    visible: async (target) =>
      await evaluate<boolean>(
        `(() => { const el = ${target}; if (!el) return false; const box = el.getBoundingClientRect(); ` +
          `const style = getComputedStyle(el); return box.width > 0 && box.height > 0 && ` +
          `style.visibility !== 'hidden' && Number(style.opacity) > 0; })()`,
      ),
    text: () => evaluate<string>('document.body.innerText'),
    errors: page.errors,
    pages: async () =>
      (
        await fetch(`http://${HOST}:${context.cdpPort}/json/list`)
          .then((response) => response.json() as Promise<Array<{ type?: string }>>)
          .catch(() => [])
      ).filter((item) => item.type === 'page').length,
  };
  return app;
}

/** The Chromium switches that depend on the options of a launch: software GL or none, and the pictures two runs can compare. */
export function chromiumFlags(options: { gl?: 'software'; stable?: boolean }): string[] {
  return [
    ...(options.gl === 'software'
      ? [
          '--use-angle=swiftshader-webgl',
          '--use-gl=angle',
          '--enable-unsafe-swiftshader',
          '--disable-gpu-compositing',
          '--disable-gpu-rasterization',
        ]
      : [
          '--disable-gpu',
          // no WebGL 2 on any system (`gl: 'software'` for a journey that watches the 3D view): without it a Windows runner draws the 3D
          // view in software, which the journeys of the plant without WebGL do not expect and which makes the others several times
          // slower. Electron ignores `--disable-3d-apis`.
          '--disable-software-rasterizer',
        ]),
    // pictures that two runs can compare: one raster thread, no tile painted over its old content (it moves antialiased corners by a
    // level), no sub-pixel text, one colour profile (opt-in)
    ...(options.stable ? ['--num-raster-threads=1', '--disable-partial-raster', '--disable-lcd-text', '--force-color-profile=srgb'] : []),
  ];
}

const HOST_FLAGS = [
  // the window is not shown on a CI runner (macOS, Windows): do not let Chromium treat it as occluded or in the background
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--lang=en-US',
  // the X display the run was given (xvfb-run), where journey 53 finds the window with xdotool: in a Wayland session
  // Electron would otherwise open its window on the person's own desktop
  ...(process.platform === 'linux' ? ['--ozone-platform=x11'] : []),
];

/**
 * `environment` is added to the environment of the app: a journey that needs the app started in a particular way names it. With
 * `harness.executable` (ZPLC_JOURNEY_EXECUTABLE) the packaged app is started instead, and an environment that names a dev-only test
 * hook is not runnable there.
 */
export async function launchApp(
  harness: Harness,
  root: string,
  environment: Record<string, string> = {},
  /** `gl: 'software'` gives the window SwiftShader (WebGL 2 on a machine with no GPU); the default launch has none (`--disable-gpu`). */
  options: { gl?: 'software'; stable?: boolean; netLog?: true } = {},
): Promise<{ app: App; notes: string[]; stop(): Promise<void>; crash(): Promise<void> }> {
  const flags = [...chromiumFlags(options), ...HOST_FLAGS, ...(options.netLog ? [`--log-net-log=${join(root, 'network.json')}`] : [])];
  if (harness.executable !== undefined) {
    const refused = packagedRefusal({ environment });
    if (refused) throw new NotRunnablePackaged(refused);
    // the same switches, private profile and persistence folder as the development host; no smoke port and no folder hook
    return launchPackagedApp(harness.executable, root, [], {
      environment: { ZPLC_PERSIST_ROOT: join(root, 'persist'), ...environment },
      flags,
    });
  }
  const notes: string[] = [];
  const answerFile = join(root, 'folder-answer.txt');
  writeFileSync(answerFile, '');
  const cdpPort = await freePort();
  const electronPath = electronExecutable();
  const output: string[] = [];
  const electron: OwnedProcess = Bun.spawn(
    [
      electronPath,
      '--headless',
      ...flags,
      `--zplc-smoke-port=${harness.vitePort}`,
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${join(root, 'profile')}`,
      '.',
    ],
    {
      cwd: packageRoot,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        ...process.env,
        NODE_ENV: 'development',
        ZPLC_NATIVE_SIM_BIN: harness.runtime,
        ZPLC_PERSIST_ROOT: join(root, 'persist'),
        ZPLC_SMOKE_FOLDER_ANSWER_FILE: answerFile,
        ...environment,
      },
    },
  );
  drain(electron, output, 'electron');
  let cdp: Cdp | undefined;
  // Browser.close is not awaited: with unsaved changes the app answers it with a prompt, not a reply.
  const dispose = async () => {
    if (cdp) void cdp.command('Browser.close').catch(() => undefined);
    await Promise.race([electron.exited, pause(3_000)]);
    cdp?.close();
    await stop(electron);
  };
  const crash = async () => {
    await crashProfile(electron, join(root, 'profile'));
    cdp?.close();
  };
  try {
    const target = await waitFor('real Electron renderer target', async () => {
      const targets = await fetch(`http://${HOST}:${cdpPort}/json/list`)
        .then((response) => response.json())
        .catch(() => [] as Array<{ type?: string; url?: string; webSocketDebuggerUrl?: string }>);
      return targets.find(
        (item: { type?: string; url?: string; webSocketDebuggerUrl?: string }) =>
          item.type === 'page' && item.url === harness.rendererUrl && item.webSocketDebuggerUrl,
      )?.webSocketDebuggerUrl as string | undefined;
    });
    const app = await connectApp(target, {
      answerFile,
      output,
      notes,
      cdpPort,
      connected: (page) => {
        cdp = page;
      },
    });
    return { app, notes, stop: dispose, crash };
  } catch (error) {
    await dispose();
    throw new Error(`${error instanceof Error ? error.message : String(error)}\n${output.join('').slice(-4_000)}`);
  }
}

/**
 * The packaged application, unpacked by electron-builder (`dist-electron/linux-unpacked/zplc-ide`), on a private user-data
 * directory. It has no folder dialog hook (the hook is not in its archive), so a project is reached through the recent
 * projects that the user-data directory holds: `recent` lists folders to put there before it starts, the way a person who
 * chose them earlier would have. Native POSIX only, never HIL.
 */
export async function launchPackagedApp(
  executable: string,
  root: string,
  recent: string[] = [],
  /** For the journeys (launchApp): variables added after the test ones are removed, and the Chromium switches of the launch. */
  options: { environment?: Record<string, string>; flags?: string[] } = {},
): Promise<{ app: App; notes: string[]; pid: number; stop(): Promise<void>; crash(): Promise<void>; processes(): number[] }> {
  const notes: string[] = [];
  const profile = join(root, 'profile');
  if (recent.length > 0) {
    mkdirSync(profile, { recursive: true });
    const projects = recent.map((path, index) => ({
      id: createHash('sha256').update(path, 'utf8').digest('hex'),
      path,
      lastOpenedAt: Date.now() - index,
    }));
    writeFileSync(join(profile, 'zplc-recent-projects.v1.json'), JSON.stringify({ schemaVersion: 1, projects }));
  }
  const cdpPort = await freePort();
  const output: string[] = [];
  const env = { ...process.env };
  for (const name of ['ZPLC_NATIVE_SIM_BIN', 'ZPLC_SMOKE_FOLDER_ANSWER_FILE', 'ZPLC_PERSIST_ROOT', 'NODE_ENV']) delete env[name];
  Object.assign(env, options.environment);
  const electron: OwnedProcess = Bun.spawn(
    [executable, '--headless', ...(options.flags ?? ['--disable-gpu']), `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${profile}`],
    { stdout: 'pipe', stderr: 'pipe', env },
  );
  drain(electron, output, 'electron');
  let cdp: Cdp | undefined;
  const stopApp = async () => {
    if (cdp) void cdp.command('Browser.close').catch(() => undefined);
    await Promise.race([electron.exited, pause(3_000)]);
    cdp?.close();
    await stop(electron);
  };
  try {
    const target = await waitFor('packaged file renderer target', async () => {
      const targets = await fetch(`http://${HOST}:${cdpPort}/json/list`)
        .then((response) => response.json())
        .catch(() => [] as Array<{ type?: string; url?: string; webSocketDebuggerUrl?: string }>);
      return targets.find(
        (item: { type?: string; url?: string; webSocketDebuggerUrl?: string }) =>
          item.type === 'page' && item.url?.startsWith('file:') && item.webSocketDebuggerUrl,
      )?.webSocketDebuggerUrl as string | undefined;
    });
    const app = await connectApp(target, {
      answerFile: undefined,
      output,
      notes,
      cdpPort,
      connected: (page) => {
        cdp = page;
      },
      packagedProfile: options.flags ? profile : undefined,
    });
    const crash = async () => {
      await crashProfile(electron, profile);
      cdp?.close();
    };
    return { app, notes, pid: electron.pid, stop: stopApp, crash, processes: () => processesOfProfile(profile) };
  } catch (error) {
    await stopApp();
    throw new Error(`${error instanceof Error ? error.message : String(error)}\n${output.join('').slice(-4_000)}`);
  }
}

/**
 * Stops what used a temporary folder, then removes the folder. Windows keeps the files of a process that has just ended locked for a
 * moment (EBUSY), so the removal is tried again for 3 s; a folder that still stays is told and fails nothing. A process that does not
 * stop is a failure. The tries are made here because Bun 1.3 reads `maxRetries` and `retryDelay` of rmSync and does not use them.
 */
export async function cleanUp(
  stopProcess: () => Promise<void>,
  folder: string,
  { remove = (path: string) => rmSync(path, { recursive: true, force: true }), delayMs = 300 } = {},
): Promise<void> {
  await stopProcess();
  for (let tries = 1; ; tries++) {
    try {
      return remove(folder);
    } catch (error) {
      if (tries > 10) return console.warn(`journeys: ${folder} was not removed: ${error instanceof Error ? error.message : String(error)}`);
      await Bun.sleep(delayMs);
    }
  }
}

/** One Vite server for the whole run; every journey launches its own Electron against it. */
export async function startHarness(
  env: Record<string, string | undefined> = process.env,
): Promise<{ harness: Harness; scratch: string; stop(): Promise<void> }> {
  const executable = journeyExecutable(env);
  if (executable !== undefined) {
    assert(existsSync(executable), `ZPLC_JOURNEY_EXECUTABLE names no file: ${executable}`);
    const scratch = mkdtempSync(join(tmpdir(), 'zplc-journeys-'));
    // the scripted MCP client of journey 5 starts the native runtime itself; the packaged app uses the one in its resources
    const harness = { vitePort: 0, rendererUrl: '', runtime: env.ZPLC_NATIVE_SIM_BIN ?? '', output: [], executable };
    return { harness, scratch, stop: () => cleanUp(async () => undefined, scratch) };
  }
  const runtime = preflight();
  const vitePort = smokeVitePort();
  const scratch = mkdtempSync(join(tmpdir(), 'zplc-journeys-'));
  await assertSmokePortAvailable(vitePort);
  const vite: OwnedProcess = Bun.spawn([process.execPath, 'run', 'vite', '--host', HOST, '--port', String(vitePort), '--strictPort'], {
    cwd: packageRoot,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const output: string[] = [];
  drain(vite, output, 'vite', (text) => {
    for (const line of viteReloads(text)) pageEvents.push({ at: Date.now(), what: `vite: ${line}` });
  });
  const dispose = () => cleanUp(() => stop(vite), scratch);
  try {
    await waitFor('Vite at the owned trusted origin', async () =>
      (await fetch(`http://${HOST}:${vitePort}/`).catch(() => null))?.ok ? true : undefined,
    );
  } catch (error) {
    await dispose();
    throw error;
  }
  return { harness: { vitePort, rendererUrl: trustedDevelopmentRendererUrl(vitePort), runtime, output }, scratch, stop: dispose };
}
