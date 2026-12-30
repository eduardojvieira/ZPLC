import { afterEach, describe, expect, it } from 'bun:test';
import { useEffect } from 'react';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { DEFAULT_SHELL_STATE, SHELL_STATE_KEY, parseShellState, useShellLayout } = await import('../store/useShellLayout');
const { applyLessonLayout, useLearnLayout } = await import('../store/useLearnLayout');
const { reveal } = await import('./reveal');
const { WorkbenchShell } = await import('./WorkbenchShell');
const { useSidebarWidths } = await import('./useSidebarWidths');
const { useLearnUi } = await import('../learn/learnUi');
const { useIDEStore } = await import('../store/useIDEStore');
const { resetLayoutSizes, SIDEBAR_WIDTHS_KEY } = await import('../utils/layoutStorage');
const { LESSON_INDEX } = await import('../generated/lessonIndex');

const FRESH_LAYOUT = {
  ...DEFAULT_SHELL_STATE,
  maximised: false,
  restoreTo: null,
  lessonHidPrimary: false,
  wide: null,
  secondaryInPrimary: false,
  lessonShown: false,
  guideAway: false,
};
const StubEditor = () => <div data-testid="stub-editor" />;
const StubConsole = () => <div data-testid="stub-console" />;

afterEach(() => {
  useShellLayout.setState(FRESH_LAYOUT);
});

/** Gives the group and panels real pixel sizes (the group `groupWidth` wide, changeable) and a ResizeObserver the test flushes by hand. */
function installLayoutMocks() {
  let groupWidth = 1366;
  const originalRect = HTMLElement.prototype.getBoundingClientRect;
  const ownRect = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getBoundingClientRect');
  const originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
  const originalOffsetHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
  const originalRO = globalThis.ResizeObserver;

  // The panels and the separators of a group stand one after another, so that the library finds the panels of a separator.
  const order = (element: Element) => [...(element.parentElement?.children ?? [])].indexOf(element);
  const before = (element: Element) =>
    [...(element.parentElement?.children ?? [])]
      .slice(0, order(element))
      .reduce((left, sibling) => left + sibling.getBoundingClientRect().width, 0);
  /** What the two separators of the sidebars, 4 px each (index.css), leave for the panels. */
  const room = () => Math.max(0, groupWidth - 8);
  // Give the group and panels real pixel dimensions so react-resizable-panels computes pixel sizes on mount.
  HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect() {
    if (this.getAttribute('data-group') !== null) {
      const box = { x: 0, y: 0, top: 0, left: 0, bottom: 768, right: groupWidth, width: groupWidth, height: 768 };
      return { ...box, toJSON: () => ({}) } as DOMRect;
    }
    if (this.getAttribute('data-panel') !== null) {
      const raw = this.style.flexGrow;
      const basis = this.style.flexBasis;
      const width =
        raw === '0'
          ? 0
          : raw !== ''
            ? raw === '1'
              ? Math.round(room() / 3)
              : Math.round((Number.parseFloat(raw) / 100) * room())
            : basis.endsWith('px')
              ? Math.round(Number.parseFloat(basis))
              : 0;
      return new DOMRect(before(this), order(this), width, 768);
    }
    if (this.getAttribute('data-separator') !== null)
      return new DOMRect(before(this), order(this), this.getAttribute('aria-orientation') === 'vertical' ? 4 : 0, 768);
    return originalRect.call(this);
  };
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get() {
      return Math.round(this.getBoundingClientRect().width);
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get() {
      return Math.round(this.getBoundingClientRect().height);
    },
  });
  // the library orders the panels and the separators of a group by these
  const originalOffsets = (['offsetLeft', 'offsetTop'] as const).map(
    (name) => [name, Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)] as const,
  );
  for (const [name] of originalOffsets)
    Object.defineProperty(HTMLElement.prototype, name, {
      configurable: true,
      get() {
        const { x, y } = this.getBoundingClientRect();
        return Math.round(name === 'offsetLeft' ? x : y);
      },
    });
  const observed: Array<{ callback: ResizeObserverCallback; targets: Element[]; observer: ResizeObserver }> = [];
  const flushResizeObservers = () => {
    for (const entry of observed) {
      const records = entry.targets.map((target) => {
        const rect = target.getBoundingClientRect();
        return {
          target,
          contentRect: rect as DOMRectReadOnly,
          borderBoxSize: [{ inlineSize: rect.width, blockSize: rect.height }],
          contentBoxSize: [{ inlineSize: rect.width, blockSize: rect.height }],
          devicePixelContentBoxSize: [{ inlineSize: rect.width, blockSize: rect.height }],
        };
      });
      if (records.length > 0) entry.callback(records, entry.observer);
    }
  };
  const originalWindowRO = window.ResizeObserver;
  const MockResizeObserver = class MockResizeObserver {
    private entry: { callback: ResizeObserverCallback; targets: Element[]; observer: ResizeObserver };
    constructor(callback: ResizeObserverCallback) {
      this.entry = { callback, targets: [], observer: this as unknown as ResizeObserver };
      observed.push(this.entry);
    }
    observe(target: Element) {
      this.entry.targets.push(target);
    }
    unobserve(target: Element) {
      this.entry.targets = this.entry.targets.filter((item) => item !== target);
    }
    disconnect() {
      this.entry.targets = [];
    }
  };
  globalThis.ResizeObserver = MockResizeObserver;
  window.ResizeObserver = MockResizeObserver;
  // In a browser, layout and ResizeObserver can deliver the initial panel size before the effect of useSidebarWidths runs.
  function BrowserLayoutFlush() {
    useEffect(() => {
      flushResizeObservers();
    }, []);
    return null;
  }

  return {
    flushResizeObservers,
    BrowserLayoutFlush,
    setGroupWidth: (width: number) => {
      groupWidth = width;
    },
    restore: () => {
      // inherited before: a copy left here would hide what a later file of the same process puts on Element.prototype
      if (ownRect) Object.defineProperty(HTMLElement.prototype, 'getBoundingClientRect', ownRect);
      else Reflect.deleteProperty(HTMLElement.prototype, 'getBoundingClientRect');
      if (originalOffsetWidth) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', originalOffsetWidth);
      if (originalOffsetHeight) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', originalOffsetHeight);
      for (const [name, original] of originalOffsets) if (original) Object.defineProperty(HTMLElement.prototype, name, original);
      globalThis.ResizeObserver = originalRO;
      window.ResizeObserver = originalWindowRO;
    },
  };
}

