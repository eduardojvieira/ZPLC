import { describe, expect, spyOn, test } from 'bun:test';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  BLOCKED_LOADS,
  cleanUp,
  closingClick,
  drawWindow,
  journeyExecutable,
  launchApp,
  NotPossible,
  NotRunnablePackaged,
  packagedRefusal,
  startHarness,
  until,
} from './journeyApp';
import { BASELINE } from './ux/capture';
import { failureLine } from './run-journeys';
import { EDITOR_TEXT } from './journeys014/support';

describe('the launcher choice of ZPLC_JOURNEY_EXECUTABLE', () => {
  test('without the switch the journeys use the development host', () => {
    expect(journeyExecutable({})).toBeUndefined();
    expect(journeyExecutable({ ZPLC_JOURNEY_EXECUTABLE: '' })).toBeUndefined();
  });

  test('with the switch the harness starts no Vite and names the packaged executable', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'zplc-journey-executable-'));
    const executable = join(folder, 'zplc');
    writeFileSync(executable, '#!/bin/sh\n');
    chmodSync(executable, 0o755);
    try {
      const { harness, stop } = await startHarness({ ZPLC_JOURNEY_EXECUTABLE: executable, ZPLC_NATIVE_SIM_BIN: executable });
      expect(harness.executable).toBe(executable);
      expect(harness.vitePort).toBe(0);
      await stop();
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  test('a switch that names no file is an error, never a silent development run', async () => {
    await expect(startHarness({ ZPLC_JOURNEY_EXECUTABLE: '/nowhere/zplc', ZPLC_NATIVE_SIM_BIN: '/bin/sh' })).rejects.toThrow(
      'ZPLC_JOURNEY_EXECUTABLE',
    );
  });
});

describe('what a packaged app cannot run is reported, never skipped', () => {
  test('a dev-only test hook in the environment of a launch', async () => {
    const harness = { vitePort: 0, rendererUrl: '', runtime: '/bin/sh', output: [], executable: '/bin/false' };
    const launch = launchApp(harness, mkdtempSync(join(tmpdir(), 'zplc-journey-hook-')), { ZPLC_SMOKE_UPDATE_ANSWER_FILE: '/x' });
    await expect(launch).rejects.toBeInstanceOf(NotRunnablePackaged);
    await expect(launch).rejects.toThrow('not runnable on a packaged app: it needs ZPLC_SMOKE_UPDATE_ANSWER_FILE');
  });

  test('a page script that imports modules from the development server, or raises the DevFaultProbe fault', () => {
    expect(packagedRefusal({ expression: BASELINE })).toContain('/src/store/useShellLayout.ts');
    expect(packagedRefusal({ expression: `window.dispatchEvent(new CustomEvent('zplc:inject-render-fault'))` })).toContain('DevFaultProbe');
    expect(packagedRefusal({ expression: `document.querySelector('h1')` })).toBeUndefined();
    expect(packagedRefusal({ environment: { ZPLC_PERSIST_ROOT: '/tmp/x' } })).toBeUndefined();
  });

  test('a not runnable journey is a NOT POSSIBLE line with its reason', () => {
    const error = new NotRunnablePackaged('it needs ZPLC_SMOKE_FOLDER_ANSWER_FILE, a test hook the packaged app refuses');
    expect(error).toBeInstanceOf(NotPossible);
    expect(failureLine('J', { status: 'not-possible', detail: error.message, notes: [] })).toBe(
      '  NOT POSSIBLE J: not runnable on a packaged app: it needs ZPLC_SMOKE_FOLDER_ANSWER_FILE, a test hook the packaged app refuses',
    );
  });
});

