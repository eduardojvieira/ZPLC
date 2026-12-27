import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { commandById } from '../src/commands/registry';
import {
  chordEvent,
  pressMod,
  pressShortcut,
  shortcutName,
  shortcutText,
  selectOption,
  chooseByKeys,
  chooseOption,
  toggleTabFocus,
  deliverKey,
  keyArrival,
  keydownLines,
  lostKeyNote,
  KEY_RECORDER_NAME,
  KEY_RECORDER_SOURCE,
  typeSettle,
  type KeyDump,
  type Keydown,
  type KeyMark,
  type KeyRead,
} from './journeyKeys';

for (const platform of ['linux', 'win32'] as const) {
  test(`on ${platform} Ctrl is the Control modifier (2)`, () => {
    expect(chordEvent(platform, 'Ctrl+A')).toEqual({ key: 'a', code: 'KeyA', keyCode: 65, modifiers: 2 });
    expect(chordEvent(platform, 'Ctrl+Shift+Z').modifiers).toBe(10);
    expect(chordEvent(platform, 'Ctrl+Z').commands).toBeUndefined();
  });
}

test('on darwin Ctrl is the Meta modifier (4) and the editing command goes with the key', () => {
  expect(chordEvent('darwin', 'Ctrl+A')).toEqual({ key: 'a', code: 'KeyA', keyCode: 65, modifiers: 4, commands: ['selectAll'] });
  expect(chordEvent('darwin', 'Ctrl+Z').commands).toEqual(['undo']);
  expect(chordEvent('darwin', 'Ctrl+Shift+Z')).toMatchObject({ modifiers: 12, commands: ['redo'] });
  expect(chordEvent('darwin', 'Ctrl+V').commands).toEqual(['paste']);
  expect(chordEvent('darwin', 'Ctrl+S')).toMatchObject({ modifiers: 4 });
});

test('pressMod on darwin sends one Meta key down and up through the page, and on linux the unchanged chord through press', async () => {
  const sent: unknown[] = [];
  const app = {
    press: async (chord: string) => void sent.push(['press', chord]),
    cdp: {
      command: async (method: string, params: { type: string; modifiers: number }) =>
        void sent.push([method, params.type, params.modifiers]),
    },
  } as never;
  const { pressMod } = await import('./journeyKeys');
  await pressMod(app, 'Ctrl+A', 'darwin');
  await pressMod(app, 'Ctrl+A', 'linux');
  expect(sent).toEqual([
    ['Input.dispatchKeyEvent', 'keyDown', 4],
    ['Input.dispatchKeyEvent', 'keyUp', 4],
    ['press', 'Ctrl+A'],
  ]);
});