describe('WorkbenchShell initial sidebar state (UX-023)', () => {
  it('keeps the secondary sidebar collapsed on mount until it is asked for', async () => {
    const { BrowserLayoutFlush, restore } = installLayoutMocks();
    const seenVisible: boolean[] = [];
    const unsubscribe = useShellLayout.subscribe((state) => {
      seenVisible.push(state.secondaryVisible);
    });

    try {
      useShellLayout.setState({ ...DEFAULT_SHELL_STATE, secondaryVisible: false, maximised: false, restoreTo: null });
      seenVisible.length = 0;

      dom.render(
        <>
          <BrowserLayoutFlush />
          <WorkbenchShell EditorArea={StubEditor} Console={StubConsole} debugController={{} as never} />
        </>,
      );
      await dom.settle();

      const secondaryPanel = document.getElementById('secondary');
      expect(secondaryPanel).toBeTruthy();
      expect(seenVisible).not.toContain(true);
      expect(useShellLayout.getState().secondaryVisible).toBe(false);
      expect(dom.screen.queryByRole('complementary', { name: dom.t('shell.secondary.label') })).toBeNull();
      expect(secondaryPanel?.style.flexGrow).toBe('0');

      // Asking for the secondary sidebar opens it.
      await dom.act(async () => useShellLayout.getState().setSecondaryVisible(true));
      expect(useShellLayout.getState().secondaryVisible).toBe(true);
      expect(dom.screen.getByRole('complementary', { name: dom.t('shell.secondary.label') })).toBeTruthy();
    } finally {
      unsubscribe();
      restore();
    }
  });
});

describe('WorkbenchShell secondary sidebar against a transient zero-size layout', () => {
  const mount = async (mocks: ReturnType<typeof installLayoutMocks>) => {
    useShellLayout.setState({ ...DEFAULT_SHELL_STATE, secondaryVisible: false, maximised: false, restoreTo: null });
    dom.render(
      <>
        <mocks.BrowserLayoutFlush />
        <WorkbenchShell EditorArea={StubEditor} Console={StubConsole} debugController={{} as never} />
      </>,
    );
    await dom.settle();
  };

  it('keeps the sidebar the person asked for when the group reports no width while it opens', async () => {
    const mocks = installLayoutMocks();
    try {
      await mount(mocks);
      mocks.setGroupWidth(0); // a window that is hidden, minimised or not laid out yet
      await dom.act(async () => useShellLayout.getState().setSecondaryVisible(true));
      await dom.act(async () => mocks.flushResizeObservers());
      await dom.settle();
      expect(useShellLayout.getState().secondaryVisible).toBe(true);
      mocks.setGroupWidth(1366);
      await dom.act(async () => mocks.flushResizeObservers());
      await dom.settle();
      expect(useShellLayout.getState().secondaryVisible).toBe(true);
      expect(document.getElementById('secondary')!.getBoundingClientRect().width).toBeGreaterThan(0);
    } finally {
      mocks.restore();
    }
  });

  it('keeps the sidebar when the whole shell was mounted without a width and is laid out afterwards', async () => {
    const mocks = installLayoutMocks();
    try {
      mocks.setGroupWidth(0);
      await mount(mocks);
      await dom.act(async () => useShellLayout.getState().setSecondaryVisible(true));
      await dom.act(async () => mocks.flushResizeObservers());
      mocks.setGroupWidth(1366);
      await dom.act(async () => mocks.flushResizeObservers());
      await dom.settle();
      expect(useShellLayout.getState().secondaryVisible).toBe(true);
      expect(document.getElementById('secondary')!.getBoundingClientRect().width).toBeGreaterThan(0);
    } finally {
      mocks.restore();
    }
  });

  it('a sidebar keeps its width in pixels when the window grows and shrinks', async () => {
    const mocks = installLayoutMocks();
    const width = () => document.getElementById('primary')!.getBoundingClientRect().width;
    const resize = async (to: number) => {
      mocks.setGroupWidth(to);
      await dom.act(async () => mocks.flushResizeObservers());
      await dom.settle();
    };
    try {
      await mount(mocks);
      await resize(1366);
      const before = width();
      expect(before).toBeGreaterThan(200);
      await resize(1900);
      expect(Math.abs(width() - before)).toBeLessThan(3);
      await resize(1366);
      expect(Math.abs(width() - before)).toBeLessThan(3);
    } finally {
      mocks.restore();
    }
  });

  it('still follows a drag of the separator that opens a closed sidebar', async () => {
    const mocks = installLayoutMocks();
    try {
      await mount(mocks);
      await dom.act(async () => mocks.flushResizeObservers());
      expect(useShellLayout.getState().secondaryVisible).toBe(false);
      (document.getElementById('secondary') as HTMLElement).style.flexGrow = '16';
      await dom.act(async () => mocks.flushResizeObservers());
      await dom.settle();
      expect(useShellLayout.getState().secondaryVisible).toBe(true);
    } finally {
      mocks.restore();
    }
  });

  it('still follows a drag of the separator to zero', async () => {
    const mocks = installLayoutMocks();
    try {
      await mount(mocks);
      await dom.act(async () => useShellLayout.getState().setSecondaryVisible(true));
      await dom.settle();
      expect(useShellLayout.getState().secondaryVisible).toBe(true);
      mocks.setGroupWidth(1366);
      // the person drags the sidebar closed: the panel collapses with the group laid out
      const panel = document.getElementById('secondary') as HTMLElement;
      panel.style.flexGrow = '0';
      await dom.act(async () => mocks.flushResizeObservers());
      await dom.settle();
      expect(useShellLayout.getState().secondaryVisible).toBe(false);
    } finally {
      mocks.restore();
    }
  });
});

/**
 * A stand-in for the panel handle as react-resizable-panels 4.21 behaves: expand() reopens at the remembered size, else at minSize.
 * `forget()` is what the library does when the panel registers again (its `defaultSize` prop changes with the visibility flag): the
 * remembered size is dropped, so the next expand() gives minSize (UXV F-076, seen in Electron at 1440x900).
 */
function fakePanel(minSize: number) {
  let size = 0;
  let remembered: number | undefined;
  let dragged: () => void = () => undefined;
  const calls: string[] = [];
  return {
    calls,
    get size() {
      return size;
    },
    forget: () => {
      remembered = undefined;
    },
    getSize: () => ({ inPixels: size, asPercentage: 0 }),
    isCollapsed: () => size === 0,
    collapse: () => {
      remembered = size;
      size = 0;
      calls.push('collapse');
    },
    expand: () => {
      size = remembered ?? minSize;
      calls.push('expand');
    },
    resize: (to: string) => {
      size = Number.parseFloat(to);
      calls.push(`resize ${to}`);
    },
    onDragged: (listener: () => void) => {
      dragged = listener;
    },
    /** The person drags the separator to a width. */
    drag: (to: string) => {
      size = Number.parseFloat(to);
      dragged();
    },
  };
}

function Collapsible({ panel, visible }: { panel: ReturnType<typeof fakePanel>; visible: boolean }) {
  const { moved } = useSidebarWidths(panel as never, visible, null, false);
  useEffect(() => panel.onDragged(() => moved('primary')), [panel, moved]);
  return null;
}