describe('the editor text of journey 5 is read from the page, so it runs on a packaged app', () => {
  // while a program runs a line ends with a live value, another text at every reading, drawn in a span of its own
  let reading = 0;
  const line = (top: number, text: string) => ({
    style: { top: `${top}px`, height: '19px' },
    cloneNode: () => {
      const values = [`Clock.ET=T#${(reading += 10)}ms`];
      return {
        querySelectorAll: () => [{ remove: () => values.pop() }],
        get textContent() {
          return text + values.join('');
        },
      };
    },
  });
  // an editor that scrolls fills its view to the bottom with lines; one that fits leaves room under its last line
  // a folded region leaves Monaco's collapsed-fold marker in the margin of its editor
  const page = (scrolls: boolean, folded = false) => ({
    querySelector: () => ({
      querySelectorAll: () => [line(19, 'END_PROGRAM'), line(0, 'PROGRAM\u00a0Main')],
      querySelector: () => ({ style: { height: scrolls ? '57px' : '400px' } }),
      clientHeight: scrolls ? 38 : 400,
      closest: () => ({ querySelector: () => (folded ? {} : null) }),
    }),
  });
  const read = (document: unknown) => new Function('document', `return ${EDITOR_TEXT};`)(document) as Promise<string>;

  test('needs no module of the development server', () => {
    expect(packagedRefusal({ expression: EDITOR_TEXT })).toBeUndefined();
  });

  test('gives the rendered lines in their order, with plain spaces and without the live values', async () => {
    expect(await read(page(false))).toBe('PROGRAM Main\nEND_PROGRAM');
  });

  test('refuses an editor that scrolls, whose hidden lines are not rendered', async () => {
    await expect(read(page(true))).rejects.toThrow('scrolls');
  });

  test('reads a text whose last line is only partly in view: it is rendered, so nothing is hidden', async () => {
    // macOS, where Monaco draws lines of 21 px (19 px elsewhere): 25 lines under a padding of 8 px end at 533 px in a view of 524 px
    const text = Array.from({ length: 25 }, (_, index) => `line ${index + 1}`);
    const lines = text.map((content, index) => ({ ...line(0, content), style: { top: `${8 + 21 * index}px`, height: '21px' } }));
    const macPage = (contentHeight: number) => ({
      querySelector: () => ({
        querySelectorAll: () => lines,
        querySelector: () => ({ style: { height: `${contentHeight}px` } }),
        clientHeight: 524,
        closest: () => ({ querySelector: () => null }),
      }),
    });
    expect(await read(macPage(533))).toBe(text.join('\n'));
    // the room of a horizontal scrollbar (10 px) is not a line; one line more is a line the editor did not render
    expect(await read(macPage(543))).toContain('line 25');
    await expect(read(macPage(554))).rejects.toThrow('scrolls');
  });

  test('refuses an editor with a folded region, whose folded lines are not rendered', async () => {
    await expect(read(page(false, true))).rejects.toThrow('folded');
  });
});

describe('a reload of the window', () => {
  test('a reload that met net::ERR_NETWORK_CHANGED is started again until the window draws, and the table notes it', async () => {
    // a stubbed page: the first reload loses its modules to a network change, the second one draws the Welcome screen; the old
    // document answers drawn until it is replaced, unless it carries the mark set on it before the reload
    const commands: string[] = [];
    let loads = 0;
    let marked = false;
    const page = {
      errors: [] as string[],
      command: async (method: string) => {
        commands.push(method);
        if (method !== 'Page.reload') return;
        loads++;
        marked = false;
        if (loads === 1) page.errors.push('Failed to load module script: net::ERR_NETWORK_CHANGED http://localhost/src/main.tsx');
      },
    };
    const evaluate = async <T>(expression: string): Promise<T> => {
      if (expression.includes('__zplcReplaced = true')) marked = true;
      return (!marked && loads !== 1) as T;
    };
    const until = async <T>(_description: string, check: () => Promise<T | undefined | false> | T | undefined | false) => {
      for (let poll = 0; poll < 50; poll++) {
        const value = await check();
        if (value !== undefined && value !== false) return value as T;
        await Bun.sleep(1);
      }
      throw new Error('timed out');
    };
    const notes: string[] = [];
    await drawWindow(page, until, evaluate, (line) => notes.push(line), true);
    expect(commands).toEqual(['Page.reload', 'Page.reload']);
    expect(loads).toBe(2);
    expect(notes).toEqual(['the window was loaded again: its load 1 met net::ERR_NETWORK_CHANGED']);
    expect(page.errors).toEqual([]);
  });

  test('a recovered reload filters only the network-change errors it logged itself, and keeps older and unrelated errors', async () => {
    const commands: string[] = [];
    let loads = 0;
    let marked = false;
    const page = {
      errors: ['an old renderer error'] as string[],
      command: async (method: string) => {
        commands.push(method);
        if (method !== 'Page.reload') return;
        loads++;
        marked = false;
        if (loads === 1) page.errors.push('Failed to load module script: net::ERR_NETWORK_CHANGED http://localhost/src/main.tsx');
        if (loads === 2) page.errors.push('some unrelated renderer error');
      },
    };
    const evaluate = async <T>(expression: string): Promise<T> => {
      if (expression.includes('__zplcReplaced = true')) marked = true;
      return (!marked && loads !== 1) as T;
    };
    const until = async <T>(_description: string, check: () => Promise<T | undefined | false> | T | undefined | false) => {
      for (let poll = 0; poll < 50; poll++) {
        const value = await check();
        if (value !== undefined && value !== false) return value as T;
        await Bun.sleep(1);
      }
      throw new Error('timed out');
    };
    const notes: string[] = [];
    await drawWindow(page, until, evaluate, (line) => notes.push(line), true);
    expect(commands).toEqual(['Page.reload', 'Page.reload']);
    expect(loads).toBe(2);
    expect(notes).toEqual(['the window was loaded again: its load 1 met net::ERR_NETWORK_CHANGED']);
    expect(page.errors).toEqual(['an old renderer error', 'some unrelated renderer error']);
  });
});