test('the journeys of review 4 send select all and save with the modifier of the platform, not with Control', () => {
  const dir = join(import.meta.dir, 'journeys014');
  const found = readdirSync(dir)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .flatMap((file) =>
      readFileSync(join(dir, file), 'utf8')
        .split('\n')
        .map((line, index) => ({ line, where: `${file}:${index + 1}` }))
        .filter(({ line }) => /\.press\(['"]Ctrl\+(?:A|S)['"]\)/.test(line))
        .map(({ line, where }) => `${where}: ${line.trim()}`),
    );
  expect(found).toEqual([]);
});

test('the Stop button is named as the app names it on each platform', () => {
  expect(shortcutName('Stop', 'Shift+F5', 'linux')).toBe('Stop (Shift+F5)');
  expect(shortcutName('Stop', 'Shift+F5', 'win32')).toBe('Stop (Shift+F5)');
  expect(shortcutName('Stop', 'Shift+F5', 'darwin')).toBe('Stop (⇧F5)');
});

test('the shortcut reference shows Mod+S as Ctrl+S, or ⌘S on macOS', () => {
  expect(shortcutText('Mod+S', 'linux')).toBe('Ctrl+S');
  expect(shortcutText('Mod+S', 'win32')).toBe('Ctrl+S');
  expect(shortcutText('Mod+S', 'darwin')).toBe('⌘S');
});

/** A native select; `arrows` says whether the arrow keys move it (linux, win32) or only open its popup (macOS). */
function fakeSelect(labels: string[], arrows: boolean) {
  const events: string[] = [];
  const select = {
    options: labels.map((textContent) => ({ textContent })),
    selectedIndex: 0,
    focus: () => undefined,
    dispatchEvent: (event: { type: string }) => void events.push(event.type),
  };
  const pressed: string[] = [];
  const notes: string[] = [];
  const app = {
    eval: async (expression: string) =>
      new Function('document', 'Event', `return ${expression}`)(
        { querySelector: () => select, activeElement: select },
        class {
          constructor(public type: string) {}
        },
      ),
    until: async (what: string, check: () => Promise<unknown>) => {
      const value = await check();
      if (value === undefined || value === false) throw new Error(`Timed out waiting for ${what}`);
      return value;
    },
    press: async (chord: string) => {
      pressed.push(chord);
      if (arrows) select.selectedIndex += chord === 'ArrowDown' ? 1 : -1;
    },
    note: (text: string) => void notes.push(text),
  };
  return { app, select, events, pressed, notes };
}

for (const platform of ['linux', 'win32'] as const) {
  test(`on ${platform} selectOption walks the select with the arrow keys and sets nothing through the element`, async () => {
    const { app, select, events, pressed } = fakeSelect(['', 'High contrast', 'Dark'], true);
    await selectOption(app as never, '#theme', 'Dark', platform);
    expect(pressed).toEqual(['ArrowDown', 'ArrowDown']);
    expect(select.selectedIndex).toBe(2);
    expect(events).toEqual([]);
  });

  test(`on ${platform} chooseByKeys sends the journey's own keys and says nothing`, async () => {
    const { app, select, events, pressed, notes } = fakeSelect(['', 'a', 'b'], true);
    await chooseByKeys(
      app as never,
      'document.activeElement',
      2,
      async () => {
        await app.press('ArrowDown');
        await app.press('ArrowDown');
      },
      platform,
    );
    expect(pressed).toEqual(['ArrowDown', 'ArrowDown']);
    expect(select.selectedIndex).toBe(2);
    expect(events).toEqual([]);
    expect(notes).toEqual([]);
  });
}

test('on darwin selectOption sets the option through the element without the arrow keys', async () => {
  const { app, select, events, pressed } = fakeSelect(['', 'High contrast', 'Dark'], false);
  await selectOption(app as never, '#theme', 'Dark', 'darwin');
  expect(select.selectedIndex).toBe(2);
  expect(events).toEqual(['input', 'change']);
  expect(pressed).toEqual([]);
});

test('on darwin chooseByKeys sets the option through the element, sends no key and says so once', async () => {
  const { app, select, events, pressed, notes } = fakeSelect(['', 'a', 'b'], false);
  const keys = async () => void (await app.press('ArrowDown'));
  await chooseByKeys(app as never, 'document.activeElement', 2, keys, 'darwin');
  await chooseByKeys(app as never, 'document.activeElement', 1, keys, 'darwin');
  expect(select.selectedIndex).toBe(1);
  expect(events).toEqual(['input', 'change', 'input', 'change']);
  expect(pressed).toEqual([]);
  expect(notes).toEqual(['keyboard choosing of a native select is not measured on macOS']);
});

test('selectOption names the offered options when the label is not among them', async () => {
  const { app } = fakeSelect(['', 'Dark'], false);
  await expect(selectOption(app as never, '#theme', 'Light', 'linux')).rejects.toThrow('#theme offers ["","Dark"], not Light');
});

for (const platform of ['linux', 'win32'] as const) {
  test(`on ${platform} chooseOption fails when the arrow keys do not move the select, with no fallback`, async () => {
    const { app, select, events, pressed } = fakeSelect(['', 'High contrast', 'Dark'], false);
    await expect(chooseOption(app as never, '#theme', 'Dark', platform)).rejects.toThrow();
    expect(pressed).toEqual(['ArrowDown', 'ArrowDown']);
    expect(select.selectedIndex).toBe(0);
    expect(events).toEqual([]);
  });

  test(`on ${platform} chooseOption walks the select with the arrow keys`, async () => {
    const { app, select, pressed, notes } = fakeSelect(['', 'High contrast', 'Dark'], true);
    await chooseOption(app as never, '#theme', 'Dark', platform);
    expect(pressed).toEqual(['ArrowDown', 'ArrowDown']);
    expect(select.selectedIndex).toBe(2);
    expect(notes).toEqual([]);
  });

  test(`on ${platform} toggleTabFocus presses Ctrl+M and pressMod sends the chord unchanged`, async () => {
    const sent: string[] = [];
    const app = { press: async (chord: string) => void sent.push(chord), cdp: { command: async () => sent.push('cdp') } } as never;
    await toggleTabFocus(app, platform);
    await pressMod(app, 'Ctrl+A', platform);
    expect(sent).toEqual(['Ctrl+M', 'Ctrl+A']);
  });
}

test('on darwin chooseOption sets the option, sends no key and notes once that keyboard choosing is not measured', async () => {
  const { app, select, events, pressed, notes } = fakeSelect(['', 'High contrast', 'Dark'], false);
  await chooseOption(app as never, '#theme', 'Dark', 'darwin');
  await chooseOption(app as never, '#theme', 'High contrast', 'darwin');
  expect(select.selectedIndex).toBe(1);
  expect(events).toEqual(['input', 'change', 'input', 'change']);
  expect(pressed).toEqual([]);
  expect(notes).toEqual(['keyboard choosing of a native select is not measured on macOS']);
});

test('chooseOption names the offered options when the label is not among them', async () => {
  const { app } = fakeSelect(['', 'Dark'], true);
  await expect(chooseOption(app as never, '#theme', 'Light', 'linux')).rejects.toThrow('#theme offers ["","Dark"], not Light');
});

test('on darwin Monaco toggles Tab focus with Ctrl+Shift+M', async () => {
  const sent: string[] = [];
  await toggleTabFocus({ press: async (chord: string) => void sent.push(chord) } as never, 'darwin');
  expect(sent).toEqual(['Ctrl+Shift+M']);
});

test(
  'pressShortcut sends the chord the app declares for the platform: Option+Arrow on linux and win32, Control+Minus on ' + 'macOS',
  async () => {
    const sent: unknown[] = [];
    const app = {
      press: async (chord: string) => void sent.push(['press', chord]),
      cdp: {
        command: async (_: string, p: { type: string; key: string; modifiers: number }) => void sent.push([p.type, p.key, p.modifiers]),
      },
    } as never;
    for (const platform of ['linux', 'win32', 'darwin'] as const) {
      await pressShortcut(app, commandById('edit.goBack'), platform);
      await pressShortcut(app, commandById('edit.goForward'), platform);
    }
    expect(sent).toEqual([
      ['press', 'Alt+ArrowLeft'],
      ['press', 'Alt+ArrowRight'],
      ['press', 'Alt+ArrowLeft'],
      ['press', 'Alt+ArrowRight'],
      ['keyDown', '-', 2],
      ['keyUp', '-', 2],
      ['keyDown', '_', 10],
      ['keyUp', '_', 10],
    ]);
  },
);

// The keydown recorder of the journeys: a key the page never received is the harness's and is sent once more; a key the page received
// and ignored stays the product's failure.
describe('a lost key against an ignored one', () => {
  const mark: KeyMark = { document: 'd1', count: 4 };
  const entry = (seq: number, key: string): Keydown => ({
    seq,
    key,
    code: key,
    target: 'input',
    defaultPrevented: false,
    time: 0,
    hasFocus: true,
  });

  test('a key counts as received only when a keydown of it came after the mark, in the same document', () => {
    expect(keyArrival(mark, { document: 'd1', entries: [entry(5, 'Enter')] }, 'Enter')).toBe('received');
    expect(keyArrival(mark, { document: 'd1', entries: [entry(5, 'S')] }, 's')).toBe('received');
    expect(keyArrival(mark, { document: 'd1', entries: [entry(4, 'Enter')] }, 'Enter')).toBe('missing');
    expect(keyArrival(mark, { document: 'd1', entries: [entry(5, 'Tab')] }, 'Enter')).toBe('missing');
    expect(keyArrival(mark, { document: 'd1', entries: [] }, 'Enter')).toBe('missing');
    // the key closed or reloaded the page, or the recorder could not be read: nothing is known
    expect(keyArrival(mark, { document: 'd2', entries: [] }, 'Enter')).toBe('unreadable');
    expect(keyArrival(mark, undefined, 'Enter')).toBe('unreadable');
  });

  const deliver = async (reads: Array<KeyRead | undefined>, withMark: KeyMark | undefined = mark) => {
    const log: string[] = [];
    const arrival = await deliverKey(
      {
        mark: async () => withMark,
        send: async () => void log.push('send'),
        read: async () => reads.shift(),
        note: (text) => void log.push(`note ${text}`),
      },
      'Enter',
      'Enter',
    );
    return { arrival, log };
  };

  test('a received key is never sent again', async () => {
    expect(await deliver([{ document: 'd1', entries: [entry(5, 'Enter')] }])).toEqual({ arrival: 'received', log: ['send'] });
  });

  test('a lost key is sent once more and the run says so', async () => {
    expect(lostKeyNote('Ctrl+S')).toBe('key Ctrl+S never reached the page; sent again');
    const missing = { document: 'd1', entries: [] };
    expect(await deliver([missing, missing])).toEqual({
      arrival: 'missing',
      log: ['send', 'note key Enter never reached the page; sent again', 'send'],
    });
  });

  test('when the recorder cannot be read the key is sent once, as before', async () => {
    expect(await deliver([], undefined)).toEqual({ arrival: 'unreadable', log: ['send'] });
    expect(await deliver([undefined])).toEqual({ arrival: 'unreadable', log: ['send'] });
    expect(await deliver([{ document: 'd2', entries: [] }])).toEqual({ arrival: 'unreadable', log: ['send'] });
  });

  /** Runs the recorder's source against a fake window and returns what it registered. */
  const install = () => {
    const listeners: Array<{ listener: (event: unknown) => void; options: unknown }> = [];
    const timers: Array<() => void> = [];
    const window: Record<string, unknown> = {
      addEventListener: (type: string, listener: (event: unknown) => void, options: unknown) => {
        if (type === 'keydown') listeners.push({ listener, options });
      },
    };
    const document = {
      hasFocus: () => true,
      activeElement: { tagName: 'TEXTAREA', id: '', getAttribute: (name: string) => (name === 'role' ? 'textbox' : null) },
    };
    const run = new Function('window', 'document', 'setTimeout', KEY_RECORDER_SOURCE);
    const setTimeout = (callback: () => void) => void timers.push(callback);
    run(window, document, setTimeout);
    run(window, document, setTimeout); // a second install (the current document and a new one) does nothing
    return { listeners, timers, recorder: window[KEY_RECORDER_NAME] as { dump(): KeyDump; mark(): KeyMark }, window };
  };

  test('the recorder is one passive capture listener that records and never prevents anything', () => {
    const { listeners, timers, recorder, window } = install();
    expect(listeners).toHaveLength(1);
    expect(listeners[0]!.options).toEqual({ capture: true, passive: true });
    expect(Object.keys(window)).toEqual(['addEventListener']); // not enumerable: the product does not see it
    let prevented = false;
    const target = { tagName: 'INPUT', id: 'q', getAttribute: (name: string) => (name === 'data-testid' ? 'palette-input' : null) };
    const event = {
      key: 'Enter',
      code: 'Enter',
      target,
      get defaultPrevented() {
        return prevented;
      },
      preventDefault: () => {
        throw new Error('the recorder prevented a key');
      },
    };
    listeners[0]!.listener(event);
    expect(recorder.dump().entries[0]).toMatchObject({
      seq: 1,
      key: 'Enter',
      code: 'Enter',
      target: 'input[data-testid=palette-input]#q',
      defaultPrevented: null,
      hasFocus: true,
    });
    prevented = true; // the page's own handler, later in the same event
    for (const timer of timers) timer();
    expect(recorder.dump().entries[0]!.defaultPrevented).toBe(true);
    expect(recorder.dump().active).toBe('textarea[role=textbox]');
    expect(recorder.mark().count).toBe(1);
    for (let index = 0; index < 25; index++) listeners[0]!.listener({ ...event, key: `k${index}` });
    expect(recorder.dump().entries.map((item) => item.key)).toEqual(Array.from({ length: 20 }, (_, index) => `k${index + 5}`));
  });

  test('a failure prints the last keydowns and the focused element', () => {
    expect(keydownLines(undefined)).toEqual(['  keydowns: recorder not readable']);
    expect(
      keydownLines({
        active: 'button#editor-tab-x',
        entries: [{ ...entry(3, 'Enter'), time: 1_000, defaultPrevented: true, hasFocus: false, target: 'input' }],
      }),
    ).toEqual(['  active element: button#editor-tab-x', '  keydown 3 Enter (Enter) -> input prevented=true hasFocus=false t=1000']);
  });
});

test('typing waits for the text in a readable field, and one frame elsewhere', async () => {
  const settle = (activeElement: unknown) =>
    new Function('document', 'requestAnimationFrame', 'setTimeout', `return ${typeSettle('2\n5', 50)}`)(
      { activeElement },
      (callback: () => void) => callback(),
      setTimeout,
    ) as Promise<string>;
  const field = (tagName: string, value: string, inMonaco = false) => ({ tagName, value, closest: () => (inMonaco ? {} : null) });
  expect(await settle(field('INPUT', '25'))).toBe('reached');
  expect(await settle(field('TEXTAREA', 'x2\n5'))).toBe('reached');
  expect(await settle(field('INPUT', ''))).toBe('late');
  expect(await settle(field('TEXTAREA', '', true))).toBe('frame'); // Monaco's input area
  expect(await settle(field('BUTTON', ''))).toBe('frame');
  expect(await settle({ tagName: 'DIV', isContentEditable: true, textContent: 'a2\n5', closest: () => null })).toBe('reached');
});