describe('WorkbenchShell sidebar widths', () => {
  afterEach(() => resetLayoutSizes());
  it('opens a sidebar that started closed at 280 px, not at its 200 px minimum, and a reopen restores the remembered width', async () => {
    const panel = fakePanel(200);
    const view = dom.render(<Collapsible panel={panel} visible={false} />);
    await dom.settle();
    expect(panel.size).toBe(0);

    view.rerender(<Collapsible panel={panel} visible />);
    await dom.settle();
    expect(panel.size).toBe(280);

    panel.drag('340px');
    await dom.settle();
    view.rerender(<Collapsible panel={panel} visible={false} />);
    await dom.settle();
    expect(panel.size).toBe(0);
    view.rerender(<Collapsible panel={panel} visible />);
    await dom.settle();
    expect(panel.size).toBe(340);
  });

  it('UXV F-076 shows a hidden sidebar again at 280 px, not at its 200 px minimum, when the library forgot its width', async () => {
    const panel = fakePanel(200);
    const view = dom.render(<Collapsible panel={panel} visible />);
    await dom.settle();
    expect(panel.size).toBe(280);
    view.rerender(<Collapsible panel={panel} visible={false} />);
    await dom.settle();
    panel.forget();
    view.rerender(<Collapsible panel={panel} visible />);
    await dom.settle();
    expect(panel.size).toBe(280);
  });

  it('UXV F-076 keeps the width the person gave it across a hide and a show when the library forgot it', async () => {
    const panel = fakePanel(200);
    const view = dom.render(<Collapsible panel={panel} visible />);
    await dom.settle();
    panel.drag('360px');
    await dom.settle();
    view.rerender(<Collapsible panel={panel} visible={false} />);
    await dom.settle();
    panel.forget();
    view.rerender(<Collapsible panel={panel} visible />);
    await dom.settle();
    expect(panel.size).toBe(360);
  });

  it('UX-023 a sidebar hidden because the window changed its width comes back as wide as it was, not scaled with the window', async () => {
    const panel = fakePanel(200);
    const view = dom.render(<Collapsible panel={panel} visible />);
    await dom.settle();
    panel.resize('373px'); // the group is wider already, and the library has not kept the width of the panel yet
    view.rerender(<Collapsible panel={panel} visible={false} />);
    await dom.settle();
    view.rerender(<Collapsible panel={panel} visible />);
    await dom.settle();
    expect(panel.size).toBe(280);
  });

  it('SHL-015 Reset layout also forgets the width of a hidden sidebar: it is shown again at 280 px', async () => {
    const panel = fakePanel(200);
    const view = dom.render(<Collapsible panel={panel} visible />);
    await dom.settle();
    panel.drag('360px');
    await dom.settle();
    view.rerender(<Collapsible panel={panel} visible={false} />);
    await dom.settle();
    await dom.act(async () => resetLayoutSizes(() => undefined));
    view.rerender(<Collapsible panel={panel} visible />);
    await dom.settle();
    expect(panel.size).toBe(280);
  });
});