describe('what a load leaves behind', () => {
  test('the load that drew keeps the network error it logged itself, and only the discarded load loses its own', async () => {
    const late = 'Failed to load resource: net::ERR_NETWORK_CHANGED http://localhost/late.json';
    let loads = 0;
    const page = {
      errors: ['an old renderer error'],
      command: async () =>
        void page.errors.push(
          ++loads === 1 ? 'Failed to load module script: net::ERR_NETWORK_CHANGED http://localhost/src/main.tsx' : late,
        ),
    };
    const evaluate = async <T>(): Promise<T> => (loads > 1) as T;
    const until = async <T>(_description: string, check: () => Promise<T | undefined | false> | T | undefined | false) =>
      (await check()) as T;
    await drawWindow(page, until, evaluate, () => undefined, true);
    expect(loads).toBe(2);
    expect(page.errors).toEqual(['an old renderer error', late]);
  });

  test('a window has drawn only when it is the new one, with its preload bridge and the Welcome heading', async () => {
    type FakeWindow = { __zplcReplaced?: boolean; electronAPI?: { isElectron: boolean } };
    const bridge = { isElectron: true };
    const old: FakeWindow = { electronAPI: bridge };
    // what each look finds: the old document, a new one without its bridge, one with another heading, and the Welcome screen
    const states: Array<{ window: FakeWindow; heading: string }> = [
      { window: old, heading: 'ZPLC' },
      { window: {}, heading: 'ZPLC' },
      { window: { electronAPI: bridge }, heading: 'Blinky' },
      { window: { electronAPI: bridge }, heading: 'ZPLC' },
    ];
    let looks = 0;
    const evaluate = async <T>(expression: string): Promise<T> => {
      const { window, heading } = states[looks]!;
      const document = { querySelector: () => ({ textContent: heading }) };
      return new Function('window', 'document', `return ${expression};`)(window, document) as T;
    };
    const until = async <T>(_description: string, check: () => Promise<T | undefined | false> | T | undefined | false) => {
      for (; looks < states.length; looks++) {
        const value = await check();
        if (value !== undefined && value !== false) return value as T;
      }
      throw new Error('timed out');
    };
    await drawWindow({ errors: [], command: async () => undefined }, until, evaluate, () => undefined, true);
    expect(old.__zplcReplaced).toBe(true);
    expect(looks).toBe(3);
  });

  test('a second load that is slow to draw is waited for, not blamed for the network change of the first', async () => {
    let loads = 0;
    let looks = 0;
    const page = {
      errors: [] as string[],
      command: async () => {
        looks = 0;
        if (++loads === 1) page.errors.push('Failed to load module script: net::ERR_NETWORK_CHANGED http://localhost/src/main.tsx');
      },
    };
    const evaluate = async <T>(expression: string): Promise<T> => {
      if (expression.includes('__zplcReplaced = true')) return undefined as T;
      return (loads > 1 && ++looks > 1) as T;
    };
    const until = async <T>(_description: string, check: () => Promise<T | undefined | false> | T | undefined | false) => {
      for (let poll = 0; poll < 10; poll++) {
        const value = await check();
        if (value !== undefined && value !== false) return value as T;
      }
      throw new Error('timed out');
    };
    const notes: string[] = [];
    await drawWindow(page, until, evaluate, (line) => notes.push(line), true);
    expect(loads).toBe(2);
    expect(notes).toEqual(['the window was loaded again: its load 1 met net::ERR_NETWORK_CHANGED']);
    expect(page.errors).toEqual([]);
  });

  test('a window that drew at its first load keeps the network error it logged: nothing was retried', async () => {
    const late = 'Failed to load resource: net::ERR_NETWORK_CHANGED http://localhost/late.json';
    const page = { errors: [] as string[], command: async () => void page.errors.push(late) };
    const evaluate = async <T>(): Promise<T> => true as T;
    const until = async <T>(_description: string, check: () => Promise<T | undefined | false> | T | undefined | false) =>
      (await check()) as T;
    await drawWindow(page, until, evaluate, () => undefined, true);
    expect(page.errors).toEqual([late]);
  });

  test('the blocked loads a document recorded outlive the reload that replaces it', () => {
    const stored = new Map<string, string>();
    const sessionStorage = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
    };
    type Listener = (event: { blockedURI: string }) => void;
    // each load is a new window and a new document; only the session storage outlives it
    const load = () => {
      const listeners: Listener[] = [];
      const window = {};
      const document = { addEventListener: (_type: string, listener: Listener) => void listeners.push(listener) };
      new Function('window', 'document', 'sessionStorage', BLOCKED_LOADS.install)(window, document, sessionStorage);
      return {
        block: (blockedURI: string) => listeners.forEach((listener) => listener({ blockedURI })),
        read: () => new Function('window', 'sessionStorage', `return ${BLOCKED_LOADS.read};`)(window, sessionStorage) as string[],
      };
    };
    const first = load();
    expect(first.read()).toEqual([]);
    first.block('https://remote.example/a.js');
    const second = load();
    second.block('https://remote.example/b.js');
    expect(second.read()).toEqual(['https://remote.example/a.js', 'https://remote.example/b.js']);
  });
});