describe('WorkbenchShell sidebar widths the person chose (UX-017, UX-023)', () => {
  const widthOf = (id: 'primary' | 'secondary') => Math.round(document.getElementById(id)!.getBoundingClientRect().width);
  const widths = () => [widthOf('primary'), widthOf('secondary')];
  /** Runs `work` with the layout mocks in a window `at` pixels wide; the rail takes no room in them. */
  type Mocks = ReturnType<typeof installLayoutMocks>;
  const inWindow = async (at: number, work: (to: (width: number) => Promise<void>, mocks: Mocks) => Promise<void>) => {
    const before = window.innerWidth;
    const mocks = installLayoutMocks();
    /** A window that changed its width: the layout first, then what the shell does about it, a frame later. */
    const to = async (width: number) => {
      await dom.act(async () => {
        mocks.setGroupWidth(width);
        window.innerWidth = width;
        window.dispatchEvent(new window.Event('resize'));
        mocks.flushResizeObservers();
      });
      for (let frame = 0; frame < 3; frame++) {
        await dom.act(async () => new Promise((done) => requestAnimationFrame(() => done(undefined))));
        await dom.act(async () => mocks.flushResizeObservers());
      }
      await dom.settle();
    };
    try {
      useShellLayout.setState({ ...FRESH_LAYOUT, secondaryVisible: true });
      mocks.setGroupWidth(at);
      window.innerWidth = at;
      const view = open(mocks);
      await to(at);
      await work(to, mocks);
      view.unmount();
    } finally {
      mocks.restore();
      window.innerWidth = before;
      resetLayoutSizes();
    }
  };
  const open = (mocks: Pick<ReturnType<typeof installLayoutMocks>, 'BrowserLayoutFlush'>) =>
    dom.render(
      <>
        <mocks.BrowserLayoutFlush />
        <WorkbenchShell EditorArea={StubEditor} Console={StubConsole} debugController={{} as never} />
      </>,
    );
  /** The person moves a separator with the arrow keys, 5 % of the group at a time, or 10 % with Shift. */
  const press = async (id: string, key: string, times = 1, shiftKey = false) => {
    for (let time = 0; time < times; time++)
      await dom.act(async () => dom.fireEvent.keyDown(document.getElementById(id)!, { key, shiftKey }));
    await dom.settle();
  };

  it('UX-023 both sidebars, wide by choice, come back so after a visit to the small one, where the primary keeps its own', async () => {
    await inWindow(1366, async (to) => {
      await press('primary-separator', 'ArrowRight', 2);
      await press('secondary-separator', 'ArrowLeft', 2);
      const [primary, secondary] = widths();
      expect([primary! > 400, secondary! > 400]).toEqual([true, true]);
      await to(1024);
      expect(widths()).toEqual([primary!, 0]);
      await to(1366);
      expect(widths()).toEqual([primary!, secondary!]);
    });
  });

  it('UX-017 sidebars that a narrower window squeezes, with both still shown, get their widths back when it widens', async () => {
    await inWindow(1366, async (to) => {
      await press('primary-separator', 'ArrowRight', 2);
      await press('secondary-separator', 'ArrowLeft', 2);
      const chosen = widths();
      await to(1130);
      expect(widthOf('primary') + widthOf('secondary')).toBeLessThan(chosen[0]! + chosen[1]!);
      // one that hides makes room for the other, in a window that does not change
      for (const [hidden, left] of [
        ['Primary', [0, chosen[1]!]],
        ['Secondary', [chosen[0]!, 0]],
      ] as const) {
        await dom.act(async () => useShellLayout.getState()[`toggle${hidden}`]());
        await dom.settle();
        expect(widths()).toEqual([...left]);
        await dom.act(async () => useShellLayout.getState()[`toggle${hidden}`]());
        await dom.settle();
      }
      await to(1366);
      expect(widths()).toEqual(chosen);
    });
  });

  it('UX-017 a window width gives the same sidebars whatever the path to it, and the secondary one always gives way', async () => {
    await inWindow(1366, async (to) => {
      await press('primary-separator', 'ArrowRight', 2);
      await press('secondary-separator', 'ArrowLeft', 2);
      const [primary, secondary] = widths() as [number, number];
      const seen = new Map<number, string>();
      for (const width of [1130, 1131, 1130, 1200, 1110, 1131, 1200, 1366, 1110, 1130]) {
        await to(width);
        const now = widths();
        expect([width, now[0]]).toEqual([width, primary]);
        expect(now[1]!).toBeLessThanOrEqual(secondary);
        expect([width, seen.get(width) ?? String(now)]).toEqual([width, String(now)]);
        seen.set(width, String(now));
      }
    });
  });

  it('UX-017 the next change of the window settles a primary sidebar that gave way to the one the person moved', async () => {
    save('{"primary":440,"secondary":370}');
    await inWindow(1130, async (to) => {
      expect(widths()).toEqual([440, 314]);
      await press('secondary-separator', 'ArrowLeft');
      expect(widthOf('primary')).toBeLessThan(440);
      await to(1131);
      expect(widths()).toEqual([440, 315]);
      await to(1129);
      expect(widths()).toEqual([440, 313]);
    });
  });

  it('UX-017 a sidebar that gives way to the one the person moves keeps the width that was chosen for it', async () => {
    await inWindow(1366, async (to) => {
      await press('secondary-separator', 'ArrowLeft', 2);
      const chosen = widthOf('secondary');
      await to(1110);
      await press('primary-separator', 'ArrowRight', 3);
      expect(widthOf('secondary')).toBeLessThan(chosen);
      await to(1600);
      expect(widthOf('secondary')).toBe(chosen);
    });
  });

  /** The sidebars in the frame in which the window changes its width: the frame after it does not come. */
  const firstFrameAt = async (width: number, mocks: Mocks) => {
    const nextFrame = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = () => 0;
    try {
      await dom.act(async () => {
        mocks.setGroupWidth(width);
        mocks.flushResizeObservers();
      });
      return widths();
    } finally {
      globalThis.requestAnimationFrame = nextFrame;
    }
  };
  const saved = () => JSON.parse(localStorage.getItem(SIDEBAR_WIDTHS_KEY) ?? 'null') as Record<string, number> | null;
  const save = (widths: string) => localStorage.setItem(SIDEBAR_WIDTHS_KEY, widths);

  it('UX-017 widths that do not fit together settle: every return to a window width shows the same, and they stay chosen', async () => {
    save('{"primary":520,"secondary":520}');
    await inWindow(1366, async (to) => {
      const first = widths();
      for (const width of [1367, 1130, 1024, 1900]) {
        await to(width);
        await to(1366);
        expect([width, widths()]).toEqual([width, first]);
      }
      await to(1900);
      expect(widths()).toEqual([520, 520]);
      expect(saved()).toEqual({ primary: 520, secondary: 520 });
    });
  });

  it.each([
    ['primary-separator', 'ArrowLeft', 'secondary'],
    ['secondary-separator', 'ArrowRight', 'primary'],
  ] as const)('UX-017 a key on the %s in a window that squeezes changes one chosen width', async (separator, key, other) => {
    save('{"primary":420,"secondary":410}');
    await inWindow(1366, async (to) => {
      await to(1130);
      await press(separator, key);
      expect(saved()![other]).toBe(other === 'primary' ? 420 : 410);
      await to(1600);
      expect(widthOf(other)).toBe(other === 'primary' ? 420 : 410);
    });
  });

  it('UX-017 the first drag after a restart keeps the saved width of the other sidebar, shown or hidden', async () => {
    for (const hidden of [false, true]) {
      save('{"primary":300,"secondary":410}');
      await inWindow(1366, async () => {
        if (hidden) await dom.act(async () => useShellLayout.getState().toggleSecondary());
        await press('primary-separator', 'ArrowRight');
        expect([hidden, saved()]).toEqual([hidden, { primary: widthOf('primary'), secondary: 410 }]);
        if (hidden) await dom.act(async () => useShellLayout.getState().toggleSecondary());
        await dom.settle();
        expect([hidden, widthOf('secondary')]).toEqual([hidden, 410]);
      });
    }
  });

  it('UX-017 absurd saved widths open the shell with usable sidebars', async () => {
    for (const [entry, expected] of [
      ['{"primary":-50,"secondary":1e300}', [200, 520]],
      ['{"primary":0,"secondary":280.4}', [280, 280]],
      ['{"primary":440,"secondary":null}', [280, 280]],
      ['[]', [280, 280]],
      ['{"primary":NaN}', [280, 280]],
    ] as const) {
      save(entry);
      await inWindow(1366, async () => expect([entry, widths()]).toEqual([entry, [...expected]]));
    }
  });

  it('UX-017 a sidebar closed with Home on its separator opens again at the width from before', async () => {
    save('{"primary":420}');
    await inWindow(1366, async (_, mocks) => {
      await press('primary-separator', 'Home');
      await dom.act(async () => mocks.flushResizeObservers());
      await dom.settle();
      expect([widthOf('primary'), useShellLayout.getState().primaryVisible]).toEqual([0, false]);
      await dom.act(async () => useShellLayout.getState().togglePrimary());
      await dom.settle();
      expect(widthOf('primary')).toBe(420);
    });
  });

  // that the library gives the default width then needs its hit test, so it is seen in the window (journey 45)
  it('UX-017 the width that a double click on a separator leaves is chosen, for that sidebar only', async () => {
    for (const id of ['primary', 'secondary'] as const)
      await inWindow(1366, async () => {
        expect(saved()).toBeNull();
        await dom.act(async () => dom.fireEvent.doubleClick(document.getElementById(`${id}-separator`)!));
        await dom.settle();
        expect(saved()).toEqual({ [id]: 280 });
      });
  });

  it('SHL-007 leaving a maximised document gives the chosen widths back, and Reset layout forgets them', async () => {
    save('{"primary":420,"secondary":350}');
    await inWindow(1366, async (to) => {
      await dom.act(async () => useShellLayout.getState().maximise(false));
      await to(1500);
      expect(widths()).toEqual([0, 0]);
      await dom.act(async () => void useShellLayout.getState().leaveMaximise());
      await dom.settle();
      expect(widths()).toEqual([420, 350]);
      await dom.act(async () => {
        useShellLayout.getState().reset();
        resetLayoutSizes();
      });
      await dom.settle();
      expect([widthOf('primary'), saved()]).toEqual([280, null]);
      await to(1366);
      expect(widthOf('primary')).toBe(280);
    });
  });

  it('UX-017 the width chosen with Shift and an arrow is kept too', async () => {
    await inWindow(1366, async (to) => {
      await press('primary-separator', 'ArrowRight', 1, true);
      const chosen = widthOf('primary');
      expect(chosen).toBeGreaterThan(400);
      await to(1024);
      await to(1366);
      expect(widthOf('primary')).toBe(chosen);
    });
  });

  it('UX-017 a chosen width is the same number of pixels after a restart in a window of another width', async () => {
    let chosen = 0;
    const mocks = installLayoutMocks();
    const before = window.innerWidth;
    try {
      useShellLayout.setState(FRESH_LAYOUT);
      const start = async (width: number) => {
        mocks.setGroupWidth(width);
        window.innerWidth = width;
        const view = open(mocks);
        await dom.settle();
        await dom.act(async () => mocks.flushResizeObservers());
        await dom.settle();
        return view;
      };
      const first = await start(1024);
      await press('primary-separator', 'ArrowRight', 3);
      chosen = widthOf('primary');
      expect(chosen).toBeGreaterThan(400);
      first.unmount();
      const second = await start(1366);
      expect(widthOf('primary')).toBe(chosen);
      second.unmount();
    } finally {
      mocks.restore();
      window.innerWidth = before;
      resetLayoutSizes();
    }
  });

  it('UX-017 a layout saved as a share of the window is read once, as the width it has in this window', async () => {
    const mocks = installLayoutMocks();
    const before = window.innerWidth;
    try {
      localStorage.setItem('react-resizable-panels:zplc-ide-shell.v1', JSON.stringify({ primary: 30, center: 70, secondary: 0 }));
      useShellLayout.setState(FRESH_LAYOUT);
      for (const width of [1200, 1366]) {
        mocks.setGroupWidth(width);
        window.innerWidth = width;
        const view = open(mocks);
        await dom.settle();
        await dom.act(async () => mocks.flushResizeObservers());
        await dom.settle();
        expect([width, widthOf('primary')]).toEqual([width, 358]);
        view.unmount();
      }
    } finally {
      mocks.restore();
      window.innerWidth = before;
      resetLayoutSizes();
    }
  });

  it('UX-023 the sidebars do not scale with the window while it changes, not even for one frame', async () => {
    // the observer of the library runs before the one of the shell, or after it once a sidebar was closed and opened
    for (const reopened of [false, true]) {
      await inWindow(1366, async (_, mocks) => {
        for (let time = 0; reopened && time < 2; time++) {
          await dom.act(async () => useShellLayout.getState().toggleSecondary());
          await dom.settle();
        }
        expect(await firstFrameAt(1600, mocks)).toEqual([280, 280]);
      });
    }
  });

  it('UX-023 the primary sidebar is not squeezed while a window shrinks below what both need, not even for one frame', async () => {
    save('{"primary":440,"secondary":370}');
    await inWindow(1366, async (_, mocks) => {
      // the separators, the primary sidebar, the minimum of the editor and the pixel to spare
      expect(await firstFrameAt(1130, mocks)).toEqual([440, 1130 - 8 - 440 - 367 - 1]);
      expect(await firstFrameAt(1110, mocks)).toEqual([440, 1110 - 8 - 440 - 367 - 1]);
    });
  });
});

describe('WorkbenchShell under a reading page (GDE-006)', () => {
  afterEach(() => useLearnLayout.setState({ reading: false }));
  const shell = () => dom.render(<WorkbenchShell EditorArea={StubEditor} Console={StubConsole} debugController={{} as never} />);

  it('GDE-006 a reading page covers the whole workbench: the activity rail, sidebars and results panel are not in the tab order', () => {
    useLearnLayout.setState({ reading: true });
    shell();
    const inert = (el: Element | null) => Boolean(el?.closest('[inert]'));
    expect(inert(dom.screen.getByTestId('stub-console'))).toBe(true);
    expect(inert(document.querySelector('[data-command="view.showLearn"]'))).toBe(true);
    expect(inert(document.querySelector('#primary'))).toBe(true);
  });

  it('GDE-006 the wrapper that goes inert does not widen the workbench: it may shrink below its content (min-w-0)', () => {
    // happy-dom does not lay out, so the bound is asserted on the class: without it the workbench grows to its min-content width
    // (16155 px in a 1024 px window).
    useLearnLayout.setState({ reading: true });
    shell();
    expect(document.querySelector('.ledger-workspace > div')?.classList.contains('min-w-0')).toBe(true);
  });

  it('LRN-039 the focus goes back to the Guide once the workbench has left inert, not while it is still inert', async () => {
    const realFocus = HTMLElement.prototype.focus;
    // Chromium refuses to focus inside an inert subtree.
    HTMLElement.prototype.focus = function focus(this: HTMLElement, ...args: []) {
      if (this.closest('[inert]')) return;
      realFocus.apply(this, args);
    };
    try {
      const Editor = () => <h2 id="learn-title" tabIndex={-1} />;
      dom.render(<WorkbenchShell EditorArea={Editor} Console={StubConsole} debugController={{} as never} />);
      await dom.act(async () => useLearnLayout.setState({ reading: true }));
      await dom.act(async () => useLearnLayout.getState().setReading(false, true));
      expect(document.activeElement?.id).toBe('learn-title');
    } finally {
      HTMLElement.prototype.focus = realFocus;
    }
  });

  it('GDE-006 with the flag down nothing is inert', () => {
    useLearnLayout.setState({ reading: false });
    shell();
    expect(document.querySelector('[inert]')).toBeNull();
  });
});