describe('a reload before a recent project is clicked', () => {
  test('an evaluate that meets the navigation of the reload is asked again, never the reason a wait gives up', async () => {
    // the first look at the window lands while the old document goes away; the next one sees the Welcome screen drawn
    let looks = 0;
    const page = { errors: [] as string[], command: async () => undefined };
    const evaluate = async <T>(expression: string): Promise<T> => {
      if (expression.includes('__zplcReplaced = true')) return undefined as T;
      if (++looks === 1) throw new Error('Runtime.evaluate: Inspected target navigated or closed');
      return true as T;
    };
    // a wait that gives up at the first error, so the tolerance must be drawWindow's own
    const until = async <T>(_description: string, check: () => Promise<T | undefined | false> | T | undefined | false) => {
      for (let poll = 0; poll < 5; poll++) {
        const value = await check();
        if (value !== undefined && value !== false) return value as T;
      }
      throw new Error('timed out');
    };
    await drawWindow(page, until, evaluate, () => undefined, true);
    expect(looks).toBe(2);
  });
});

describe('the reason a wait gives up', () => {
  test('an error is forgotten once a later look answers without throwing', async () => {
    let looks = 0;
    const failure = await until(
      'a thing',
      () => {
        if (++looks === 1) throw new Error('Inspected target navigated or closed');
        return undefined;
      },
      100,
    ).catch((error: Error) => error.message);
    expect(looks).toBeGreaterThan(1);
    expect(failure).toBe('Timed out waiting for a thing');
  });

  test('the error of the last look is shown', async () => {
    let looks = 0;
    const failure = await until(
      'a thing',
      () => {
        if (++looks === 1) return undefined;
        throw new Error('the renderer is gone');
      },
      100,
    ).catch((error: Error) => error.message);
    expect(failure).toBe('Timed out waiting for a thing: the renderer is gone');
  });
});

describe('the clean-up after a journey', () => {
  const busy = () => Object.assign(new Error('EBUSY: resource busy or locked, rm'), { code: 'EBUSY' });
  const warnings = async (work: () => Promise<void>) => {
    const warn = spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      await work();
      return warn.mock.calls.map(([line]) => String(line));
    } finally {
      warn.mockRestore();
    }
  };

  test('waits for a folder that Windows keeps locked for a moment, and says nothing', async () => {
    let tries = 0;
    const remove = () => {
      if (++tries < 3) throw busy();
    };
    expect(await warnings(() => cleanUp(async () => undefined, '/tmp/journey-x', { remove, delayMs: 1 }))).toEqual([]);
    expect(tries).toBe(3);
  });

  test('a folder that cannot be removed is told with its path and does not fail the run', async () => {
    const remove = () => {
      throw busy();
    };
    const said = await warnings(() => cleanUp(async () => undefined, '/tmp/journey-x', { remove, delayMs: 1 }));
    expect(said).toEqual([expect.stringContaining('/tmp/journey-x was not removed: EBUSY')]);
  });

  test('an application that did not close still fails, whatever becomes of its folder', async () => {
    const removed: string[] = [];
    const stop = async () => {
      throw new Error('process 7 is still running 5 s after SIGKILL');
    };
    await expect(cleanUp(stop, '/tmp/journey-x', { remove: (path) => void removed.push(path), delayMs: 1 })).rejects.toThrow(
      'still running',
    );
    expect(removed).toEqual([]);
  });
});

describe('the click that closes the window', () => {
  test('the window may be gone before its answer: that is not a failure', async () => {
    await closingClick(Promise.reject(new Error('CDP WebSocket closed')));
    await closingClick(Promise.reject(new Error('CDP Input.dispatchMouseEvent: the WebSocket is closed')));
    await closingClick(Promise.resolve());
  });

  test('a button that cannot be clicked still is one', async () => {
    const never = Promise.reject(new Error('Stop feeding the board to be clickable did not happen in 20 s'));
    await expect(closingClick(never)).rejects.toThrow('to be clickable');
  });
});