describe('WorkbenchShell lesson layout without an empty primary sidebar (UXV F-029, XR-10)', () => {
  const primary = () => dom.screen.queryByRole('complementary', { name: dom.t('shell.primary.label') });
  const setWidth = (width: number) => {
    window.innerWidth = width;
    window.dispatchEvent(new window.Event('resize'));
  };
  /** What startLesson does once the workspace is open: the lesson of this project, then the Learn activity. */
  const startLesson = () => {
    useLearnUi.setState({ workspace: { lessonId: 'x', session: useIDEStore.getState().projectSession } } as never);
    useShellLayout.getState().showActivity('learn');
  };
  const mount = async () => {
    useShellLayout.setState(FRESH_LAYOUT);
    dom.render(<WorkbenchShell EditorArea={StubEditor} Console={StubConsole} debugController={{} as never} />);
    await dom.settle();
  };
  afterEach(() => {
    setWidth(1440);
    useLearnUi.setState({ workspace: null, homeOpen: false, starting: false });
  });

  it('F-029 hides the primary sidebar while a lesson is open on the Learn activity, which has nothing to show in it', async () => {
    setWidth(1440);
    await mount();
    expect(primary()).not.toBeNull();
    await dom.act(async () => startLesson());
    await dom.settle();
    expect(useShellLayout.getState().primaryVisible).toBe(false);
    expect(primary()).toBeNull();
  });

  it('F-029 the activity rail still opens the primary sidebar during a lesson', async () => {
    setWidth(1440);
    await mount();
    await dom.act(async () => startLesson());
    await dom.settle();
    await dom.act(async () => (document.querySelector('[data-activity="project"]') as HTMLElement).click());
    await dom.settle();
    expect(primary()).not.toBeNull();
    await dom.act(async () => (document.querySelector('[data-activity="learn"]') as HTMLElement).click());
    await dom.settle();
    expect(useShellLayout.getState().activityView).toBe('learn');
    // LF-03: with the course outline in it, as with no lesson open; it was an empty column
    expect(primary()!.querySelector('[role="tree"]')).not.toBeNull();
  });

  it('F-029 outside a lesson the Learn activity keeps the primary sidebar, which shows the course outline', async () => {
    setWidth(1440);
    await mount();
    await dom.act(async () => useShellLayout.getState().showActivity('learn'));
    await dom.settle();
    expect(primary()).not.toBeNull();
  });

  it('F-029 leaving the lesson brings the primary sidebar back', async () => {
    setWidth(1440);
    await mount();
    await dom.act(async () => startLesson());
    await dom.settle();
    expect(primary()).toBeNull();
    // another project opens: the lesson workspace is no longer the open project
    await dom.act(async () => useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 }));
    await dom.settle();
    expect(useShellLayout.getState().primaryVisible).toBe(true);
    expect(primary()).not.toBeNull();
  });

  /**
   * What startLesson and restoreLesson do (learnUi.ts): while `starting`, the lesson's project opens, so `projectSession` changes
   * first, and the workspace of the new session is set after it.
   */
  const reopenLesson = async (lessonId: string, inGap: () => void = () => undefined) => {
    await dom.act(async () => {
      useLearnUi.setState({ starting: true });
      useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 });
    });
    await dom.settle();
    inGap();
    await dom.act(async () => {
      useLearnUi.setState({ workspace: { lessonId, session: useIDEStore.getState().projectSession }, starting: false } as never);
      useShellLayout.getState().showActivity('learn');
    });
    await dom.settle();
  };
  const recordPrimary = () => {
    const seen: boolean[] = [];
    const stop = useShellLayout.subscribe((state) => seen.push(state.primaryVisible));
    return { seen, stop };
  };
  const clickRail = async (view: string) => {
    await dom.act(async () => (document.querySelector(`[data-activity="${view}"]`) as HTMLElement).click());
    await dom.settle();
  };

  it('F-029 starting another lesson keeps the sidebar hidden, without showing it for a moment', async () => {
    setWidth(1440);
    await mount();
    await dom.act(async () => startLesson());
    await dom.settle();
    await reopenLesson('y', () => expect(primary()).toBeNull());
    expect(primary()).toBeNull();
  });

  it('F-029 Restore the starter keeps a sidebar the person opened with the rail during the lesson', async () => {
    setWidth(1440);
    await mount();
    await dom.act(async () => startLesson());
    await dom.settle();
    await clickRail('learn');
    expect(primary()).not.toBeNull();
    const { seen, stop } = recordPrimary();
    try {
      await reopenLesson('x');
      expect(seen).not.toContain(false);
      expect(primary()).not.toBeNull();
    } finally {
      stop();
    }
  });

  it('F-029 leaving the lesson leaves hidden a sidebar the person opened and closed again during it', async () => {
    setWidth(1440);
    await mount();
    await dom.act(async () => startLesson());
    await dom.settle();
    await clickRail('learn');
    await dom.act(async () => useShellLayout.getState().togglePrimary());
    await dom.settle();
    expect(primary()).toBeNull();
    await dom.act(async () => useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 }));
    await dom.settle();
    expect(useShellLayout.getState().primaryVisible).toBe(false);
  });

  /** What the next launch reads (`useShellLayout.ts` reads the saved document once, when the store is made). */
  const savedPrimary = () => parseShellState(localStorage.getItem(SHELL_STATE_KEY)).primaryVisible;

  it('XR-10 a sidebar hidden by the lesson is not saved hidden: after a relaunch it is shown', async () => {
    setWidth(1440);
    await mount();
    await dom.act(async () => startLesson());
    await dom.settle();
    expect(primary()).toBeNull();
    expect(savedPrimary()).toBe(true);
  });

  it('XR-10 a sidebar the person opened and hid again during the lesson is saved hidden, as the person left it', async () => {
    setWidth(1440);
    await mount();
    await dom.act(async () => startLesson());
    await dom.settle();
    await clickRail('learn');
    expect(savedPrimary()).toBe(true);
    await dom.act(async () => useShellLayout.getState().togglePrimary());
    await dom.settle();
    expect(primary()).toBeNull();
    expect(savedPrimary()).toBe(false);
  });

  /** The sidebar of every Guide on screen, read by its title. */
  const guides = () =>
    [...document.querySelectorAll('[id="learn-title"]')].map((title) =>
      title.closest('[data-sidebar-kind]')?.getAttribute('data-sidebar-kind'),
    );
  /** The switch of the compact primary sidebar between the view of the activity and the lesson. */
  const choose = async (key: 'shell.activity.learn' | 'shell.secondary.lesson') => {
    const group = dom.screen.getByRole('group', { name: dom.t('shell.primary.secondaryView') });
    await dom.act(async () =>
      dom
        .within(group)
        .getByRole('button', { name: dom.t(key) })
        .click(),
    );
    await dom.settle();
  };
  const REAL = LESSON_INDEX.lessons[0]!.id;
  const openLesson = async (lessonId = REAL) => {
    await dom.act(async () => {
      useLearnUi.setState({ selected: lessonId, workspace: { lessonId, session: useIDEStore.getState().projectSession } } as never);
      useShellLayout.getState().showActivity('learn');
    });
    await dom.settle();
  };
  const resize = async (width: number) => {
    await dom.act(async () => setWidth(width));
    await dom.settle();
  };

  it('F-029 in the compact shell the primary sidebar holds the Guide itself when a lesson opens', async () => {
    setWidth(1024);
    await mount();
    await openLesson();
    expect(guides()).toEqual(['primary']);
  });

  it('F-029 the lesson stays in sight when the window becomes small while another activity is shown', async () => {
    setWidth(1440);
    await mount();
    await openLesson();
    await clickRail('project');
    expect(guides()).toEqual(['secondary']);
    await resize(1024);
    expect(guides()).toEqual(['primary']);
  });

  it('F-029 in the small window the activity that is already chosen, asked for again, takes the place of the lesson', async () => {
    setWidth(1024);
    await mount();
    await openLesson();
    await clickRail('project');
    expect(guides()).toEqual([]);
    await choose('shell.secondary.lesson');
    expect(guides()).toEqual(['primary']);
    await clickRail('project');
    expect(guides()).toEqual([]);
  });

  it('F-029 shrinking the window moves the Guide to the primary sidebar, and widening takes it back, with no empty panel', async () => {
    setWidth(1366);
    await mount();
    await openLesson();
    expect(guides()).toEqual(['secondary']);
    await resize(1024);
    expect(guides()).toEqual(['primary']);
    await resize(1366);
    expect(guides()).toEqual(['secondary']);
    expect(primary() === null).toBe(true);
  });

  it('F-029 a lesson opened in the small window has its Guide in place after widening, with no empty panel beside it', async () => {
    setWidth(1024);
    await mount();
    await openLesson();
    await resize(1366);
    expect(guides()).toEqual(['secondary']);
    expect(primary() === null).toBe(true);
  });

  it('F-029 a Guide closed in the small window stays closed through widening and shrinking, until another lesson opens', async () => {
    setWidth(1024);
    await mount();
    await openLesson();
    await dom.act(async () => useShellLayout.getState().togglePrimary());
    await dom.settle();
    for (const width of [1366, 1024]) {
      await resize(width);
      expect([width, guides()]).toEqual([width, []]);
    }
    await openLesson(LESSON_INDEX.lessons[1]!.id);
    expect(guides()).toEqual(['primary']);
  });

  it('F-029 a Guide closed in the wide window is not opened by shrinking it', async () => {
    setWidth(1366);
    await mount();
    await openLesson();
    await dom.act(async () => useShellLayout.getState().setSecondaryVisible(false));
    for (const width of [1024, 1366]) {
      await resize(width);
      expect([width, guides()]).toEqual([width, []]);
    }
  });

  it('F-029 the lesson list chosen in the small window shows the lessons, and is there again after a visit to a wide one', async () => {
    setWidth(1024);
    await mount();
    await openLesson();
    await choose('shell.activity.learn');
    expect(guides()).toEqual([]);
    expect(primary()!.querySelector('[data-learn-outline]')).not.toBeNull();
    await resize(1366);
    expect(guides()).toEqual(['secondary']);
    expect(primary() === null).toBe(true);
    await resize(1024);
    expect(guides()).toEqual([]);
    expect(primary()!.querySelector('[data-learn-outline]')).not.toBeNull();
    await choose('shell.secondary.lesson');
    expect(guides()).toEqual(['primary']);
  });

  const guideButton = (name: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('[data-sidebar-kind] section button')].find((b) => b.textContent?.trim() === name);
  it('F-029 the focus inside the Guide goes with it to the other sidebar, on the same control', async () => {
    setWidth(1366);
    await mount();
    await openLesson();
    const name = dom.t('learn.openTests');
    expect(guideButton(name) === undefined).toBe(false);
    await dom.act(async () => guideButton(name)!.focus());
    for (const [width, sidebar] of [
      [1024, 'primary'],
      [1366, 'secondary'],
    ] as const) {
      await resize(width);
      const active = document.activeElement;
      expect([width, active?.textContent?.trim(), active?.closest('[data-sidebar-kind]')?.getAttribute('data-sidebar-kind')]).toEqual([
        width,
        name,
        sidebar,
      ]);
    }
  });

  it('F-029 the Guide keeps the stage the person is on when it changes sidebar, and another lesson starts at its first', async () => {
    setWidth(1366);
    await mount();
    await openLesson();
    const stage = () => document.querySelector('[data-guide-stage] p')?.textContent;
    const total = document.querySelectorAll('[aria-label^="Go to stage"]').length;
    await dom.act(async () => dom.screen.getByRole('button', { name: dom.t('u3Guide.jump', { n: 3 }) }).click());
    for (const width of [1366, 1024, 1366]) {
      await resize(width);
      expect([width, stage()]).toEqual([width, dom.t('u3Guide.stage', { n: 3, total })]);
    }
    await openLesson(LESSON_INDEX.lessons[1]!.id);
    await resize(1024);
    expect(document.querySelector('[aria-label^="Go to stage"][aria-pressed="true"]')?.getAttribute('aria-label')).toBe(
      dom.t('u3Guide.jump', { n: 1 }),
    );
  });

  it('F-029 what the person opened in the Guide stays open when it changes sidebar, and what is closed stays closed', async () => {
    setWidth(1366);
    await mount();
    await openLesson();
    const details = () => [...document.querySelectorAll<HTMLDetailsElement>('[data-sidebar-kind] section details')];
    const before = details().map((_, index) => index % 2 === 0);
    expect(before.length).toBeGreaterThan(2);
    await dom.act(async () => details().forEach((element, index) => (element.open = before[index]!)));
    const scroller = () => document.getElementById('learn-title')!.closest('.overflow-y-auto')!;
    scroller().scrollTop = 240;
    for (const width of [1024, 1366]) {
      await resize(width);
      expect([width, scroller().scrollTop, details().map((element) => element.open)]).toEqual([width, 240, before]);
    }
  });

  // A browser finishes the updates of one listener of a resize before it calls the next one; an event sent by a script does not.
  it('F-029 the Guide changes sidebar in one update, whichever part of the shell hears of the new width first', async () => {
    setWidth(1024);
    const listeners = new Set<() => void>();
    const { addEventListener, removeEventListener } = window;
    window.addEventListener = ((type: string, listener: () => void, options?: AddEventListenerOptions) => {
      if (type === 'resize') listeners.add(listener);
      addEventListener.call(window, type, listener, options);
    }) as typeof window.addEventListener;
    window.removeEventListener = ((type: string, listener: () => void, options?: EventListenerOptions) => {
      if (type === 'resize') listeners.delete(listener);
      removeEventListener.call(window, type, listener, options);
    }) as typeof window.removeEventListener;
    await mount();
    await openLesson();
    const place = () => {
      const active = document.activeElement?.closest('[data-sidebar-kind]')?.getAttribute('data-sidebar-kind');
      return [active, document.querySelector<HTMLDetailsElement>('[data-sidebar-kind] section details')?.open];
    };
    await dom.act(async () => {
      document.querySelector<HTMLDetailsElement>('[data-sidebar-kind] section details')!.open = true;
      document.getElementById('learn-title')!.focus();
    });
    expect(place()).toEqual(['primary', true]);
    const environment = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const before = environment.IS_REACT_ACT_ENVIRONMENT;
    environment.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      for (const [width, sidebar] of [
        [1366, 'secondary'],
        [1024, 'primary'],
      ] as const) {
        window.innerWidth = width;
        for (const listener of [...listeners]) {
          listener();
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        expect([width, ...place()]).toEqual([width, sidebar, true]);
      }
    } finally {
      Object.assign(window, { addEventListener, removeEventListener });
      environment.IS_REACT_ACT_ENVIRONMENT = before;
    }
  });

  it('F-029 the focus goes to the title of the Guide when its control is not there after the move', async () => {
    setWidth(1366);
    await mount();
    await openLesson();
    // a control of the Guide that the Guide of the other sidebar does not have
    const extra = document.createElement('button');
    extra.textContent = 'gone';
    document.querySelector('[data-sidebar-kind="secondary"] section')!.append(extra);
    await dom.act(async () => extra.focus());
    await resize(1024);
    expect(document.activeElement?.id).toBe('learn-title');
  });

  it('F-029 a move of the Guide leaves alone a focus that is not inside it', async () => {
    setWidth(1366);
    await mount();
    await openLesson();
    const rail = document.querySelector<HTMLElement>('[data-activity="project"]')!;
    await dom.act(async () => rail.focus());
    await resize(1024);
    expect(document.activeElement?.getAttribute('data-activity')).toBe('project');
  });

  it('F-029 a Guide that was closed opens as new: it does not take the focus, nor open what was open', async () => {
    setWidth(1366);
    await mount();
    await openLesson();
    await dom.act(async () => {
      document.querySelector<HTMLDetailsElement>('[data-sidebar-kind] section details')!.open = true;
      document.getElementById('learn-title')!.focus();
    });
    await dom.act(async () => useShellLayout.getState().setSecondaryVisible(false));
    await dom.settle();
    const rail = document.querySelector<HTMLElement>('[data-activity="project"]')!;
    await dom.act(async () => rail.focus());
    await dom.act(async () => useShellLayout.getState().setSecondaryVisible(true));
    await dom.settle();
    expect(guides()).toEqual(['secondary']);
    expect(document.activeElement?.getAttribute('data-activity')).toBe('project');
    expect(document.querySelector<HTMLDetailsElement>('[data-sidebar-kind] section details')!.open).toBe(false);
  });

  const SHOWN: Array<[string, () => void]> = [
    ['its command', () => void useShellLayout.getState().showSecondary()],
    ['the switch', () => useShellLayout.getState().setSecondaryInPrimary(true)],
    [
      'closing and opening the sidebar that holds it',
      () => {
        void useShellLayout.getState().showSecondary();
        useShellLayout.getState().togglePrimary();
        useShellLayout.getState().togglePrimary();
      },
    ],
  ];
  it.each(SHOWN)('UX-023 the Inspector shown in the small window with %s does not open the sidebar of the wide one', async (_, show) => {
    setWidth(1024);
    await mount();
    await dom.act(async () => show());
    await dom.settle();
    await resize(1366);
    const { primaryVisible, secondaryVisible } = useShellLayout.getState();
    expect([primaryVisible, secondaryVisible]).toEqual([true, false]);
  });

  const REOPENED: Array<[string, () => void]> = [
    ['Lesson layout', () => applyLessonLayout()],
    ['opening the sidebar', () => useShellLayout.getState().togglePrimary()],
  ];
  it.each(REOPENED)('F-029 a Guide closed and asked for again in the small window with %s is there after widening', async (_, ask) => {
    setWidth(1024);
    await mount();
    await openLesson();
    await dom.act(async () => useShellLayout.getState().togglePrimary());
    await dom.act(async () => ask());
    await dom.settle();
    expect(guides()).toEqual(['primary']);
    await clickRail('project');
    await resize(1366);
    expect(guides()).toEqual(['secondary']);
  });

  it('F-029 the rail shows its activity in place of the Guide in the small window', async () => {
    setWidth(1024);
    await mount();
    await openLesson();
    await clickRail('search');
    expect(guides()).toEqual([]);
    expect(primary()!.querySelector('h2')?.textContent).toBe(dom.t('shell.activity.search'));
  });

  it('F-029 there is one Guide when the person opens the secondary sidebar in the small window', async () => {
    setWidth(1024);
    await mount();
    await openLesson();
    await dom.act(async () => useShellLayout.getState().toggleSecondary());
    await dom.settle();
    expect(guides()).toEqual(['secondary']);
  });

  it('F-029 the result of a check and the lesson layout show the Guide in the primary sidebar of the small window, once', async () => {
    setWidth(1024);
    await mount();
    await openLesson();
    for (const show of [() => reveal('lessonChecked'), () => applyLessonLayout()]) {
      await dom.act(async () => useShellLayout.getState().setPrimaryVisible(false));
      await dom.settle();
      expect(guides()).toEqual([]);
      await dom.act(async () => show());
      await dom.settle();
      expect(guides()).toEqual(['primary']);
    }
    await resize(1366);
    expect(guides()).toEqual(['secondary']);
  });

  it('F-029 leaving the lesson in the small window brings the view of the activity back', async () => {
    setWidth(1024);
    await mount();
    await openLesson();
    await dom.act(async () => useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 }));
    await dom.settle();
    expect(primary()!.querySelector('h2')?.textContent).toBe(dom.t('shell.activity.learn'));
  });

  it('UX-023 a visit to the small window keeps the sidebars of the wide one, on screen and in what the next launch reads', async () => {
    setWidth(1366);
    await mount();
    await dom.act(async () => {
      useShellLayout.getState().setSecondaryVisible(true);
      useShellLayout.getState().setPrimaryVisible(false);
    });
    await resize(1024);
    expect(useShellLayout.getState().secondaryVisible).toBe(false);
    const saved = parseShellState(localStorage.getItem(SHELL_STATE_KEY));
    expect([saved.primaryVisible, saved.secondaryVisible]).toEqual([false, true]);
    await resize(1366);
    const { primaryVisible, secondaryVisible } = useShellLayout.getState();
    expect([primaryVisible, secondaryVisible]).toEqual([false, true]);
  });

  const ASKED: Array<[string, () => void]> = [
    ['Lesson layout', () => applyLessonLayout()],
    ['a check', () => reveal('lessonChecked')],
    [
      'closing and opening its sidebar',
      () => {
        useShellLayout.getState().toggleSecondary();
        useShellLayout.getState().toggleSecondary();
      },
    ],
    ['the shell showing its sidebar', () => useShellLayout.getState().setSecondaryVisible(true)],
  ];
  it.each(ASKED)('F-029 a Guide asked for in the wide window with %s goes to the small one, whatever was there', async (_, ask) => {
    setWidth(1024);
    await mount();
    await openLesson();
    await clickRail('project');
    await resize(1366);
    expect(guides()).toEqual(['secondary']);
    await dom.act(async () => ask());
    await dom.settle();
    await resize(1024);
    expect(guides()).toEqual(['primary']);
  });

  it('F-029 another lesson shows its Guide in the small window after another view was taken during the last one', async () => {
    setWidth(1024);
    await mount();
    await openLesson();
    await clickRail('project');
    await resize(1366);
    await openLesson(LESSON_INDEX.lessons[1]!.id);
    await resize(1024);
    expect(guides()).toEqual(['primary']);
  });

  it('F-029 Restore the starter shows the Guide, in the small window and in the wide one', async () => {
    setWidth(1024);
    await mount();
    await openLesson();
    for (const [width, sidebar] of [
      [1024, 'primary'],
      [1366, 'secondary'],
    ] as const) {
      await resize(width);
      await dom.act(async () => {
        useShellLayout.getState().setPrimaryVisible(false);
        useShellLayout.getState().setSecondaryVisible(false);
      });
      await dom.settle();
      expect([width, guides()]).toEqual([width, []]);
      await reopenLesson(REAL);
      expect([width, guides()]).toEqual([width, [sidebar]]);
    }
  });

  const stageCleared = () => {
    const previous = (window as unknown as { electronAPI?: Record<string, unknown> }).electronAPI;
    const cleared: number[] = [];
    (window as unknown as { electronAPI?: Record<string, unknown> }).electronAPI = {
      ...(previous ?? {}),
      lessonStage: {
        report: async () => null,
        clear: async () => {
          cleared.push(1);
          return null;
        },
      },
    };
    return {
      cleared,
      restore: () => {
        (window as unknown as { electronAPI?: Record<string, unknown> }).electronAPI = previous;
      },
    };
  };

  it('AIX-002 closing the lesson removes the saved stage', async () => {
    setWidth(1440);
    const bridge = stageCleared();
    try {
      await mount();
      await openLesson();
      expect(bridge.cleared).toEqual([]);
      await dom.act(async () => useLearnUi.setState({ workspace: null }));
      await dom.settle();
      expect(bridge.cleared.length).toBe(1);
    } finally {
      bridge.restore();
    }
  });

  it('AIX-002 opening a project that is not a lesson removes the saved stage', async () => {
    setWidth(1440);
    const bridge = stageCleared();
    try {
      await mount();
      await openLesson();
      expect(bridge.cleared).toEqual([]);
      await dom.act(async () => useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 }));
      await dom.settle();
      expect(bridge.cleared.length).toBe(1);
    } finally {
      bridge.restore();
    }
  });

  it('XR-10 the hide of the lesson is not saved from the small window either', async () => {
    setWidth(1366);
    await mount();
    await openLesson();
    await resize(1024);
    await dom.act(async () => useShellLayout.getState().setNavigatorMode('files'));
    expect(savedPrimary()).toBe(true);
  });

  it('SHL-007 a new window width while maximised keeps it maximised, and the Guide is in place afterwards', async () => {
    setWidth(1366);
    await mount();
    await openLesson();
    for (const [width, sidebar] of [
      [1024, 'primary'],
      [1366, 'secondary'],
    ] as const) {
      await dom.act(async () => useShellLayout.getState().maximise(false));
      await resize(width);
      expect([width, guides()]).toEqual([width, []]);
      await dom.act(async () => void useShellLayout.getState().leaveMaximise());
      await dom.settle();
      expect([width, guides()]).toEqual([width, [sidebar]]);
    }
  });

  it('SHL-015 Reset layout in the small window is the layout of the wide one too', async () => {
    setWidth(1366);
    await mount();
    await dom.act(async () => {
      useShellLayout.getState().setPrimaryVisible(false);
      useShellLayout.getState().setSecondaryVisible(true);
    });
    await resize(1024);
    await dom.act(async () => useShellLayout.getState().reset());
    await resize(1366);
    const { primaryVisible, secondaryVisible } = useShellLayout.getState();
    expect([primaryVisible, secondaryVisible]).toEqual([DEFAULT_SHELL_STATE.primaryVisible, DEFAULT_SHELL_STATE.secondaryVisible]);
  });
});
