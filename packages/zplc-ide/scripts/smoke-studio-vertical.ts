/**
 * Studio vertical smoke. It mocks only the Electron workspace-test bridge;
 * the approved result comes from the real native POSIX Tool API.
 */
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { compilerCompile, testsRun, type CompilerCompileResult, type TestRunResult } from '../src/cli/toolApi';

/** The test verdict sentence when every test passed (TST-008): "N of N tests passed". */
const PASSED_VERDICT = /\b(\d+) of \1 tests passed/;
/** A passed run whose preview was refused has no counts, so the result keeps its own message (TST-008). */
const PASSED_NO_COUNTS = /Host POSIX scenarios? passed\./;
/** The disclosure of the recorded scenario evidence, inside the Details of the result (not the Details itself), as page JS. */
const INNER_DETAILS = "'details:not([data-test-details])'";
const PASSED_ANY = (text: string) => PASSED_VERDICT.test(text) || PASSED_NO_COUNTS.test(text);

const HOST = '127.0.0.1';
// A hang guard for one CDP reply and for one waitFor, not a measurement: a pass returns the moment its condition holds, so a long
// bound costs nothing there (a loaded machine needs far more than 15 s for one Runtime.evaluate).
const TIMEOUT_MS = 60_000;

type OwnedProcess = ReturnType<typeof Bun.spawn>;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function executable(path: string | undefined): string | undefined {
  if (!path) return undefined;
  try {
    accessSync(path, constants.X_OK);
    return path;
  } catch {
    return undefined;
  }
}

function chromium(): string {
  const explicit = executable(process.env.ZPLC_CHROMIUM_BIN) ?? executable(process.env.CHROME_BIN);
  if (explicit) return explicit;
  for (const candidate of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    const resolved = Bun.which(candidate);
    if (resolved) return resolved;
  }
  throw new Error('Chrome/Chromium not found. Set ZPLC_CHROMIUM_BIN to an executable browser path.');
}

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, HOST, () => {
      const address = server.address();
      server.close((error) => (error ? reject(error) : resolve(typeof address === 'object' && address ? address.port : 0)));
    });
  });
}

async function waitFor<T>(description: string, check: () => Promise<T | undefined> | T | undefined): Promise<T> {
  const deadline = Date.now() + TIMEOUT_MS;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value !== undefined) return value;
    } catch (error) {
      lastError = error;
    }
    await Bun.sleep(100);
  }
  throw new Error(`Timed out waiting for ${description}${lastError instanceof Error ? `: ${lastError.message}` : ''}`);
}

async function stop(process: OwnedProcess | undefined): Promise<void> {
  if (!process || process.exitCode !== null) return;
  process.kill();
  await Promise.race([process.exited, Bun.sleep(3_000)]);
  if (process.exitCode === null) {
    process.kill('SIGKILL');
    await process.exited;
  }
}

class Cdp {
  #socket: WebSocket;
  #nextId = 1;
  #pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
  readonly errors: string[] = [];

  #rejectPending(error: Error): void {
    for (const pending of this.#pending.values()) pending.reject(error);
    this.#pending.clear();
  }

  private constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data)) as {
        id?: number;
        result?: unknown;
        error?: { message?: string };
        method?: string;
        params?: {
          exceptionDetails?: { text?: string; exception?: { description?: string } };
          entry?: { level?: string; text?: string };
          type?: string;
          args?: Array<{ value?: unknown; description?: string }>;
        };
      };
      if (message.id) {
        const pending = this.#pending.get(message.id);
        if (!pending) return;
        this.#pending.delete(message.id);
        if (message.error) pending.reject(new Error(message.error.message ?? 'CDP command failed'));
        else pending.resolve(message.result);
        return;
      }
      if (message.method === 'Runtime.exceptionThrown')
        this.errors.push(
          message.params?.exceptionDetails?.exception?.description ?? message.params?.exceptionDetails?.text ?? 'Runtime exception',
        );
      if (message.method === 'Log.entryAdded' && message.params?.entry?.level === 'error')
        this.errors.push(message.params.entry.text ?? 'Browser log error');
      if (message.method === 'Runtime.consoleAPICalled' && message.params?.type === 'error')
        this.errors.push(message.params.args?.map((arg) => String(arg.value ?? arg.description ?? '')).join(' ') || 'console.error');
    });
    socket.addEventListener('close', () => this.#rejectPending(new Error('CDP WebSocket closed')));
    socket.addEventListener('error', () => this.#rejectPending(new Error('CDP WebSocket failed')));
  }

  static async connect(url: string): Promise<Cdp> {
    const socket = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true });
      socket.addEventListener('error', () => reject(new Error('CDP WebSocket connection failed')), { once: true });
    });
    return new Cdp(socket);
  }

  async command(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    const id = this.#nextId++;
    const response = new Promise<unknown>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`CDP ${method} timed out`));
      }, TIMEOUT_MS);
      this.#pending.set(id, {
        resolve: (value) => {
          clearTimeout(timeout);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timeout);
          reject(error);
        },
      });
    });
    this.#socket.send(JSON.stringify({ id, method, params }));
    return await response;
  }

  async evaluate(expression: string): Promise<unknown> {
    const result = (await this.command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: false })) as {
      result?: { value?: unknown };
      exceptionDetails?: { text?: string; exception?: { description?: string } };
    };
    if (result.exceptionDetails)
      throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text ?? 'Page evaluation failed');
    return result.result?.value;
  }

  close(): void {
    this.#socket.close();
  }
}

async function captureWelcomeReviewScreens(cdp: Cdp, reviewDir: string): Promise<void> {
  mkdirSync(reviewDir, { recursive: true });
  await cdp.evaluate(
    `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { window.__zplcSmoke = { ...window.__zplcSmoke, welcomeTheme: ` +
      `useIDEStore.getState().theme }; })`,
  );
  const originalTheme = await waitFor('welcome review theme', async () => {
    const theme = await cdp.evaluate('window.__zplcSmoke?.welcomeTheme');
    return theme === 'light' || theme === 'dark' || theme === 'system' ? theme : undefined;
  });
  const setTheme = async (theme: 'light' | 'dark') => {
    await cdp.evaluate(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setTheme('${theme}'))`);
    await waitFor(`${theme} welcome theme`, async () =>
      (await cdp.evaluate(`document.documentElement.classList.contains('${theme}') ? true : undefined`)) === true ? true : undefined,
    );
  };
  const screenshot = async (name: string) => {
    const result = (await cdp.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })) as { data?: string };
    assert(typeof result.data === 'string' && result.data.length > 0, `Welcome screenshot ${name} was not returned`);
    writeFileSync(join(reviewDir, name), Buffer.from(result.data, 'base64'));
  };

  for (const [theme, width] of [
    ['light', 1366],
    ['dark', 1366],
    ['light', 1024],
    ['dark', 1024],
  ] as const) {
    await cdp.command('Emulation.setDeviceMetricsOverride', { width, height: 768, deviceScaleFactor: 1, mobile: false });
    await waitFor(`${width} welcome viewport`, async () =>
      (await cdp.evaluate(`window.innerWidth === ${width} && window.innerHeight === 768 ? true : undefined`)) === true ? true : undefined,
    );
    await setTheme(theme);
    await Bun.sleep(250);
    const valid = await cdp.evaluate(
      `(() => {
      const controls = [...document.querySelectorAll('button')];
      const matches = ['Open project', 'New project'].map((label) => controls.find((button) => button.textContent?.includes(label)));
      const exampleHeading = [...document.querySelectorAll('h2')].find((heading) => heading.textContent?.trim() === 'Examples');
      const h1 = [...document.querySelectorAll('h1')].find((heading) => heading.textContent?.trim() === 'ZPLC');
      const examples = [...document.querySelectorAll('button[data-welcome-example]')];
      const visible = [...matches, document.querySelector('select[data-theme-control]')].every((element) => {
        const rect = element?.getBoundingClientRect();
        return Boolean(rect) && rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0 && rect.bottom <= window.innerHeight;
      });
      const example = examples[0];
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;background:var(--color-surface-900);color:var(--text-primary)';
      document.body.append(probe);
      const expected = getComputedStyle(probe);
      const exampleStyle = example && getComputedStyle(example);
      const settledTheme = Boolean(exampleStyle) && exampleStyle.backgroundColor === expected.backgroundColor && exampleStyle.color === ` +
        `expected.color;
      probe.remove();
      return Boolean(h1) && Boolean(exampleHeading) && matches.every(Boolean) && examples.length > 0 && examples.every((button) => ` +
        `!button.disabled) && settledTheme && document.body.innerText.includes('Choose or create a destination folder') && ` +
        `document.body.innerText.includes('The copy stops if a destination file already exists') && ` +
        `!document.body.innerText.includes('Temporary project') && document.body.scrollWidth <= window.innerWidth && visible;
    })()`,
    );
    assert(valid === true, `Welcome ${theme} ${width}x768 is clipped or missing a folder-backed start path`);
    await screenshot(`welcome-${theme}-${width}.png`);
  }
  await cdp.evaluate(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setTheme('${originalTheme}'))`);
  await cdp.command('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
}

async function captureReviewScreens(cdp: Cdp, reviewDir: string): Promise<void> {
  mkdirSync(reviewDir, { recursive: true });
  await cdp.evaluate(
    `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { window.__zplcSmoke.reviewTheme = useIDEStore.getState().theme; })`,
  );
  const originalTheme = await waitFor('review theme', async () => {
    const theme = await cdp.evaluate('window.__zplcSmoke?.reviewTheme');
    return theme === 'light' || theme === 'dark' || theme === 'system' ? theme : undefined;
  });
  const setTheme = async (theme: 'light' | 'dark') => {
    await cdp.evaluate(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setTheme('${theme}'))`);
    await waitFor(`${theme} review theme`, async () =>
      (await cdp.evaluate(`document.documentElement.classList.contains('${theme}') ? true : undefined`)) === true ? true : undefined,
    );
  };
  const assertReviewFrame = async (width: number, requireRun: boolean) => {
    const valid = await cdp.evaluate(
      `(() => {
      const viewport = window.innerWidth;
      const required = [document.querySelector('[aria-label="Workbench panels"]'), document.querySelector('[data-activity-rail]'), ` +
        `document.querySelector('[aria-label="Operational status"]')];
      const inViewport = required.every((element) => { const rect = element?.getBoundingClientRect(); return Boolean(rect) && rect.left ` +
        `>= 0 && rect.right <= viewport && rect.top >= 0 && rect.bottom <= window.innerHeight; });
      const truthRail = document.querySelector('[aria-label="Operational status"]')?.getBoundingClientRect();
      const controls = ` +
        `!${requireRun} || Boolean(document.querySelector('button[aria-label="Disconnect"]') && ` +
        `document.querySelector('button[aria-label="Run (F5)"]'));
      return document.body.scrollWidth <= viewport && inViewport && truthRail && truthRail.height >= 34 && controls;
    })()`,
    );
    assert(valid === true, `Review frame ${width}x768 is clipped or missing required workbench controls`);
  };
  const screenshot = async (name: string) => {
    const result = (await cdp.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })) as { data?: string };
    assert(typeof result.data === 'string' && result.data.length > 0, `Review screenshot ${name} was not returned`);
    writeFileSync(join(reviewDir, name), Buffer.from(result.data, 'base64'));
  };

  // Run is deliberately conditional on a connected simulator in the existing toolbar.
  await cdp.evaluate(
    `window.electronAPI.nativeSimulation = { startSession: async () => ({ protocol_version: '1.0', runtime_kind: 'native-posix', ` +
      `runtime_version: 'smoke', capability_profile: { profile_id: 'smoke-review', features: [{ name: 'pause', status: 'supported' }, { ` +
      `name: 'resume', status: 'supported' }, { name: 'step', status: 'supported' }] } }), stopSession: async () => undefined, ` +
      `request: async () => ({}) };`,
  );
  await cdp.evaluate(`document.querySelector('button[aria-label="Connect"]')?.click()`);
  await waitFor('simulator controls for review', async () =>
    (await cdp.evaluate(
      `document.querySelector('button[aria-label="Disconnect"]') && document.querySelector('button[aria-label="Run (F5)"]') ? true : ` +
        `undefined`,
    )) === true
      ? true
      : undefined,
  );
  for (const [theme, width] of [
    ['light', 1366],
    ['dark', 1366],
    ['light', 1024],
    ['dark', 1024],
  ] as const) {
    await cdp.command('Emulation.setDeviceMetricsOverride', { width, height: 768, deviceScaleFactor: 1, mobile: false });
    await waitFor(`${width} review viewport`, async () =>
      (await cdp.evaluate(`window.innerWidth === ${width} && window.innerHeight === 768 ? true : undefined`)) === true ? true : undefined,
    );
    await setTheme(theme);
    await assertReviewFrame(width, width === 1024);
    await screenshot(`${theme}-${width}.png`);
  }
  await cdp.evaluate(
    `import('/src/store/useShellLayout.ts').then(({ useShellLayout }) => { const shell = useShellLayout.getState(); ` +
      `shell.showActivity('project'); shell.setNavigatorMode('files'); })`,
  );
  await waitFor('review Explorer in the primary sidebar', async () =>
    (await cdp.evaluate(`Boolean(document.querySelector('[aria-label="Primary sidebar"] [role="tree"]')) ? true : undefined`)) === true
      ? true
      : undefined,
  );
  assert(
    (await cdp.evaluate(
      `(() => { const panel = document.querySelector('[aria-label="Primary sidebar"]')?.getBoundingClientRect(); const editor = ` +
        `document.getElementById('editor-panel')?.getBoundingClientRect(); return Boolean(panel && editor && panel.right <= editor.left ` +
        `+ 1); })()`,
    )) === true,
    'Explorer must live in the primary sidebar, left of the editor',
  );
  await screenshot('explorer-sidebar-1024.png');
  for (const [kind, fileId] of [
    ['fbd', 'blinky-fbd'],
    ['ld', 'blinky-ld'],
    ['sfc', 'blinky-sfc'],
  ] as const) {
    for (const theme of ['light', 'dark'] as const) {
      await cdp.command('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
      await setTheme(theme);
      await cdp.evaluate(
        `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { useIDEStore.getState().setDebugMode('none'); ` +
          `useIDEStore.getState().setActiveFile('${fileId}'); })`,
      );
      await waitFor(`${kind} visual editor`, async () =>
        (await cdp.evaluate(`document.querySelector('.zplc-visual-editor') ? true : undefined`)) === true ? true : undefined,
      );
      await Bun.sleep(250); // Capture the settled palette, not the 200 ms theme transition.
      assert(
        (await cdp.evaluate(
          `(() => { const editor = document.getElementById('editor-panel')?.getBoundingClientRect(); const visual = ` +
            `document.querySelector('.zplc-visual-editor')?.getBoundingClientRect(); return Boolean(editor && visual && visual.width > 0 ` +
            `&& visual.height > 0 && editor.right <= window.innerWidth); })()`,
        )) === true,
        `${kind} visual editor is clipped`,
      );
      if (theme === 'dark' && kind !== 'ld')
        assert(
          (await cdp.evaluate(
            `(() => { const button = document.querySelector('.zplc-visual-editor .react-flow__controls-button'); const panel = ` +
              `document.querySelector('.zplc-visual-editor .react-flow__controls'); const icon = button?.querySelector('svg'); if ` +
              `(!button || !panel || !icon) return false; const buttonStyle = getComputedStyle(button); return ` +
              `buttonStyle.backgroundColor === getComputedStyle(panel).backgroundColor && getComputedStyle(icon).fill !== ` +
              `buttonStyle.backgroundColor; })()`,
          )) === true,
          `${kind} dark controls must inherit the visual panel surface with a legible icon`,
        );
      if (kind === 'fbd')
        assert(
          (await cdp.evaluate(
            `(() => { const nodes = ['var_led_read', 'not_led', 'ton_off', 'output_led'].map((id) => ` +
              `document.querySelector('.react-flow__node[data-id="' + id + '"]')); const rects = nodes.map((node) => ` +
              `node?.getBoundingClientRect()); return rects.every(Boolean) && rects.slice(1).every((rect, index) => rect.left - ` +
              `rects[index].right >= 12) && nodes.every((node) => getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)'); })()`,
          )) === true,
          'FBD cards must leave visible wire gaps inside transparent node shells',
        );
      if (kind === 'sfc')
        assert(
          (await cdp.evaluate(
            `(() => { const toolbox = document.querySelector('.zplc-visual-toolbox'); const step = ` +
              `document.querySelector('.sfc-step-box'); const label = step?.querySelector('span'); if (!toolbox || !step || !label) ` +
              `return false; const channels = (value) => (value.match(/[\\d.]+/g) ?? []).slice(0, 3).map(Number); const luminance = ` +
              `(value) => channels(value).map((channel) => channel / 255).map((channel) => channel <= .04045 ? channel / 12.92 : ` +
              `((channel + .055) / 1.055) ** 2.4).reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], ` +
              `0); const foreground = luminance(getComputedStyle(label).color); const background = ` +
              `luminance(getComputedStyle(step).backgroundColor); return (Math.max(foreground, background) + .05) / ` +
              `(Math.min(foreground, background) + .05) >= 4.5; })()`,
          )) === true,
          `SFC ${theme} must expose an editable toolbox and a WCAG AA step label`,
        );
      if (kind === 'sfc')
        assert(
          (await cdp.evaluate(
            `(() => { const steps = ['step_led_on', 'step_led_off'].map((id) => document.querySelector('.react-flow__node[data-id="' + ` +
              `id + '"] .sfc-step-box')); const [initial, regular] = steps.map((step) => step?.getBoundingClientRect()); const actions = ` +
              `['step_led_on', 'step_led_off'].map((id) => document.querySelector('.react-flow__node[data-id="' + id + '"] ` +
              `[data-sfc-actions]')?.getBoundingClientRect()); const footer = [...document.querySelectorAll('.sfc-step-box ` +
              `*')].some((element) => element.textContent?.trim() === 'INITIAL'); return Boolean(initial && regular && ` +
              `actions.every(Boolean)) && getComputedStyle(steps[0]).borderStyle === 'double' && ` +
              `getComputedStyle(steps[1]).borderStyle !== 'double' && initial.width <= 120 && initial.height <= 56 && ` +
              `Math.abs(initial.width - regular.width) < 1 && Math.abs(initial.height - regular.height) < 1 && ` +
              `actions.every((action, index) => Math.abs(action.top + action.height / 2 - ([initial, regular][index].top + [initial, ` +
              `regular][index].height / 2)) < 2) && !footer; })()`,
          )) === true,
          'SFC steps must share compact geometry, use a double initial border, and center every action without an INITIAL footer',
        );
      if (kind === 'sfc') {
        const layout = await cdp.evaluate(
          `(() => { const nodes = (ids) => ids.map((id) => document.querySelector('.react-flow__node[data-id="' + id + '"]')); const ` +
            `[firstStep, secondStep] = nodes(['step_led_on', 'step_led_off']); const [firstTransition, secondTransition] = ` +
            `nodes(['trans_on_to_off', 'trans_off_to_on']); const steps = [firstStep, secondStep].map((node) => ` +
            `node?.querySelector('.sfc-step-box')?.getBoundingClientRect()); const transitions = [firstTransition, ` +
            `secondTransition].map((node) => node?.getBoundingClientRect()); const guards = [firstTransition, ` +
            `secondTransition].map((node) => node?.querySelector('[data-sfc-guard]')?.getBoundingClientRect()); const actions = ` +
            `[firstStep, secondStep].map((node) => node?.querySelector('[data-sfc-actions]')?.getBoundingClientRect()); const ` +
            `bars = [firstTransition, secondTransition].map((node) => ` +
            `node?.querySelector('[title]')?.getBoundingClientRect()); const transitionHandles = [firstTransition, ` +
            `secondTransition].map((node) => [...node.querySelectorAll('.react-flow__handle')].map((handle) => ` +
            `handle.getBoundingClientRect())); const forward = [...document.querySelectorAll('.sfc-edge-forward')]; const returning ` +
            `= [...document.querySelectorAll('.sfc-edge-return')]; const handles = [...document.querySelectorAll('.sfc-step-node ` +
            `.react-flow__handle, .sfc-transition-node .react-flow__handle')]; const noOverlap = (a, b) => a.right <= b.left || ` +
            `b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top; const forwardAligned = forward.length === 3 && ` +
            `forward.every((edge) => { const path = edge.getAttribute('d') ?? ''; return path.split('L').length === 2 && ` +
            `!edge.getAttribute('marker-end'); }); const returnLane = returning.length === 1 && ` +
            `Boolean(returning[0].getAttribute('marker-end')) && Number(returning[0].getAttribute('data-sfc-return-lane')) < ` +
            `steps[0].left && Number(returning[0].getAttribute('data-sfc-return-lane')) < steps[1].left; const annotationsClear = ` +
            `guards.every(Boolean) && actions.every(Boolean) && guards.every((guard, index) => noOverlap(guard, actions[index])); ` +
            `const flowClear = steps.every(Boolean) && transitions.every(Boolean) && steps[0].bottom < transitions[0].top && ` +
            `transitions[0].bottom < steps[1].top && steps[1].bottom < transitions[1].top; const guardPlain = ` +
            `[...document.querySelectorAll('[data-sfc-guard]')].every((guard) => { const style = getComputedStyle(guard); ` +
            `return style.borderWidth === '0px' && style.backgroundColor === 'rgba(0, 0, 0, 0)'; }); const axisAligned = ` +
            `bars.every(Boolean) && transitions.every(Boolean) && bars.every((bar, index) => Math.abs(bar.left + bar.width ` +
            `/ 2 - (transitions[index].left + transitions[index].width / 2)) < 2 && Math.abs(bar.top + bar.height / 2 - ` +
            `(transitions[index].top + transitions[index].height / 2)) < 3 && transitionHandles[index].every((handle) => ` +
            `Math.abs(handle.left + handle.width / 2 - (transitions[index].left + transitions[index].width / 2)) < 2)); return ` +
            `forwardAligned && returnLane && annotationsClear && flowClear && guardPlain && axisAligned && handles.length > 0 && ` +
            `handles.every((handle) => getComputedStyle(handle).opacity === '0'); })()`,
        );
        assert(
          layout === true,
          'SFC must render an aligned IEC spine with unmarked forward flow, a marked left return lane, plain guards, and hidden resting ' +
            'handles',
        );
      }
      await screenshot(`${kind}-${theme}-1366.png`);
    }
  }
  await cdp.command('Emulation.setDeviceMetricsOverride', { width: 1672, height: 941, deviceScaleFactor: 1, mobile: false });
  await waitFor('hero review viewport', async () =>
    (await cdp.evaluate('window.innerWidth === 1672 && window.innerHeight === 941 ? true : undefined')) === true ? true : undefined,
  );
  await setTheme('dark');
  await assertReviewFrame(1672, false);
  await screenshot('hero-repro.png');
  await cdp.command('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
  await cdp.command('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
  await waitFor('forced colors media', async () =>
    (await cdp.evaluate("matchMedia('(forced-colors: active)').matches ? true : undefined")) === true ? true : undefined,
  );
  await waitFor('forced colors viewport', async () =>
    (await cdp.evaluate('window.innerWidth === 1024 && window.innerHeight === 768 ? true : undefined')) === true ? true : undefined,
  );
  await assertReviewFrame(1024, true);
  await screenshot('forced-colors-1024.png');
  await cdp.command('Emulation.setEmulatedMedia', { features: [] });
  await cdp.evaluate(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setTheme('${originalTheme}'))`);
  await waitFor('restored review theme', async () =>
    (await cdp.evaluate(
      `useTheme => document.documentElement.classList.contains('light') === ${
        originalTheme === 'light'
      } && document.documentElement.classList.contains('dark') === ${originalTheme === 'dark'} ? true : undefined`.replace(
        'useTheme => ',
        '',
      ),
    )) === true
      ? true
      : undefined,
  );
  await cdp.command('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  await waitFor('restored review viewport', async () =>
    (await cdp.evaluate('window.innerWidth === 1366 && window.innerHeight === 768 ? true : undefined')) === true ? true : undefined,
  );
}

async function captureLearnReviewScreens(cdp: Cdp, reviewDir: string): Promise<void> {
  mkdirSync(reviewDir, { recursive: true });
  await cdp.evaluate(
    `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { window.__zplcSmoke.learnReviewOriginal = { theme: ` +
      `useIDEStore.getState().theme, tab: useIDEStore.getState().activeConsoleTab }; })`,
  );
  const original = await waitFor('Learn review state', async () => {
    const value = (await cdp.evaluate('window.__zplcSmoke?.learnReviewOriginal')) as { theme?: unknown; tab?: unknown } | undefined;
    return value && (value.theme === 'light' || value.theme === 'dark' || value.theme === 'system') && typeof value.tab === 'string'
      ? { theme: value.theme, tab: value.tab }
      : undefined;
  });
  const setTheme = async (theme: 'light' | 'dark') => {
    await cdp.evaluate(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setTheme('${theme}'))`);
    await waitFor(`${theme} Learn theme`, async () =>
      (await cdp.evaluate(`document.documentElement.classList.contains('${theme}') ? true : undefined`)) === true ? true : undefined,
    );
  };
  const screenshot = async (name: string) => {
    const result = (await cdp.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })) as { data?: string };
    assert(typeof result.data === 'string' && result.data.length > 0, `Learn screenshot ${name} was not returned`);
    writeFileSync(join(reviewDir, name), Buffer.from(result.data, 'base64'));
  };
  await cdp.command('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  // The lessons are checked in Spanish; the application language is `auto` now (UX-029), so the run asks for it.
  await cdp.evaluate(
    `import('/src/store/useAppSettings.ts').then(({ useAppSettings }) => useAppSettings.getState().update({ language: 'es', ` +
      `unlockAllLessons: true })).then(() => import('/src/learn/learnUi.ts')).then(({ useLearnUi }) => ` +
      `useLearnUi.getState().select('motor-start-stop-safe'))`,
  );
  await cdp.evaluate(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setActiveConsoleTab('learn'))`);
  await waitFor('Learn panel', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Arranque y parada seguros') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  const assertLesson = async (title: string, copy: string, details = 6) =>
    assert(
      (await cdp.evaluate(
        `(() => { const panel = document.getElementById('console-panel-learn'); const controls = ` +
          `[...document.querySelectorAll('#console-panel-learn button')]; return Boolean(panel) && document.body.scrollWidth <= ` +
          `window.innerWidth && panel.textContent?.includes(${JSON.stringify(title)}) && controls.some((button) => ` +
          `button.textContent?.includes(${JSON.stringify(copy)})) && [...document.querySelectorAll('#console-panel-learn ` +
          `details')].length === ${details}; })()`,
      )) === true,
      `Learn ${title} is clipped or incomplete`,
    );
  const selectLesson = async (label: string) => {
    assert(
      (await cdp.evaluate(
        `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() ` +
          `=== ${JSON.stringify(label)} || item.textContent?.trim().startsWith(${JSON.stringify(label + ' (')})); if (!button || ` +
          `button.disabled) return false; button.click(); return true; })()`,
      )) === true,
      `Learn lesson selector ${label} is unavailable`,
    );
  };
  await assertLesson('Arranque y parada seguros', 'Copiar ejemplo Arranque y parada seguros');
  await selectLesson('Cruce peatonal y estados seguros');
  await waitFor('Spanish pedestrian Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Cruce peatonal y estados seguros') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Cruce peatonal y estados seguros', 'Copiar ejemplo Cruce peatonal y estados seguros');
  await screenshot('learn-pedestrian-es-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'English'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('English pedestrian Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Pedestrian crossing and safe states') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Pedestrian crossing and safe states', 'Copy Pedestrian crossing and safe states example');
  await screenshot('learn-pedestrian-en-1366.png');
  await selectLesson('Tank level, faults, and reset');
  await waitFor('English tank Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Tank level, faults, and reset') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Tank level, faults, and reset', 'Copy Tank level, faults, and reset example');
  await screenshot('learn-tank-en-1366.png');
  await selectLesson('Conveyor classification and safe jam');
  await waitFor('English conveyor Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Conveyor classification and safe jam') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Conveyor classification and safe jam', 'Copy Conveyor classification and safe jam example');
  await screenshot('learn-conveyor-en-1366.png');
  await selectLesson('Reproducible diagnosis: two parts, one decision');
  await waitFor('English two-parts conveyor Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Reproducible diagnosis: two parts, one decision') ? true : ` +
        `undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Reproducible diagnosis: two parts, one decision', 'Copy Reproducible diagnosis: two parts, one decision example');
  assert(
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('AT@30 Belt=true/Diverter=true, AT@70 ` +
        `Belt=true/Diverter=false') && document.getElementById('console-panel-learn')?.textContent?.includes('Tests provide native POSIX ` +
        `host runtime evidence with scenario-scheduled inputs; they are not physical sensors or parts, target timing, hardware, HIL, ` +
        `or certification evidence.')`,
    )) === true,
    'English two-parts conveyor Learn calendar or host-only scope is missing',
  );
  await screenshot('learn-conveyor-two-parts-en-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'Español'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('Spanish two-parts conveyor Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Diagnóstico reproducible: dos piezas, una decisión') ? ` +
        `true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson(
    'Diagnóstico reproducible: dos piezas, una decisión',
    'Copiar ejemplo Diagnóstico reproducible: dos piezas, una decisión',
  );
  assert(
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('AT@30 Belt=true/Diverter=true, AT@70 ` +
        `Belt=true/Diverter=false') && document.getElementById('console-panel-learn')?.textContent?.includes('La evidencia de Tests es ` +
        `del runtime nativo POSIX host con inputs programados por escenario; no es evidencia de sensores ni piezas físicas, timing de ` +
        `target, hardware, HIL ni certificación.')`,
    )) === true,
    'Spanish two-parts conveyor Learn calendar or host-only scope is missing',
  );
  await screenshot('learn-conveyor-two-parts-es-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'English'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('restored English two-parts conveyor Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Reproducible diagnosis: two parts, one decision') ? true : ` +
        `undefined`,
    )) === true
      ? true
      : undefined,
  );
  await selectLesson('TON oscillator and output feedback');
  await waitFor('English Blinky Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('TON oscillator and output feedback') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('TON oscillator and output feedback', 'Copy TON oscillator and output feedback example');
  await screenshot('learn-blinky-en-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'Español'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('Spanish Blinky Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Oscilador TON y realimentación de salida') ? true : ` +
        `undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Oscilador TON y realimentación de salida', 'Copiar ejemplo Oscilador TON y realimentación de salida');
  await screenshot('learn-blinky-es-1366.png');
  await selectLesson('Orden, realimentación y velocidad');
  await waitFor('Spanish motor plant Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Orden, realimentación y velocidad') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Orden, realimentación y velocidad', 'Copiar ejemplo Orden, realimentación y velocidad');
  assert(
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('La evidencia de Tests es determinística del host nativo ` +
        `POSIX y de la planta discreta; no es evidencia de motor físico, hardware, HIL ni certificación.')`,
    )) === true,
    'Spanish Motor Plant Learn scope is not host-only',
  );
  await screenshot('learn-motor-plant-es-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'English'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('English motor plant Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Command, feedback, and speed') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Command, feedback, and speed', 'Copy Command, feedback, and speed example');
  assert(
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Tests provide deterministic native POSIX host and ` +
        `discrete-plant evidence only; they are not physical-motor, hardware, HIL, or certification evidence.')`,
    )) === true,
    'English Motor Plant Learn scope is not host-only',
  );
  await screenshot('learn-motor-plant-en-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'Español'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('restored Spanish motor plant Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Orden, realimentación y velocidad') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await selectLesson('Flancos y contador de pulsos');
  await waitFor('Spanish edge counter Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Flancos y contador de pulsos') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Flancos y contador de pulsos', 'Copiar ejemplo Flancos y contador de pulsos');
  assert(
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('La evidencia de Tests es del host nativo POSIX; no es ` +
        `evidencia de sensor físico, rebote, hardware, HIL ni certificación.')`,
    )) === true,
    'Spanish Edge Counter Learn scope is not host-only',
  );
  await screenshot('learn-edge-counter-es-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'English'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('English edge counter Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Edges and pulse counter') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Edges and pulse counter', 'Copy Edges and pulse counter example');
  assert(
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Tests provide native POSIX host evidence only; they are ` +
        `not physical-sensor, bounce, hardware, HIL, or certification evidence.')`,
    )) === true,
    'English Edge Counter Learn scope is not host-only',
  );
  await screenshot('learn-edge-counter-en-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'Español'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('restored Spanish edge counter Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Flancos y contador de pulsos') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await selectLesson('Ciclo de escaneo y memoria de un ciclo');
  await waitFor('Spanish scan snapshot Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Ciclo de escaneo y memoria de un ciclo') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Ciclo de escaneo y memoria de un ciclo', 'Copiar ejemplo Ciclo de escaneo y memoria de un ciclo', 7);
  assert(
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('La evidencia de Tests es del runtime nativo POSIX host con ` +
        `una única tarea de 10 ms; no demuestra timing de target, snapshot bajo interrupciones físicas, rebote eléctrico, HIL ni ` +
        `certificación.')`,
    )) === true,
    'Spanish Scan Snapshot Learn scope is not host-only',
  );
  await screenshot('learn-scan-snapshot-es-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'English'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('English scan snapshot Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Scan cycle and one-scan memory') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Scan cycle and one-scan memory', 'Copy Scan cycle and one-scan memory example', 7);
  assert(
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Tests provide native POSIX host runtime evidence with one ` +
        `10 ms task; they do not establish target timing, snapshots under physical interrupts, electrical bounce, HIL, or certification.')`,
    )) === true,
    'English Scan Snapshot Learn scope is not host-only',
  );
  await screenshot('learn-scan-snapshot-en-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'Español'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('restored Spanish scan snapshot Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Ciclo de escaneo y memoria de un ciclo') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await selectLesson('Assertions temporales y falla por atasco');
  await waitFor('Spanish temporal assertions Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Assertions temporales y falla por atasco') ? true : ` +
        `undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Assertions temporales y falla por atasco', 'Copiar ejemplo Assertions temporales y falla por atasco');
  assert(
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('La evidencia de Tests es del runtime nativo POSIX host y ` +
        `de la planta discreta; el atasco inyectado no es una falla física, despeje físico, timing de target, HIL ni certificación.')`,
    )) === true,
    'Spanish temporal assertions Learn scope is not host-only',
  );
  await screenshot('learn-temporal-assertions-es-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'English'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('English temporal assertions Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Temporal assertions and jam fault') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  await assertLesson('Temporal assertions and jam fault', 'Copy Temporal assertions and jam fault example');
  assert(
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Tests provide native POSIX host runtime and discrete-plant ` +
        `evidence only; the injected jam is not a physical fault, physical clearance, target timing, HIL, or certification evidence.')`,
    )) === true,
    'English temporal assertions Learn scope is not host-only',
  );
  await screenshot('learn-temporal-assertions-en-1366.png');
  await cdp.evaluate(
    `(() => { const button = [...document.querySelectorAll('#console-panel-learn button')].find((item) => item.textContent?.trim() === ` +
      `'Español'); if (!button || button.disabled) return false; button.click(); return true; })()`,
  );
  await waitFor('restored Spanish temporal assertions Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Assertions temporales y falla por atasco') ? true : ` +
        `undefined`,
    )) === true
      ? true
      : undefined,
  );
  await selectLesson('Arranque y parada seguros');
  await waitFor('restored Spanish motor Learn lesson', async () =>
    (await cdp.evaluate(
      `document.getElementById('console-panel-learn')?.textContent?.includes('Arranque y parada seguros') ? true : undefined`,
    )) === true
      ? true
      : undefined,
  );
  for (const theme of ['light', 'dark'] as const) {
    await setTheme(theme);
    await Bun.sleep(250);
    await assertLesson('Arranque y parada seguros', 'Copiar ejemplo Arranque y parada seguros');
    assert(
      (await cdp.evaluate(
        `(() => [...document.querySelectorAll('#console-panel-learn button')].some((button) => button.textContent?.includes('Abrir ` +
          `Tests')))()`,
      )) === true,
      `Learn ${theme} must expose Tests`,
    );
    await screenshot(`learn-${theme}-1366.png`);
  }
  await cdp.evaluate(
    `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { ` +
      `useIDEStore.getState().setTheme('${original.theme}'); useIDEStore.getState().setActiveConsoleTab(${JSON.stringify(
        original.tab,
      )}); })`,
  );
  await cdp.command('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
}

async function captureRecordedPlantReviewScreens(
  cdp: Cdp,
  reviewDir: string,
  name: string,
  matrixLabel: string,
  recordedSelector = `[data-recorded-${name}-plant]`,
): Promise<void> {
  mkdirSync(reviewDir, { recursive: true });
  await cdp.evaluate(
    `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { window.__zplcSmoke.recordedPlantTheme = ` +
      `useIDEStore.getState().theme; })`,
  );
  const originalTheme = await waitFor(`${name} review theme`, async () => {
    const theme = await cdp.evaluate('window.__zplcSmoke?.recordedPlantTheme');
    return theme === 'light' || theme === 'dark' || theme === 'system' ? theme : undefined;
  });
  const setTheme = async (theme: 'light' | 'dark') => {
    await cdp.evaluate(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setTheme('${theme}'))`);
    await waitFor(`${theme} ${name} review theme`, async () =>
      (await cdp.evaluate(`document.documentElement.classList.contains('${theme}') ? true : undefined`)) === true ? true : undefined,
    );
  };
  const screenshot = async (name: string) => {
    const result = (await cdp.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })) as { data?: string };
    assert(typeof result.data === 'string' && result.data.length > 0, `${name} screenshot was not returned`);
    writeFileSync(join(reviewDir, name), Buffer.from(result.data, 'base64'));
  };

  for (const theme of ['light', 'dark'] as const) {
    await setTheme(theme);
    await cdp.evaluate(
      `document.querySelector(${JSON.stringify(`[aria-label="${matrixLabel}"]`)})?.scrollIntoView({ block: 'center', inline: 'nearest' })`,
    );
    await Bun.sleep(250);
    assert(
      (await cdp.evaluate(
        `(() => {
      const region = document.querySelector(${JSON.stringify(`[aria-label="${matrixLabel}"]`)});
      const plant = document.querySelector(${JSON.stringify(recordedSelector)});
      const rect = region?.getBoundingClientRect();
      const plantRect = plant?.getBoundingClientRect();
      const complete = ${name === 'conveyor'} ? ['Belt command', 'Diverter command', 'Fault lamp', 'Classified count', 'Classifier ` +
          `sensor', 'Metal sensor', 'Diverter sensor', 'Jam sensor', 'Recorded native POSIX scenario result — not live runtime, ` +
          `hardware, ` +
          `or HIL evidence.'].every((label) => plant?.textContent?.includes(label))
        && Boolean(plantRect && plantRect.left >= 0 && plantRect.right <= window.innerWidth && plantRect.top >= 0 && plantRect.bottom <= ` +
          `window.innerHeight)
        : ${name === 'pedestrian'} ? ['Vehicle', 'Pedestrian', 'Request', 'Plant', 'Recorded native POSIX scenario result — not live ` +
          `runtime, hardware, or HIL evidence.'].every((label) => plant?.textContent?.includes(label))
          && Boolean(plantRect && plantRect.left >= 0 && plantRect.right <= window.innerWidth && plantRect.top >= 0 && plantRect.bottom ` +
          `<= window.innerHeight)
          : ${name === 'tank'} ? ['Pump', 'Alarm', 'Recorded native POSIX scenario result — not live runtime, hardware, or HIL ` +
          `evidence.'].every((label) => plant?.textContent?.includes(label))
            && Boolean(plantRect && plantRect.left >= 0 && plantRect.right <= window.innerWidth && plantRect.top >= 0 && ` +
          `plantRect.bottom <= window.innerHeight)
          : true;
      return Boolean(plant?.checkVisibility() && rect && rect.left >= 0 && rect.right <= window.innerWidth && rect.top >= 0 && ` +
          `rect.bottom <= window.innerHeight && document.body.scrollWidth <= window.innerWidth && region.scrollWidth >= ` +
          `region.clientWidth ` +
          `&& complete);
    })()`,
      )) === true,
      `${name} ${theme} review frame is clipped or overflows the viewport`,
    );
    await screenshot(`${name}-plant-${theme}-1366.png`);
  }
  await cdp.evaluate(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setTheme('${originalTheme}'))`);
}

const invalidProgram = 'PROGRAM Motor\n@\nEND_PROGRAM';
const reviewVisualSources = {
  fbd: readFileSync(join(import.meta.dir, '..', 'projects', 'blinky_fbd', 'src', 'main.fbd.json'), 'utf8'),
  ld: readFileSync(join(import.meta.dir, '..', 'projects', 'blinky', 'src', 'main.ld.json'), 'utf8'),
  sfc: readFileSync(join(import.meta.dir, '..', 'projects', 'blinky_sfc', 'src', 'main.sfc.json'), 'utf8'),
};

/** Serialize only the structured-clone payload exposed by the production IPC handler. */
function canonicalCompileEnvelope(result: CompilerCompileResult): Record<string, unknown> {
  if (!result.ok || !result.zplcFile || !result.bytecode || !result.assembly || !result.debugMap) {
    throw new Error('Golden canonical compile did not return its private artifact payload');
  }
  const zplcEvidence = result.evidence.artifacts.find((artifact) => artifact.kind === 'zplc');
  if (!zplcEvidence || zplcEvidence.byteLength !== result.zplcFile.byteLength) {
    throw new Error('Golden canonical compile evidence does not describe its .zplc artifact');
  }
  return {
    ok: true,
    summary: { name: result.summary.name, taskCount: result.summary.taskCount, codeSize: result.summary.codeSize },
    artifact: {
      zplcFile: Array.from(result.zplcFile),
      bytecode: Array.from(result.bytecode),
      assembly: result.assembly,
      debugMap: result.debugMap,
    },
    zplcEvidence,
  };
}

function pageSeed(
  passedResult: Extract<TestRunResult, { ok: true }>,
  compileEnvelope: Record<string, unknown>,
  initialProgram = invalidProgram,
  modified = true,
): string {
  return (
    `(() => {
    const passed = ${JSON.stringify(passedResult)};
    const canonicalCompile = ${JSON.stringify(compileEnvelope)};
    canonicalCompile.artifact.zplcFile = new Uint8Array(canonicalCompile.artifact.zplcFile);
    canonicalCompile.artifact.bytecode = new Uint8Array(canonicalCompile.artifact.bytecode);
    const trace = passed.evidence.artifacts.find((artifact) => artifact.kind === 'trace');
    const failed = () => ({ ok: false, evidence: { schemaVersion: 1, operation: 'test', outcome: 'failed', diagnostics: [{ code: ` +
    `'SCENARIO_ASSERTION_FAILED', path: 'tests/motor-start-stop.scenario.json' }], artifacts: passed.evidence.artifacts }, preview: { ` +
    `schemaVersion: 1, backend: 'native-posix', mode: 'logical-cyclic-task-set-scan', traceEvidenceSha256: trace.sha256, ` +
    `totalScenarioCount: 1, scenarios: [{ id: 'MotorStartStop', path: 'tests/motor-start-stop.scenario.json', passed: false, ` +
    `totalSamples: 2, totalSignals: 1, totalAssertions: 1, truncated: false, assertions: [{ kind: 'WITHIN', passed: false, atMs: ` +
    `10 }], samples: [{ atMs: 0, outputs: { 'Motor.Forward': false } }, { atMs: 10, outputs: { 'Motor.Forward': false } }] }] ` +
    `} });
    const safety = () => ({ ok: true, summary: { configured: true, declared: [{ outputs: ['Motor.Forward', 'Motor.Reverse'] }], covered: ` +
    `[{ outputs: ['Motor.Forward', 'Motor.Reverse'] }], uncovered: [] }, evidence: { schemaVersion: 1, operation: 'safety-check', ` +
    `outcome: 'passed', diagnostics: [], artifacts: [] } });
    const boardIds = ['rpi_pico', 'waveshare_rp2040_zero', 'nucleo_h743zi', 'stm32f746g_disco', 'arduino_giga_r1', 'esp32s3_devkitc'];
    const toolchain = (ready) => ({ ok: ready, summary: { scope: 'local-firmware-build-prerequisites', ready, checks: ` +
    `['repository-manifest', 'west', 'python3', 'cmake', 'ninja', 'zephyr-base', 'zephyr-sdk', 'arm-toolchain', ` +
    `'xtensa-toolchain'].map((id) => ({ id, status: ready || id !== 'west' ? 'ready' : 'missing' })), boards: boardIds.map((ideId) ` +
    `=> ({ ideId, zephyrBoard: ideId, validationLevel: 'cross-build' })) }, evidence: { schemaVersion: 1, operation: ` +
    `'toolchain-inspect', outcome: ready ? 'passed' : 'failed', diagnostics: ready ? [] : [{ code: 'TOOLCHAIN_WEST_MISSING', ` +
    `message: 'Toolchain prerequisite is unavailable' }], artifacts: [] } });
    const build = () => ({ ok: true, summary: { schemaVersion: 1, scope: 'local-ephemeral-cross-build', sourceIdentity: 'unverified', ` +
    `board: { boardId: 'do-not-render', ideId: 'rpi_pico', zephyrBoard: 'rpi_pico', validationLevel: 'cross-build' }, artifact: { ` +
    `kind: 'firmware-elf', sha256: 'a'.repeat(64), byteLength: 52 }, output: { stdoutBytes: 0, stderrBytes: 0, truncated: false } }, ` +
    `evidence: { schemaVersion: 1, operation: 'firmware-build', outcome: 'passed', diagnostics: [], artifacts: [{ kind: ` +
    `'firmware-elf', sha256: 'a'.repeat(64), byteLength: 52 }] } });
    const cancelled = () => ({ ok: false, evidence: { schemaVersion: 1, operation: 'firmware-build', outcome: 'failed', diagnostics: [{ ` +
    `code: 'FIRMWARE_BUILD_CANCELLED', message: 'Firmware build is unavailable' }], artifacts: [] } });
    window.__zplcSmoke = { mode: 'passed', toolchainReady: false, buildMode: 'success', deferToolchain: false, toolchainResult: ` +
    `toolchain, compileCalls: 0, registerCalls: 0, runRequests: [] };
    window.electronAPI = { isElectron: true, platform: 'linux', getAppInfo: async () => ({ version: 'smoke', platform: 'linux', arch: ` +
    `'x64', isPackaged: false }), workspaceTests: { registerProjectFile: async (file) => { window.__zplcSmoke.registerCalls += 1; ` +
    `return file instanceof File && file.name === 'zplc.json' && file.size > 0 ? { workspaceId: 'opaque-workspace-capability' } : ` +
    `null; }, compile: async (request) => { window.__zplcSmoke.compileCalls += 1; return request?.workspaceId === ` +
    `'opaque-workspace-capability' ? canonicalCompile : { ok: false, evidence: { outcome: 'failed', diagnostics: [], artifacts: ` +
    `[] } }; }, run: async (request) => { window.__zplcSmoke.runRequests.push(request); if (request?.workspaceId !== ` +
    `'opaque-workspace-capability') return { ok: false, evidence: { outcome: 'failed', diagnostics: [], artifacts: [] } }; ` +
    `if (request?.scenarioId) return { ...passed, evidence: { ...passed.evidence, operation: 'scenario-run' } }; return ` +
    `window.__zplcSmoke.mode === 'failed' ? failed() : window.__zplcSmoke.mode === 'malformed' ? { ...passed, preview: { ` +
    `...passed.preview, secret: 'do-not-render' } } : passed; }, safetyCheck: async (request) => request?.workspaceId === ` +
    `'opaque-workspace-capability' ? window.__zplcSmoke.safetyMode === 'malformed' ? { ...safety(), secret: 'do-not-render' } : ` +
    `safety() : { ok: false, evidence: { schemaVersion: 1, operation: 'safety-check', outcome: 'failed', diagnostics: [{ code: ` +
    `'WORKSPACE_INVALID' }], artifacts: [] } }, cancel: async () => ({ requested: true }) }, toolchain: { inspect: async () => { ` +
    `window.__zplcSmoke.toolchainCalls = (window.__zplcSmoke.toolchainCalls || 0) + 1; if (window.__zplcSmoke.deferToolchain) ` +
    `return await new Promise((resolve) => { window.__zplcSmoke.resolveToolchain = resolve; }); return ` +
    `toolchain(window.__zplcSmoke.toolchainReady); } }, firmwareBuild: { start: async () => { ` +
    `window.__zplcSmoke.buildCalls = (window.__zplcSmoke.buildCalls || 0) + 1; if (window.__zplcSmoke.buildMode === 'malformed') return ` +
    `{ ...build(), secret: 'do-not-render' }; if (window.__zplcSmoke.buildMode === 'active') return await new Promise((resolve) => { ` +
    `window.__zplcSmoke.resolveBuild = resolve; }); return build(); }, cancel: async () => { window.__zplcSmoke.cancelCalls = ` +
    `(window.__zplcSmoke.cancelCalls || 0) + 1; window.__zplcSmoke.resolveBuild?.(cancelled()); return { requested: true }; } } };
    import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => import('/src/types/index.ts').then(({ DEFAULT_ZPLC_CONFIG }) => {
      const file = { id: 'motor-st', name: 'Motor.st', path: 'src/Motor.st', language: 'ST', ` +
    `content: ${JSON.stringify(initialProgram)}, isModified: ${modified}, parentPath: 'src' };
      const auxiliary = { id: 'aux-st', name: 'Aux.st', path: 'src/Aux.st', language: 'ST', content: 'PROGRAM Aux\\nEND_PROGRAM', ` +
    `isModified: false, parentPath: 'src' };
      const visuals = ${JSON.stringify(reviewVisualSources)};
      const fbd = { id: 'blinky-fbd', name: 'main.fbd.json', path: 'src/main.fbd.json', language: 'FBD', content: visuals.fbd, ` +
    `isModified: false, parentPath: 'src' };
      const ld = { id: 'blinky-ld', name: 'main.ld.json', path: 'src/main.ld.json', language: 'LD', content: visuals.ld, isModified: ` +
    `false, parentPath: 'src' };
      const sfc = { id: 'blinky-sfc', name: 'main.sfc.json', path: 'src/main.sfc.json', language: 'SFC', content: visuals.sfc, ` +
    `isModified: false, parentPath: 'src' };
      const config = { ...DEFAULT_ZPLC_CONFIG, schemaVersion: 2, name: 'Studio smoke', version: '2.0.0', target: { board: 'rpi_pico' }, ` +
    `tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: 10, priority: 1, programs: ['Motor.st'] }] };
      useIDEStore.setState({ isProjectOpen: true, projectName: 'Studio smoke', projectConfig: config, projectSession: 7, ` +
    `projectConfigDirty: false, directoryHandle: null, fileTree: { id: 'root', name: 'Studio smoke', type: 'directory', path: '', ` +
    `isExpanded: true, children: [{ id: 'src', name: 'src', type: 'directory', path: 'src', isExpanded: true, children: [{ id: ` +
    `'motor-st', name: 'Motor.st', type: 'file', path: 'src/Motor.st', language: 'ST' }, { id: 'aux-st', name: 'Aux.st', type: ` +
    `'file', path: 'src/Aux.st', language: 'ST' }] }] }, loadedFiles: new Map([['motor-st', file], ['aux-st', auxiliary], ` +
    `['blinky-fbd', fbd], ['blinky-ld', ld], ['blinky-sfc', sfc]]), activeFileId: 'motor-st', openTabs: ['motor-st'], ` +
    `activeConsoleTab: 'problems', isConsoleCollapsed: false, consoleHeight: 320, compilerMessages: [], ` +
    `compilerMessagesChecked: false, compilerRunId: 11, workspaceScenarioLink: null });
      window.__zplcSmoke.getState = () => { const state = useIDEStore.getState(); return { activeFileId: state.activeFileId, openTabs: ` +
    `state.openTabs, isProjectOpen: state.isProjectOpen }; };
      window.__zplcSmoke.getBuildState = () => ({ evidence: useIDEStore.getState().canonicalWorkspaceBuildEvidence });
      window.__zplcSmoke.getFileContent = (fileId) => useIDEStore.getState().loadedFiles.get(fileId)?.content;
      window.__zplcSmoke.ready = true;
    }));
  })()`
  );
}

async function main(): Promise<void> {
  const goldenRoot = join(import.meta.dir, '..', 'projects', 'motor_start_stop');
  const motorPlantRoot = join(import.meta.dir, '..', 'projects', 'motor_plant');
  const conveyorRoot = join(import.meta.dir, '..', 'projects', 'conveyor_01');
  const pedestrianRoot = join(import.meta.dir, '..', 'projects', 'pedestrian_crossing');
  const tankRoot = join(import.meta.dir, '..', 'projects', 'tank_level');
  const [golden, compiledGolden, motorPlant, conveyor, pedestrian, tank] = await Promise.all([
    testsRun(goldenRoot),
    compilerCompile(goldenRoot),
    testsRun(motorPlantRoot),
    testsRun(conveyorRoot),
    testsRun(pedestrianRoot),
    testsRun(tankRoot),
  ]);
  if (!golden.ok)
    throw new Error(
      `Golden native POSIX test failed: ${
        golden.evidence.diagnostics
          .slice(0, 3)
          .map((diagnostic) => diagnostic.code)
          .join(', ') || 'unknown diagnostic'
      }`,
    );
  if (!motorPlant.ok)
    throw new Error(
      `Motor plant native POSIX test failed: ${
        motorPlant.evidence.diagnostics
          .slice(0, 3)
          .map((diagnostic) => diagnostic.code)
          .join(', ') || 'unknown diagnostic'
      }`,
    );
  if (!conveyor.ok)
    throw new Error(
      `Conveyor native POSIX test failed: ${
        conveyor.evidence.diagnostics
          .slice(0, 3)
          .map((diagnostic) => diagnostic.code)
          .join(', ') || 'unknown diagnostic'
      }`,
    );
  if (!pedestrian.ok)
    throw new Error(
      `Pedestrian crossing native POSIX test failed: ${
        pedestrian.evidence.diagnostics
          .slice(0, 3)
          .map((diagnostic) => diagnostic.code)
          .join(', ') || 'unknown diagnostic'
      }`,
    );
  if (!tank.ok)
    throw new Error(
      `Tank level native POSIX test failed: ${
        tank.evidence.diagnostics
          .slice(0, 3)
          .map((diagnostic) => diagnostic.code)
          .join(', ') || 'unknown diagnostic'
      }`,
    );
  const compileEnvelope = canonicalCompileEnvelope(compiledGolden);
  const testedProgram = golden.evidence.artifacts.find((artifact) => artifact.kind === 'zplc');
  const compiledProgram = compiledGolden.ok ? compiledGolden.evidence.artifacts.find((artifact) => artifact.kind === 'zplc') : undefined;
  if (
    !testedProgram ||
    !compiledProgram ||
    testedProgram.sha256 !== compiledProgram.sha256 ||
    testedProgram.byteLength !== compiledProgram.byteLength
  ) {
    throw new Error('Golden canonical compile does not match the .zplc artifact used by native POSIX scenarios');
  }
  const validProgram = readFileSync(join(goldenRoot, 'src', 'Motor.st'), 'utf8');
  const tempRoot = mkdtempSync(join(tmpdir(), 'zplc-studio-smoke-'));
  let vite: OwnedProcess | undefined;
  let browser: OwnedProcess | undefined;
  let cdp: Cdp | undefined;
  // `navigate` replaces the session from inside a closure, so the flow reads it through this accessor.
  const page = (): Cdp => {
    if (!cdp) throw new Error('The Chromium DevTools session is not connected');
    return cdp;
  };
  const browserErrors: string[] = [];
  try {
    const vitePort = await freePort();
    vite = Bun.spawn([process.execPath, 'run', 'vite', '--host', HOST, '--port', String(vitePort), '--strictPort'], {
      cwd: import.meta.dir + '/..',
      stdout: 'ignore',
      stderr: 'ignore',
    });
    await waitFor('Vite', async () => ((await fetch(`http://${HOST}:${vitePort}/`).catch(() => null))?.ok ? true : undefined));
    let navigation = 0;
    const closeRenderer = async () => {
      if (cdp) {
        browserErrors.push(...cdp.errors);
        cdp.close();
        cdp = undefined;
      }
      await stop(browser);
      browser = undefined;
    };
    const navigate = async (description: string) => {
      const url = `http://${HOST}:${vitePort}/?zplcSmokeNavigation=${++navigation}`;
      await closeRenderer();
      const profile = join(tempRoot, `profile-${navigation}`);
      browser = Bun.spawn(
        [
          chromium(),
          '--remote-debugging-port=0',
          `--user-data-dir=${profile}`,
          '--headless=new',
          '--disable-gpu',
          '--disable-dev-shm-usage',
          url,
        ],
        { stdout: 'ignore', stderr: 'ignore' },
      );
      const debugPort = await waitFor(`${description} Chromium DevTools port`, () => {
        const activePort = join(profile, 'DevToolsActivePort');
        if (!existsSync(activePort)) return undefined;
        const port = Number(readFileSync(activePort, 'utf8').split(/\r?\n/, 1)[0]);
        return Number.isInteger(port) && port > 0 ? port : undefined;
      });
      const target = await waitFor(`${description} Chromium DevTools`, async () => {
        const targets: Array<{ type?: string; url?: string; webSocketDebuggerUrl?: string }> = await fetch(
          `http://${HOST}:${debugPort}/json/list`,
        )
          .then((response) => response.json() as Promise<Array<{ type?: string; url?: string; webSocketDebuggerUrl?: string }>>)
          .catch(() => []);
        return targets.find((item) => item.type === 'page' && item.url === url && item.webSocketDebuggerUrl)?.webSocketDebuggerUrl;
      });
      cdp = await Cdp.connect(target);
      await cdp.command('Runtime.enable');
      await cdp.command('Log.enable');
      await cdp.command('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
      await cdp.command('Page.enable');
      await waitFor(description, async () =>
        (await cdp!.evaluate(
          `location.href === ${JSON.stringify(url)} && performance.getEntriesByType('navigation').some((entry) => entry.name ` +
            `=== ${JSON.stringify(url)}) && document.readyState === 'complete' ? true : undefined`,
        )) === true
          ? true
          : undefined,
      );
    };
    // A fresh page, seeded and waited for until the toolbar is drawn. Chromium aborts a page's module loads when the host's
    // network changes (net::ERR_NETWORK_CHANGED, as when a container's virtual link comes and goes), and the app then never
    // mounts: such a page is dropped with its errors and loaded again, as src/test/browser.ts does. Any other failure, or a
    // third aborted load, still fails the smoke.
    const seeded = async (prefix: string, script: string, beforeSeed?: () => Promise<void>) => {
      for (let attempt = 1; ; attempt += 1) {
        try {
          await navigate(`${prefix}document load`);
          await beforeSeed?.();
          await page().evaluate(script);
          await waitFor(`${prefix}renderer seed`, async () =>
            (await page().evaluate('window.__zplcSmoke?.ready ? true : undefined')) === true ? true : undefined,
          );
          await waitFor(`${prefix}Studio toolbar`, async () =>
            (await page().evaluate("document.querySelectorAll('button').length > 0 ? true : undefined")) === true ? true : undefined,
          );
          return;
        } catch (error) {
          if (attempt >= 3 || !cdp?.errors.some((text) => text.includes('net::ERR_NETWORK_CHANGED'))) throw error;
          cdp.errors.splice(0);
        }
      }
    };
    // Another document: a fresh page seeded with the result of one scenario.
    const seed = async (name: string, result: Extract<TestRunResult, { ok: true }>, initialProgram?: string, modified?: boolean) => {
      await seeded(`${name} `, pageSeed(result, compileEnvelope, initialProgram, modified));
    };
    // A run request is the opaque workspace and, for one scenario, its id; the shown-project bridge adds the id of the folder
    // the window shows (IDE-002, src/ipc/shownProjectBridge.ts), which is the empty string on a page that has no folder.
    const assertRunRequests = async (scenarioId: string, message: string) => {
      const requests = await page().evaluate('window.__zplcSmoke.runRequests');
      assert(
        JSON.stringify(requests) ===
          JSON.stringify([
            { workspaceId: 'opaque-workspace-capability', rootId: '' },
            { workspaceId: 'opaque-workspace-capability', scenarioId, rootId: '' },
          ]),
        `${message}: ${JSON.stringify(requests)}`,
      );
    };
    const reviewDir = process.env.ZPLC_STUDIO_REVIEW_DIR?.trim();
    await seeded('', pageSeed(golden, compileEnvelope), async () => {
      assert((await page().evaluate('window.innerWidth === 1366 && window.innerHeight === 768')) === true, 'Viewport is not 1366x768');
      if (reviewDir) await captureWelcomeReviewScreens(page(), reviewDir);
    });
    assert(
      (await page().evaluate(
        `(() => { const bar = document.querySelector('[aria-label="Operational status"]'); const live = ` +
          `bar?.querySelectorAll('[role="status"][aria-live="polite"][aria-atomic="true"]') ?? []; return Boolean(bar) && ` +
          `/simulation/i.test(bar?.querySelector('[data-connection]')?.textContent ?? '') && ` +
          `[...live].some((region) => region.getAttribute('data-connection') === null && region.textContent?.trim()) && ` +
          `bar.querySelectorAll('[data-status-line]').length === 1 && ` +
          `bar.getBoundingClientRect().width <= 1366 && !bar?.hasAttribute('aria-live') && live.length === 2 && ` +
          `[...live].some((region) => region.getAttribute('data-connection') !== null) && [...live].every((region) => ` +
          `!region.textContent?.includes('cycles') && !region.textContent?.includes('overruns')); })()`,
      )) === true,
      'Operational status must announce only the connection and the state, and no counters, at 1366x768',
    );
    if (reviewDir) {
      await captureReviewScreens(page(), reviewDir);
      await seeded('review reset ', pageSeed(golden, compileEnvelope));
      assert(
        (await page().evaluate(
          `document.querySelector('[aria-label="Operational status"]')?.textContent?.includes('No runtime session')`,
        )) === true,
        'Review capture reset did not restore the disconnected smoke workbench',
      );
      await captureLearnReviewScreens(page(), reviewDir);
    }
    await page().evaluate(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const state = useIDEStore.getState(); useIDEStore.setState({ ` +
        `debug: { ...state.debug, forcedValues: new Map([['Motor.Forward', { path: 'Motor.Forward', address: 0, type: 'BOOL', bytesHex: ` +
        `'01', state: 'forced' }]]) } }); window.__zplcSmoke.forced = true; })`,
    );
    await waitFor('unconfirmed force count status', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.forced && document.querySelector('[aria-label="Operational status"] ` +
          `[role="alert"]')?.textContent?.includes('verify and reconnect before operating') ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    await page().evaluate(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const state = useIDEStore.getState(); useIDEStore.setState({ ` +
        `debug: { ...state.debug, forcesUnconfirmed: true } }); window.__zplcSmoke.forcesUnconfirmed = true; })`,
    );
    await waitFor('unconfirmed force alert', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.forcesUnconfirmed && document.querySelector('[aria-label="Operational status"] ` +
          `[role="alert"]')?.textContent?.includes('verify and reconnect before operating') ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    assert(
      (await page().evaluate(
        `(() => { const text = document.querySelector('[aria-label="Operational status"]')?.textContent ?? ''; return ` +
          `!text.includes('HIL') && !text.includes('token') && !text.includes('secret'); })()`,
      )) === true,
      'Operational status must not claim qualification or expose secret-like data',
    );
    const press = async (key: string, modifiers = 0) => {
      const code = key === ' ' ? 'Space' : key.length === 1 && /[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : key;
      await page().command('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers });
      await page().command('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers });
    };
    const clickNode = async (selector: string) => {
      const point = await page().evaluate(
        `(() => { const node = document.querySelector(${JSON.stringify(selector)}); const rect = node?.getBoundingClientRect(); return ` +
          `rect && rect.width > 0 && rect.height > 0 ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : undefined; })()`,
      );
      assert(typeof point === 'object' && point !== null && 'x' in point && 'y' in point, `Visual node is unavailable: ${selector}`);
      await page().command('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 });
      await page().command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 });
      await page().evaluate(`document.querySelector(${JSON.stringify(selector)})?.closest('.flex-1')?.focus()`);
    };
    await page().evaluate(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const state = useIDEStore.getState(); ` +
        `window.__zplcSmoke.visualState = { activeFileId: state.activeFileId, openTabs: [...state.openTabs], files: ['blinky-fbd', ` +
        `'blinky-ld', 'blinky-sfc'].map((id) => { const file = state.loadedFiles.get(id); return file && { id, content: file.content, ` +
        `isModified: file.isModified }; }) }; })`,
    );
    const visualState = await waitFor('visual smoke state', async () => {
      const value = await page().evaluate('window.__zplcSmoke?.visualState');
      return value && typeof value === 'object'
        ? (value as {
            activeFileId: string;
            openTabs: string[];
            files: Array<{ id: string; content: string; isModified: boolean } | undefined>;
          })
        : undefined;
    });
    assert(visualState.files.every(Boolean), 'Visual smoke sources are unavailable');
    try {
      for (const [kind, fileId, nodeId] of [
        ['FBD', 'blinky-fbd', 'not_led'],
        ['SFC', 'blinky-sfc', 'step_led_on'],
      ] as const) {
        const original = visualState.files.find((file) => file?.id === fileId)?.content;
        assert(typeof original === 'string', `${kind} smoke source is unavailable`);
        await page().evaluate(
          `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setActiveFile(${JSON.stringify(fileId)}))`,
        );
        await waitFor(`${kind} copy editor`, async () =>
          (await page().evaluate(
            `window.__zplcSmoke.getState?.().activeFileId === ${JSON.stringify(fileId)} && document.querySelector('.zplc-visual-editor ` +
              `.react-flow__node[data-id="${nodeId}"]') ? true : undefined`,
          )) === true
            ? true
            : undefined,
        );
        const selector = `.zplc-visual-editor .react-flow__node[data-id="${nodeId}"]`;
        await clickNode(selector);
        await waitFor(`${kind} selected node`, async () =>
          (await page().evaluate(
            `document.querySelector(${JSON.stringify(selector)})?.classList.contains('selected') ? true : undefined`,
          )) === true
            ? true
            : undefined,
        );
        await press('c', 2);
        await press('v', 2);
        const changed = await waitFor(`${kind} pasted content`, async () => {
          const content = await page().evaluate(`window.__zplcSmoke.getFileContent?.(${JSON.stringify(fileId)})`);
          return typeof content === 'string' && content !== original ? content : undefined;
        });
        const valid = await page().evaluate(
          `(() => { const model = JSON.parse(${JSON.stringify(changed)}); const ids = model.blocks ? model.blocks.map((block) ` +
            `=> block.id) : [...model.steps, ...model.transitions].map((item) => item.id); const unique = new Set(ids.map((id) => ` +
            `id.toLowerCase())).size === ids.length; return ${JSON.stringify(kind)} === 'FBD'
        ? model.blocks.length === 10 && model.connections.length === 11 && unique
        : model.steps.length === 3 && model.transitions.length === 2 && model.actions?.length > 0 && model.steps.filter((step) => ` +
            `step.isInitial).length === 1 && new Set(model.steps.map((step) => step.name.toLowerCase())).size === model.steps.length && ` +
            `unique; })()`,
        );
        assert(valid === true, `${kind} paste did not preserve the canonical graph`);
      }
      const ldOriginal = visualState.files.find((file) => file?.id === 'blinky-ld')?.content;
      assert(typeof ldOriginal === 'string', 'LD smoke source is unavailable');
      await page().evaluate(
        `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setActiveFile('blinky-ld'))`,
      );
      await waitFor('LD copy editor', async () =>
        (await page().evaluate(
          `window.__zplcSmoke.getState?.().activeFileId === 'blinky-ld' && document.querySelector('[data-ld-element-id="ton_off"]') ? ` +
            `true : undefined`,
        )) === true
          ? true
          : undefined,
      );
      assert(
        (await page().evaluate(
          `(() => { const element = document.querySelector(${JSON.stringify('[data-ld-element-id="ton_off"]')}); return ` +
            `element?.getAttribute('role') === 'button' && element.getAttribute('aria-label') === 'Select function block TON OffTimer' ` +
            `&& element.getAttribute('aria-pressed') === 'false' && element.tabIndex === 0; })()`,
        )) === true,
        'LD elements must expose an unselected keyboard button with a factual label',
      );
      await page().evaluate(`document.querySelector(${JSON.stringify('[data-ld-element-id="ton_off"]')})?.focus()`);
      await waitFor('LD element keyboard focus', async () =>
        (await page().evaluate(
          `document.activeElement === document.querySelector(${JSON.stringify('[data-ld-element-id="ton_off"]')}) ? true : undefined`,
        )) === true
          ? true
          : undefined,
      );
      const ldScroll = await page().evaluate(
        `(() => { const element = document.querySelector(${JSON.stringify('[data-ld-element-id="ton_off"]')}); return { window: ` +
          `window.scrollY, container: element?.parentElement?.parentElement?.parentElement?.scrollTop ?? 0 }; })()`,
      );
      await press(' ');
      await waitFor('LD Space selected element', async () =>
        (await page().evaluate(
          `document.querySelector(${JSON.stringify('[data-ld-element-id="ton_off"]')})?.getAttribute('aria-pressed') === 'true' ? true : ` +
            `undefined`,
        )) === true
          ? true
          : undefined,
      );
      assert(
        (await page().evaluate(
          `JSON.stringify((() => { const element = document.querySelector(${JSON.stringify('[data-ld-element-id="ton_off"]')}); return { ` +
            `window: window.scrollY, container: element?.parentElement?.parentElement?.parentElement?.scrollTop ?? 0 }; })()) === ` +
            `JSON.stringify(${JSON.stringify(ldScroll)})`,
        )) === true,
        'Space selection must not scroll the LD viewport',
      );
      await press('Enter');
      await waitFor('LD Enter selected element', async () =>
        (await page().evaluate(
          `document.querySelector(${JSON.stringify('[data-ld-element-id="ton_off"]')})?.getAttribute('aria-pressed') === 'true' ? true : ` +
            `undefined`,
        )) === true
          ? true
          : undefined,
      );
      await waitFor('LD preset time control', async () =>
        (await page().evaluate(
          `document.querySelector('[aria-label="Input PT (TIME)"]') instanceof HTMLInputElement ? true : undefined`,
        )) === true
          ? true
          : undefined,
      );
      assert(
        (await page().evaluate(`document.querySelector('[aria-label="Input PT (TIME)"]')?.value === 'T#500ms'`)) === true,
        'LD timer PT must start from the selected element parameters',
      );
      await page().evaluate(
        `(() => { const input = document.querySelector('[aria-label="Input PT (TIME)"]'); if (!(input instanceof HTMLInputElement)) ` +
          `return; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'T#2s'); ` +
          `input.dispatchEvent(new Event('input', { bubbles: true })); })()`,
      );
      assert(
        (await page().evaluate(`document.querySelector('[aria-label="Input PT (TIME)"]')?.value === 'T#2s'`)) === true,
        'LD timer PT input did not accept the updated value',
      );
      await page().evaluate(`([...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Save'))?.click()`);
      await waitFor('saved LD preset time', async () => {
        const content = await page().evaluate(`window.__zplcSmoke.getFileContent?.('blinky-ld')`);
        return typeof content === 'string' &&
          (
            JSON.parse(content) as { rungs: Array<{ grid: Array<Array<{ element?: { id?: string; parameters?: { PT?: string } } }>> }> }
          ).rungs
            .flatMap((rung) => rung.grid.flatMap((row) => row.map((cell) => cell.element)))
            .find((element) => element?.id === 'ton_off')?.parameters?.PT === 'T#2s'
          ? true
          : undefined;
      });
      await page().evaluate(`document.querySelector(${JSON.stringify('[data-ld-element-id="ton_off"]')})?.focus()`);
      await press(' ');
      await waitFor('reopened LD preset time', async () =>
        (await page().evaluate(`document.querySelector('[aria-label="Input PT (TIME)"]')?.value === 'T#2s' ? true : undefined`)) === true
          ? true
          : undefined,
      );
      await press('c', 2);
      await press('v', 2);
      const ldChanged = await waitFor('LD pasted content', async () => {
        const content = await page().evaluate(`window.__zplcSmoke.getFileContent?.('blinky-ld')`);
        return typeof content === 'string' && content !== ldOriginal ? content : undefined;
      });
      assert(
        (await page().evaluate(
          `(() => { const model = JSON.parse(${JSON.stringify(ldChanged)}); const ids = model.rungs.flatMap((rung) => ` +
            `rung.grid.flatMap((row) => row.flatMap((cell) => cell.element ? [cell.element.id] : []))); return model.rungs.length === 5 ` +
            `&& model.variables.local.some((variable) => variable.name === 'OffTimer_copy') && new Set(ids.map((id) => ` +
            `id.toLowerCase())).size === ids.length && model.rungs.every((rung, index) => rung.number === index + 1); })()`,
        )) === true,
        'LD paste did not preserve a canonical independent rung',
      );
    } finally {
      await page().evaluate(
        `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const state = useIDEStore.getState(); const files = new ` +
          `Map(state.loadedFiles); for (const saved of ${JSON.stringify(visualState.files.filter(Boolean))}) { const file = ` +
          `files.get(saved.id); if (file) files.set(saved.id, { ...file, content: saved.content, isModified: saved.isModified }); } ` +
          `useIDEStore.setState({ loadedFiles: files, ` +
          `activeFileId: ${JSON.stringify(visualState.activeFileId)}, openTabs: ${JSON.stringify(visualState.openTabs)} }); const ` +
          `restored = useIDEStore.getState(); window.__zplcSmoke.visualStateRestored = { activeFileId: restored.activeFileId, ` +
          `openTabs: [...restored.openTabs], files: ['blinky-fbd', 'blinky-ld', 'blinky-sfc'].map((id) => { const file = ` +
          `restored.loadedFiles.get(id); return file && { id, content: file.content, isModified: file.isModified }; }) }; })`,
      );
      await waitFor('restored visual smoke state', async () =>
        (await page().evaluate(
          `JSON.stringify(window.__zplcSmoke?.visualStateRestored) === JSON.stringify(${JSON.stringify(visualState)}) ? true : undefined`,
        )) === true
          ? true
          : undefined,
      );
    }

    await page().evaluate(
      `import('/src/store/useShellLayout.ts').then(({ useShellLayout }) => { const shell = useShellLayout.getState(); ` +
        `shell.showActivity('project'); shell.setNavigatorMode('files'); })`,
    );
    await waitFor('Explorer in the primary sidebar', async () =>
      (await page().evaluate(`Boolean(document.querySelector('[aria-label="Primary sidebar"] [role="tree"]')) ? true : undefined`)) === true
        ? true
        : undefined,
    );
    assert(
      (await page().evaluate(
        `(() => { const tree = document.querySelector('[role="tree"]'); const items = ` +
          `[...document.querySelectorAll('[role="treeitem"]')]; const group = tree?.querySelector('[role="group"]'); return ` +
          `tree?.getAttribute('aria-label') === 'Project files' && items.length === 3 && items.filter((item) => item.tabIndex === ` +
          `0).length === 1 && items.every((item) => !item.firstElementChild?.classList.contains('ring-2')) && ` +
          `group?.closest('[role="treeitem"]')?.getAttribute('data-tree-node-id') === 'src'; })()`,
      )) === true,
      'Explorer must own its group beneath src with one roving tab stop and no persistent focus ring',
    );
    await page().evaluate(`document.querySelector('[data-tree-node-id="src"]')?.focus()`);
    await press('ArrowLeft');
    await waitFor('collapsed src treeitem', async () =>
      (await page().evaluate(
        `document.querySelector('[data-tree-node-id="src"]')?.getAttribute('aria-expanded') === 'false' ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    assert(
      (await page().evaluate(`document.querySelectorAll('[data-tree-node-id="motor-st"], [data-tree-node-id="aux-st"]').length === 0`)) ===
        true,
      'Collapsed descendants must not remain in the tree',
    );
    await press('ArrowRight');
    await waitFor('expanded src treeitem', async () =>
      (await page().evaluate(
        `document.querySelector('[data-tree-node-id="src"]')?.getAttribute('aria-expanded') === 'true' ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    await press('Enter');
    await waitFor('Enter collapsed src treeitem', async () =>
      (await page().evaluate(
        `document.querySelector('[data-tree-node-id="src"]')?.getAttribute('aria-expanded') === 'false' ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    await press(' ');
    await waitFor('Space expanded src treeitem', async () =>
      (await page().evaluate(
        `document.querySelector('[data-tree-node-id="src"]')?.getAttribute('aria-expanded') === 'true' ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    await press('End');
    await waitFor('Aux tree focus', async () =>
      (await page().evaluate(`document.activeElement?.getAttribute('data-tree-node-id') === 'aux-st' ? true : undefined`)) === true
        ? true
        : undefined,
    );
    await press('Enter');
    await waitFor('Aux file open', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.getState?.().activeFileId === 'aux-st' && window.__zplcSmoke.getState?.().openTabs.includes('aux-st') && ` +
          `document.querySelector('[data-tree-node-id="aux-st"]')?.getAttribute('aria-selected') === 'true' ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    await press('ArrowUp');
    await waitFor('Motor tree focus', async () =>
      (await page().evaluate(`document.activeElement?.getAttribute('data-tree-node-id') === 'motor-st' ? true : undefined`)) === true
        ? true
        : undefined,
    );
    await press(' ');
    await waitFor('Motor file open', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.getState?.().activeFileId === 'motor-st' && window.__zplcSmoke.getState?.().openTabs.includes('motor-st') && ` +
          `document.querySelector('[data-tree-node-id="motor-st"]')?.getAttribute('aria-selected') === 'true' ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    await page().evaluate(`document.querySelector('[data-tree-node-id="src"] > div')?.click()`);
    await waitFor('mouse collapsed src focus', async () =>
      (await page().evaluate(
        `(() => { const src = document.querySelector('[data-tree-node-id="src"]'); return src?.getAttribute('aria-expanded') === 'false' ` +
          `&& document.activeElement === src && [...document.querySelectorAll('[role="treeitem"]')].filter((item) => item.tabIndex === ` +
          `0).length === 1 ? true : undefined; })()`,
      )) === true
        ? true
        : undefined,
    );
    await page().evaluate(`document.querySelector('[data-tree-node-id="src"] > div')?.click()`);
    await waitFor('mouse expanded src treeitem', async () =>
      (await page().evaluate(
        `document.querySelector('[data-tree-node-id="src"]')?.getAttribute('aria-expanded') === 'true' ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    await page().evaluate(
      `import('/src/store/useShellLayout.ts').then(({ useShellLayout }) => useShellLayout.getState().setSecondaryVisible(true))`,
    );
    await waitFor('Inspector in the secondary sidebar', async () =>
      (await page().evaluate(
        `Boolean(document.querySelector('[aria-label="Secondary sidebar"] [aria-label="Workbench inspector"]')) ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );

    assert(
      (await page().evaluate(
        `(() => { const list = [...document.querySelectorAll('[role="tablist"]')].find((item) => item.getAttribute('aria-label') === ` +
          `'Editor views'); const tabs = [...list?.querySelectorAll('[role="tab"]') ?? []]; const selected = tabs.filter((tab) => ` +
          `tab.getAttribute('aria-selected') === 'true'); return tabs.length === 2 && selected.length === 1 && selected[0]?.id === ` +
          `'editor-tab-motor-st' && tabs.filter((tab) => tab.tabIndex === 0).length === 1 && tabs.every((tab) => ` +
          `tab.getAttribute('aria-controls') === 'editor-panel') && ` +
          `document.getElementById('editor-panel')?.getAttribute('aria-labelledby') === 'editor-tab-motor-st' && ` +
          `[...list?.children ?? []].every((item) => item.getAttribute('role') === 'presentation'); })()`,
      )) === true,
      'Editor tabs must expose one selected roving tab with a shared labelled panel',
    );
    await page().evaluate(`document.getElementById('editor-tab-motor-st')?.focus()`);
    await press('ArrowRight');
    await waitFor('ArrowRight editor tab', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.getState?.().activeFileId === 'aux-st' && document.activeElement?.id === 'editor-tab-aux-st' ? true : ` +
          `undefined`,
      )) === true
        ? true
        : undefined,
    );
    await press('ArrowLeft');
    await waitFor('ArrowLeft editor tab', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.getState?.().activeFileId === 'motor-st' && document.activeElement?.id === 'editor-tab-motor-st' ? true : ` +
          `undefined`,
      )) === true
        ? true
        : undefined,
    );
    await press('ArrowRight');
    await waitFor('second ArrowRight editor tab', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.getState?.().activeFileId === 'aux-st' && document.activeElement?.id === 'editor-tab-aux-st' ? true : ` +
          `undefined`,
      )) === true
        ? true
        : undefined,
    );
    await press('ArrowRight');
    await waitFor('wrapped editor tab', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.getState?.().activeFileId === 'motor-st' && document.activeElement?.id === 'editor-tab-motor-st' ? true : ` +
          `undefined`,
      )) === true
        ? true
        : undefined,
    );
    await press('End');
    await waitFor('End editor tab', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.getState?.().activeFileId === 'aux-st' && document.activeElement?.id === 'editor-tab-aux-st' ? true : ` +
          `undefined`,
      )) === true
        ? true
        : undefined,
    );
    await press('Home');
    await waitFor('Home editor tab', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.getState?.().activeFileId === 'motor-st' && document.activeElement?.id === 'editor-tab-motor-st' ? true : ` +
          `undefined`,
      )) === true
        ? true
        : undefined,
    );
    assert(
      (await page().evaluate(
        `(() => { const close = document.querySelector('button[aria-label="Close Motor.st"]'); close?.focus(); return ` +
          `document.activeElement === close; })()`,
      )) === true,
      'Editor close button must be separately focusable',
    );
    const text = async () => String(await page().evaluate('document.body.innerText'));
    /** The evidence of a run sits behind the closed Details of the result (TST-008): open it before reading a field of it. */
    const openDetails = async () => {
      await page().evaluate(
        `(() => { const details = document.querySelector('details[data-test-details]'); if (details) details.open = true; })()`,
      );
    };
    const click = async (label: string) => {
      const clicked = await page().evaluate(
        `(() => { const button = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() ` +
          `=== ${JSON.stringify(label)} || [...item.querySelectorAll('span')].some((span) => span.textContent?.trim() ` +
          `=== ${JSON.stringify(label)})); if (!button || button.disabled) return false; button.click(); return true; })()`,
      );
      if (clicked !== true)
        throw new Error(
          `Could not click enabled ${label}; visible controls: ${String(
            await page().evaluate(
              "[...document.querySelectorAll('button')].m" + "ap((item) => item.textContent?.trim()).filter(Boolean).join(', ')",
            ),
          )}`,
        );
    };
    const setFile = async (content: string, clean: boolean) => {
      await page().evaluate(
        `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const state = useIDEStore.getState(); ` +
          `state.updateFileContent('motor-st', ${JSON.stringify(content)}); if (${clean}) { const files = new ` +
          `Map(useIDEStore.getState().loadedFiles); files.set('motor-st', { ...files.get('motor-st'), isModified: false }); ` +
          `useIDEStore.setState({ loadedFiles: files }); } const updated = useIDEStore.getState(); window.__zplcSmoke.fileState = { ` +
          `content: updated.loadedFiles.get('motor-st')?.content, modified: updated.loadedFiles.get('motor-st')?.isModified, ` +
          `compilerRunId: updated.compilerRunId }; requestAnimationFrame(() => requestAnimationFrame(() => ` +
          `window.__zplcSmoke.changed = true)); })`,
      );
      await waitFor('file update', async () =>
        (await page().evaluate('window.__zplcSmoke.changed ? true : undefined')) === true ? true : undefined,
      );
      await page().evaluate('window.__zplcSmoke.changed = false');
    };
    // The new document starts in the system language (`auto`, UX-029); the first Learn check is in Spanish, so the run asks for it.
    // The lesson text is the Guide of an open lesson workspace (GDE-001, GDE-002: the Learn activity shows the course outline). A page
    // cannot open a lesson folder, so the run sets the state startLesson leaves once the workspace is open, over the seeded project.
    await page().evaluate(
      `import('/src/store/useAppSettings.ts').then(({ useAppSettings }) => useAppSettings.getState().update({ language: 'es', ` +
        `unlockAllLessons: true })).then(() => Promise.all([import('/src/learn/learnUi.ts'), import('/src/store/useIDEStore.ts'), ` +
        `import('/src/store/useShellLayout.ts')])).then(([{ useLearnUi }, { useIDEStore }, { useShellLayout }]) => { ` +
        `useLearnUi.setState({ selected: 'motor-start-stop-safe', workspace: { lessonId: 'motor-start-stop-safe', session: ` +
        `useIDEStore.getState().projectSession } }); useShellLayout.getState().showActivity('learn'); })`,
    );
    await waitFor('Spanish Learn lesson', async () =>
      (await page().evaluate(
        `document.querySelector('[data-guide-stage]') && document.body.innerText.includes('Arranque y parada seguros') ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    // The Guide shows one stage at a time: the prediction is stage 2; the scenario name is in the lesson's files and record.
    await page().evaluate(
      `document.querySelector('button[aria-label="Ir a la etapa 2"]')?.click(); ` +
        `document.querySelector('[data-guide-files]')?.setAttribute('open', '')`,
    );
    await waitFor('Spanish prediction stage', async () => ((await text()).includes('0, 20, 40, 50, 90 y 140 ms') ? true : undefined));
    assert(
      (await text()).includes('MotorStartStop') &&
        (await text()).includes('0, 20, 40, 50, 90 y 140 ms') &&
        !(await text()).includes('auto-graded'),
      'Learn must begin in Spanish with the exact host-only guided path',
    );
    // The lesson follows the language of the app; the Guide has no language switch of its own.
    await page().evaluate(
      `import('/src/store/useAppSettings.ts').then(({ useAppSettings }) => useAppSettings.getState().update({ language: 'en' }))`,
    );
    await waitFor('English Learn lesson', async () => ((await text()).includes('Safe motor start-stop') ? true : undefined));
    assert(
      (await text()).includes('The starter fails this test until the stated omission is corrected.') &&
        (await text()).includes('behaved correctly in the simulator on this computer') &&
        (await text()).includes('It says nothing about a real machine'),
      'Learn must say honestly what passing proves and what it does not',
    );
    await click('Open Tests');
    await waitFor('Learn opens Tests', async () =>
      (await page().evaluate(`Boolean(document.getElementById('console-panel-tests')) ? true : undefined`)) === true ? true : undefined,
    );
    assert((await page().evaluate(`window.__zplcSmoke.runRequests.length === 0`)) === true, 'Learn must not run a scenario');
    await click('Problems');
    let diagnosticText = '';
    try {
      await waitFor('incremental compiler diagnostic', async () => {
        diagnosticText = await text();
        return diagnosticText.includes('Live ST diagnostics') && diagnosticText.includes('Unexpected character') ? true : undefined;
      });
    } catch (error) {
      throw new Error(`${error instanceof Error ? error.message : String(error)}; panel: ${diagnosticText}`);
    }
    assert((await text()).includes('src/Motor.st'), 'Compiler diagnostic did not retain src/Motor.st provenance');
    assert(
      (await page().evaluate(`window.__zplcSmoke.compileCalls === 0 && !document.body.innerText.includes('Built the project:')`)) === true,
      'An incremental ST diagnostic must not invoke or claim a canonical build',
    );
    await page().evaluate(
      "import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => window.__zplcSmoke.priorCompilerRunId = " +
        'useIDEStore.getState().compilerRunId)',
    );
    const priorCompilerRunId = await waitFor('compiler revision', async () => {
      const value = await page().evaluate(
        'Number.isInteger(window.__zplcSmoke?.priorCompilerRunId) ? window.__zplcSmoke.priorCompilerRunId : undefined',
      );
      return typeof value === 'number' ? value : undefined;
    });
    // Closing a tab with unsaved changes asks first (IDE-005): Motor.st is seeded modified, so the question comes up and Cancel keeps the
    // tab.
    await page().evaluate(`document.querySelector('button[aria-label="Close Motor.st"]')?.click()`);
    await waitFor('unsaved tab question', async () =>
      (await page().evaluate(
        `document.querySelector('[data-unsaved-changes-dialog]')?.closest('[role="alertdialog"]')?.textContent?.includes('Unsaved ` +
          `changes in this tab') && document.querySelector('[data-unsaved-changes-dialog]')?.textContent?.includes('Motor.st') ? true : ` +
          `undefined`,
      )) === true
        ? true
        : undefined,
    );
    await click('Cancel');
    await waitFor('unsaved tab question closed', async () =>
      (await page().evaluate(
        `!document.querySelector('[data-unsaved-changes-dialog]') && window.__zplcSmoke.getState?.().activeFileId === 'motor-st' && ` +
          `window.__zplcSmoke.getState?.().openTabs.includes('motor-st') ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    // With nothing unsaved the tab closes at once and focus moves to the next tab. The buffer is made clean the way a save does, and stays
    // loaded.
    await page().evaluate(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const files = new Map(useIDEStore.getState().loadedFiles); ` +
        `files.set('motor-st', { ...files.get('motor-st'), isModified: false }); useIDEStore.setState({ loadedFiles: files }); ` +
        `window.__zplcSmoke.cleanForClose = true; })`,
    );
    await waitFor('clean Motor.st before close', async () =>
      (await page().evaluate('window.__zplcSmoke.cleanForClose ? true : undefined')) === true ? true : undefined,
    );
    await page().evaluate(`document.querySelector('button[aria-label="Close Motor.st"]')?.click()`);
    await waitFor('editor close focus recovery', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.getState?.().activeFileId === 'aux-st' && document.activeElement?.id === 'editor-tab-aux-st' ? true : ` +
          `undefined`,
      )) === true
        ? true
        : undefined,
    );
    await setFile(validProgram, false);
    await waitFor('valid dirty source', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.fileState?.content === ${JSON.stringify(validProgram)} && window.__zplcSmoke.fileState?.modified === true && ` +
          `window.__zplcSmoke.fileState?.compilerRunId > ${priorCompilerRunId} ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    await click('Build');
    await waitFor('Compile menu', async () =>
      (await page().evaluate(
        "[...document.querySelectorAll('button')].some((button) => [...button.querySelectorAll('span')].some((span) => " +
          "span.textContent?.trim() === 'Compile')) ? true : undefined",
      )) === true
        ? true
        : undefined,
    );
    // Build saves a modified project first (FLW-006) and the seeded page has no folder to save to: the fence under test is the
    // missing saved-workspace link, so the source is saved before this Build, as it is for the second one below.
    await setFile(validProgram, true);
    await click('Compile');
    await waitFor('saved-workspace link fence', async () =>
      (await page().evaluate(`document.getElementById('console-panel-tests') ? true : undefined`)) === true ? true : undefined,
    );
    assert(
      (await page().evaluate(
        `window.__zplcSmoke.compileCalls === 0 && window.__zplcSmoke.registerCalls === 0 && ` +
          `document.getElementById('console-panel-tests') && !document.body.innerText.includes('Built the project:')`,
      )) === true,
      'First Build without a saved-workspace link must select Tests without compiling or claiming success',
    );
    assert(
      (await page().evaluate(`(() => {
      const input = document.querySelector('input[data-workspace-manifest-input]');
      if (!(input instanceof HTMLInputElement)) return false;
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array([123, 125])], 'zplc.json', { type: 'application/json' }));
      Object.defineProperty(input, 'files', { configurable: true, value: transfer.files });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`)) === true,
      'Tests tab does not expose an actionable saved-workspace manifest input',
    );
    await waitFor('workspace link registration', async () =>
      (await page().evaluate(`window.__zplcSmoke.registerCalls === 1`)) === true ? true : undefined,
    );
    assert(
      (await page().evaluate(
        `window.__zplcSmoke.registerCalls === 1 && window.__zplcSmoke.compileCalls === 0 && ` +
          `!document.body.innerText.includes('opaque-workspace-capability')`,
      )) === true,
      'Manifest selection must create an opaque link without compiling or exposing its token',
    );
    await setFile(validProgram, true);
    await waitFor('saved workspace representation', async () =>
      (await page().evaluate(`window.__zplcSmoke.fileState?.modified === false ? true : undefined`)) === true ? true : undefined,
    );
    await click('Build');
    await waitFor('second Compile menu', async () =>
      (await page().evaluate(
        "[...document.querySelectorAll('button')].some((button) => [...button.querySelectorAll('span')].some((span) => " +
          "span.textContent?.trim() === 'Compile')) ? true : undefined",
      )) === true
        ? true
        : undefined,
    );
    await click('Compile');
    await waitFor('canonical saved workspace build', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.compileCalls === 1 && Boolean(window.__zplcSmoke.getBuildState?.().evidence) ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    await click('Output');
    await waitFor('canonical saved workspace build output', async () => ((await text()).includes('Built the project:') ? true : undefined));
    const canonicalBuild = await page().evaluate(
      `(() => { const build = window.__zplcSmoke.getBuildState?.(); return { calls: window.__zplcSmoke.compileCalls, sha: ` +
        `build?.evidence?.zplc?.sha256, bytes: build?.evidence?.zplc?.byteLength, fallback: document.body.innerText.includes('The latest ` +
        `build reported no diagnostics.') }; })()`,
    );
    assert(
      JSON.stringify(canonicalBuild) ===
        JSON.stringify({ calls: 1, sha: testedProgram.sha256, bytes: testedProgram.byteLength, fallback: false }),
      `Second Build must publish exactly one canonical artifact/evidence result without renderer ` +
        `fallback: ${JSON.stringify(canonicalBuild)}`,
    );

    // The declared-interlock coverage check is a view of its own (IDE-032), in the Tests activity since U2 (SHL-004): it is not part
    // of Problems.
    await page().evaluate("import('/src/commands/bus.ts').then(({ runCommand }) => runCommand('view.interlocks'))");
    await waitFor('Interlocks view', async () =>
      (await page().evaluate(`document.querySelector('[data-interlock-coverage]') ? true : undefined`)) === true ? true : undefined,
    );
    await click('Check declared interlocks');
    await waitFor('covered declared interlock', async () => ((await text()).includes('Covered') ? true : undefined));
    assert(
      (await text()).includes(
        'Checks exact NEVER coverage in saved scenarios. It does not establish physical safety, timing, or certification.',
      ),
      'Interlock coverage must keep its logical scope disclaimer',
    );
    await page().evaluate("window.__zplcSmoke.safetyMode = 'malformed'");
    await click('Check declared interlocks');
    await waitFor('fail-closed malformed declared interlock', async () =>
      (await text()).includes('Declared interlock coverage result was invalid.') ? true : undefined,
    );
    assert(!(await text()).includes('do-not-render'), 'Malformed declared interlock payload leaked into Problems');

    await click('Test results');
    await click('Run tests');
    await waitFor('passed host scenarios', async () => (PASSED_VERDICT.test(await text()) ? true : undefined));
    await openDetails();
    assert(
      (await text()).includes('Canonical saved build linked · native POSIX run · .zplc match · trace recorded.'),
      'Host scenarios must link to the exact canonical saved .zplc artifact',
    );
    assert(
      (await page().evaluate(
        `(() => { const details = [...document.querySelectorAll(${INNER_DETAILS})].find((item) => item.textContent?.includes('Scenario ` +
          `evidence')); return Boolean(details) && !details.open; })()`,
      )) === true,
      'Passed preview must start collapsed',
    );
    assert(
      (await page().evaluate(
        `(() => { const strip = document.querySelector('[data-recorded-motor-output]'); return Boolean(strip) && ` +
          `!strip.checkVisibility(); })()`,
      )) === true,
      'Recorded motor output must remain hidden while passed evidence is collapsed',
    );
    assert(
      (await page().evaluate(
        `(() => { const details = [...document.querySelectorAll(${INNER_DETAILS})].find((item) => item.textContent?.includes('Scenario ` +
          `evidence')); details?.querySelector('summary')?.click(); const strip = ` +
          `details?.querySelector('[data-recorded-motor-output]'); const text = strip?.textContent ?? ''; const labels = ` +
          `[...strip?.querySelectorAll('[aria-label]') ?? []].map((item) => item.getAttribute('aria-label')); return ` +
          `Boolean(details?.open) && [...details.querySelectorAll('caption')].length >= 2 && ` +
          `[...details.querySelectorAll('th')].every((item) => item.getAttribute('scope') === 'col') && ` +
          `strip?.getClientRects().length !== 0 && text.includes('Recorded native POSIX scenario result — not live runtime, ` +
          `hardware, or HIL evidence.') && text.includes('Motor.Forward') && text.includes('Motor.Reverse') && ` +
          `text.includes('ON') && text.includes('OFF') && labels.includes('Motor.Forward ON at 20 ms') && labels.includes('Motor.Forward ` +
          `OFF at 0 ms') && labels.includes('Motor.Reverse OFF at 20 ms'); })()`,
      )) === true,
      'Preview must open with accessible tables and an exact recorded motor state association',
    );
    await click('Trace');
    assert(
      !(await text()).includes('Scenario evidence (recorded test result)') &&
        (await page().evaluate("!document.querySelector('[data-recorded-motor-output]')")) === true,
      'Recorded scenario preview leaked into live Trace',
    );
    assert(
      (await page().evaluate('!document.querySelector(\'[aria-label="Live native POSIX motor outputs"]\')')) === true,
      'Live motor output must remain hidden without a connected native session',
    );

    await seed('motor plant', motorPlant, validProgram, false);
    await click('Test results');
    assert(
      (await page().evaluate(`(() => {
      const input = document.querySelector('input[data-workspace-manifest-input]');
      if (!(input instanceof HTMLInputElement)) return false;
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array([123, 125])], 'zplc.json', { type: 'application/json' }));
      Object.defineProperty(input, 'files', { configurable: true, value: transfer.files });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`)) === true,
      'Motor plant Tests tab does not expose an actionable saved-workspace manifest input',
    );
    await waitFor('motor plant workspace link registration', async () =>
      (await page().evaluate(`window.__zplcSmoke.registerCalls === 1`)) === true ? true : undefined,
    );
    await click('Run tests');
    await waitFor('recorded motor plant', async () => {
      await openDetails();
      const visible = `document.querySelector('[data-recorded-motor-plant]')?.checkVisibility() ? true : undefined`;
      return (await page().evaluate(visible)) === true ? true : undefined;
    });
    assert(
      (await page().evaluate(`(() => {
      const details = [...document.querySelectorAll(${INNER_DETAILS})]
        .find((item) => item.textContent?.includes('Scenario evidence'));
      const plants = [...document.querySelectorAll('[data-recorded-motor-plant]')];
      const region = plants[0]?.querySelector('[aria-label="Recorded motor plant matrix"]');
      const associations = [...region?.querySelectorAll('[aria-label]') ?? []].map((item) => item.getAttribute('aria-label'));
      const copy = plants[0]?.textContent ?? '';
      return Boolean(details?.open)
        && plants.length === 1 && plants[0].checkVisibility()
        && region?.getAttribute('role') === 'region' && region?.getAttribute('tabindex') === '0'
        && ['Command', 'Running', 'At speed', 'Speed'].every((label) => copy.includes(label))
        && associations.includes('Command ON at 10 ms')
        && associations.includes('Running ON at 30 ms')
        && associations.includes('At speed YES at 30 ms')
        && associations.includes('Speed 100% at 30 ms')
        && copy.includes('Recorded native POSIX scenario result — not live runtime, hardware, or HIL evidence.');
    })()`)) === true,
      'Motor plant result must auto-open one accessible recorded matrix with golden sample associations and honest host-only copy',
    );
    await click('Run this scenario again');
    await waitFor('single scenario rerun', async () => (PASSED_VERDICT.test(await text()) ? true : undefined));
    await openDetails();
    const rerun = (await page().evaluate(`(() => ({
      requests: window.__zplcSmoke.runRequests,
      plantShown: Boolean(document.querySelector('[data-recorded-motor-plant]')),
    }))()`)) as { requests: unknown; plantShown: boolean };
    // Every request carries the id of the folder the window shows (IDE-002, src/ipc/shownProjectBridge.ts); this page has
    // no folder, so the id is the empty string that the main process would refuse.
    assert(
      JSON.stringify(rerun.requests) ===
        JSON.stringify([
          { workspaceId: 'opaque-workspace-capability', rootId: '' },
          { workspaceId: 'opaque-workspace-capability', scenarioId: 'MotorPlant', rootId: '' },
        ]) && rerun.plantShown,
      `Scenario rerun must replace Tests evidence through an exact opaque workspace and scenario request: ${JSON.stringify(rerun)}`,
    );
    if (reviewDir) await captureRecordedPlantReviewScreens(page(), reviewDir, 'motor', 'Recorded motor plant matrix');
    await click('Trace');
    assert(
      (await page().evaluate(`!document.querySelector('[data-recorded-motor-plant]')`)) === true,
      'Recorded motor plant must not leak into live Trace',
    );

    await seed('conveyor', conveyor, validProgram, false);
    await click('Test results');
    assert(
      (await page().evaluate(`(() => {
      const input = document.querySelector('input[data-workspace-manifest-input]');
      if (!(input instanceof HTMLInputElement)) return false;
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array([123, 125])], 'zplc.json', { type: 'application/json' }));
      Object.defineProperty(input, 'files', { configurable: true, value: transfer.files });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`)) === true,
      'Conveyor Tests tab does not expose an actionable saved-workspace manifest input',
    );
    await waitFor('conveyor workspace link registration', async () =>
      (await page().evaluate(`window.__zplcSmoke.registerCalls === 1`)) === true ? true : undefined,
    );
    await click('Run tests');
    await waitFor('recorded conveyor plant', async () => {
      await openDetails();
      const visible = `document.querySelector('[data-recorded-conveyor-plant]')?.checkVisibility() ? true : undefined`;
      return (await page().evaluate(visible)) === true ? true : undefined;
    });
    assert(
      (await page().evaluate(
        `(() => {
      const details = [...document.querySelectorAll(${INNER_DETAILS})]
        .find((item) => item.textContent?.includes('Scenario evidence'));
      const plants = [...document.querySelectorAll('[data-recorded-conveyor-plant]')];
      const region = plants[0]?.querySelector('[aria-label="Recorded conveyor plant matrix"]');
      const associations = [...region?.querySelectorAll('[aria-label]') ?? []].map((item) => item.getAttribute('aria-label'));
      const copy = plants[0]?.textContent ?? '';
      return Boolean(details?.open)
        && plants.length === 1 && plants[0].checkVisibility()
        && region?.getAttribute('role') === 'region' && region?.getAttribute('tabindex') === '0'
        && ['Belt command', 'Diverter command', 'Fault lamp', 'Classifier sensor', 'Metal sensor', 'Diverter sensor', 'Jam sensor', ` +
          `'Classified count'].every((label) => copy.includes(label))
        && associations.includes('Belt command ON at 10 ms')
        && associations.includes('Jam sensor JAM at 50 ms')
        && associations.includes('Fault lamp ON at 50 ms')
        && copy.includes('Recorded native POSIX scenario result — not live runtime, hardware, or HIL evidence.');
    })()`,
      )) === true,
      'Conveyor result must auto-open one accessible recorded matrix with golden sample associations and honest host-only copy',
    );
    await page().evaluate(`document.querySelector('button[aria-label="Run Conveyor01 again on native POSIX"]')?.click()`);
    await waitFor('single conveyor scenario rerun', async () => (PASSED_VERDICT.test(await text()) ? true : undefined));
    await openDetails();
    await assertRunRequests('Conveyor01', 'Conveyor rerun must use only the exact scenario aria-label and opaque workspace request');
    if (reviewDir) await captureRecordedPlantReviewScreens(page(), reviewDir, 'conveyor', 'Recorded conveyor plant matrix');
    await click('Trace');
    assert(
      (await page().evaluate(`!document.querySelector('[data-recorded-conveyor-plant]')`)) === true,
      'Recorded conveyor plant must not leak into live Trace',
    );

    await seed('pedestrian crossing', pedestrian, validProgram, false);
    await click('Test results');
    assert(
      (await page().evaluate(`(() => {
      const input = document.querySelector('input[data-workspace-manifest-input]');
      if (!(input instanceof HTMLInputElement)) return false;
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array([123, 125])], 'zplc.json', { type: 'application/json' }));
      Object.defineProperty(input, 'files', { configurable: true, value: transfer.files });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`)) === true,
      'Pedestrian crossing Tests tab does not expose an actionable saved-workspace manifest input',
    );
    await waitFor('pedestrian crossing workspace link registration', async () =>
      (await page().evaluate(`window.__zplcSmoke.registerCalls === 1`)) === true ? true : undefined,
    );
    await click('Run tests');
    await waitFor('recorded pedestrian crossing', async () => {
      await openDetails();
      const visible = `document.querySelector('[data-recorded-pedestrian-crossing]')?.checkVisibility() ? true : undefined`;
      return (await page().evaluate(visible)) === true ? true : undefined;
    });
    assert(
      (await page().evaluate(`(() => {
      const details = [...document.querySelectorAll(${INNER_DETAILS})]
        .find((item) => item.textContent?.includes('Scenario evidence'));
      const crossings = [...document.querySelectorAll('[data-recorded-pedestrian-crossing]')];
      const region = crossings[0]?.querySelector('[aria-label="Recorded pedestrian crossing matrix"]');
      const associations = [...region?.querySelectorAll('[aria-label]') ?? []].map((item) => item.getAttribute('aria-label'));
      const copy = crossings[0]?.textContent ?? '';
      return Boolean(details?.open)
        && crossings.length === 1 && crossings[0].checkVisibility()
        && region?.getAttribute('role') === 'region' && region?.getAttribute('tabindex') === '0'
        && copy.includes('Pedestrian crossing · recorded host scenario')
        && associations.includes('Vehicle GREEN at 0 ms')
        && associations.includes('Pedestrian WALK at 60 ms')
        && associations.includes('Request ACTIVE at 60 ms')
        && associations.includes('Plant CROSSING at 60 ms')
        && associations.includes('Pedestrian STOP at 110 ms')
        && copy.includes('Recorded native POSIX scenario result — not live runtime, hardware, or HIL evidence.');
    })()`)) === true,
      'Pedestrian crossing result must auto-open one accessible recorded matrix with golden states and honest host-only copy',
    );
    await page().evaluate(`document.querySelector('button[aria-label="Run PedestrianCrossing again on native POSIX"]')?.click()`);
    await waitFor('single pedestrian crossing scenario rerun', async () => (PASSED_VERDICT.test(await text()) ? true : undefined));
    await openDetails();
    await assertRunRequests(
      'PedestrianCrossing',
      'Pedestrian crossing rerun must use only the exact scenario aria-label and opaque workspace request',
    );
    if (reviewDir)
      await captureRecordedPlantReviewScreens(
        page(),
        reviewDir,
        'pedestrian',
        'Recorded pedestrian crossing matrix',
        '[data-recorded-pedestrian-crossing]',
      );
    await click('Trace');
    assert(
      (await page().evaluate(`!document.querySelector('[data-recorded-pedestrian-crossing]')`)) === true,
      'Recorded pedestrian crossing must not leak into live Trace',
    );

    await seed('tank level', tank, validProgram, false);
    await click('Test results');
    assert(
      (await page().evaluate(`(() => {
      const input = document.querySelector('input[data-workspace-manifest-input]');
      if (!(input instanceof HTMLInputElement)) return false;
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array([123, 125])], 'zplc.json', { type: 'application/json' }));
      Object.defineProperty(input, 'files', { configurable: true, value: transfer.files });
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`)) === true,
      'Tank level Tests tab does not expose an actionable saved-workspace manifest input',
    );
    await waitFor('tank level workspace link registration', async () =>
      (await page().evaluate(`window.__zplcSmoke.registerCalls === 1`)) === true ? true : undefined,
    );
    await click('Run tests');
    await waitFor('recorded tank level', async () => {
      await openDetails();
      const visible = `document.querySelector('[data-recorded-tank-level]')?.checkVisibility() ? true : undefined`;
      return (await page().evaluate(visible)) === true ? true : undefined;
    });
    assert(
      (await page().evaluate(`(() => {
      const details = [...document.querySelectorAll(${INNER_DETAILS})]
        .find((item) => item.textContent?.includes('Scenario evidence'));
      const tanks = [...document.querySelectorAll('[data-recorded-tank-level]')];
      const region = tanks[0]?.querySelector('[aria-label="Recorded tank level matrix"]');
      const associations = [...region?.querySelectorAll('[aria-label]') ?? []].map((item) => item.getAttribute('aria-label'));
      const copy = tanks[0]?.textContent ?? '';
      return Boolean(details?.open)
        && tanks.length === 1 && tanks[0].checkVisibility()
        && region?.getAttribute('role') === 'region' && region?.getAttribute('tabindex') === '0'
        && copy.includes('Tank level controller · recorded host scenario')
        && associations.includes('Pump RUNNING at 10 ms')
        && associations.includes('Pump STOPPED at 70 ms')
        && associations.includes('Alarm ALARM at 80 ms')
        && copy.includes('Recorded native POSIX scenario result — not live runtime, hardware, or HIL evidence.');
    })()`)) === true,
      'Tank level result must auto-open one accessible recorded matrix with golden states and honest host-only copy',
    );
    await page().evaluate(`document.querySelector('button[aria-label="Run TankLevel again on native POSIX"]')?.click()`);
    await waitFor('single tank level scenario rerun', async () => (PASSED_VERDICT.test(await text()) ? true : undefined));
    await openDetails();
    await assertRunRequests('TankLevel', 'Tank level rerun must use only the exact scenario aria-label and opaque workspace request');
    if (reviewDir)
      await captureRecordedPlantReviewScreens(page(), reviewDir, 'tank', 'Recorded tank level matrix', '[data-recorded-tank-level]');
    await click('Trace');
    assert(
      (await page().evaluate(`!document.querySelector('[data-recorded-tank-level]')`)) === true,
      'Recorded tank level must not leak into live Trace',
    );

    // Restore the existing smoke fixture so subsequent editor-history checks retain their focused tab setup.
    await seed('post motor plant', golden);
    await page().evaluate(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.setState({ activeFileId: 'aux-st', openTabs: ` +
        `['aux-st'], workspaceScenarioLink: { workspaceId: 'opaque-workspace-capability', projectSession: 7 } }))`,
    );

    await setFile(invalidProgram, false);
    await click('Test results');
    // A modified document does not block the run (FLW-006): the run saves it first. What the edit does is withdraw the old evidence.
    assert(
      (await page().evaluate(
        `(() => { const run = [...document.querySelectorAll('button')].find((item) => item.textContent?.includes('Run tests')); ` +
          `return Boolean(run) && !run.disabled && ` +
          `!/\\b(\\d+) of \\1 tests passed|Host POSIX scenarios? passed\\./.test(document.body.innerText); })()`,
      )) === true,
      'Edit must hide evidence and leave the run available',
    );
    await setFile(validProgram, true);
    assert(!PASSED_ANY(await text()), 'Saving must not revive stale evidence');

    await page().evaluate(`window.__zplcSmoke.mode = 'malformed'`);
    await click('Run tests');
    await waitFor('base pass with redacted preview', async () => (PASSED_NO_COUNTS.test(await text()) ? true : undefined));
    await openDetails();
    const malformedText = await text();
    assert(
      !malformedText.includes('Scenario evidence') &&
        !malformedText.includes('do-not-render') &&
        (await page().evaluate("!document.querySelector('[data-recorded-motor-output]')")) === true,
      'Malformed preview or secret reached DOM',
    );

    await page().evaluate(`window.__zplcSmoke.mode = 'failed'`);
    await click('Run tests');
    await waitFor('failed scenario preview', async () =>
      (await text()).includes('One or more scenario assertions failed.') ? true : undefined,
    );
    assert(
      (await page().evaluate(
        `(() => { const details = [...document.querySelectorAll(${INNER_DETAILS})].find((item) => item.textContent?.includes('Scenario ` +
          `evidence')); return Boolean(details?.open) && document.body.innerText.includes('Failed') && ` +
          `document.body.innerText.includes('10 ms'); })()`,
      )) === true,
      'Failed preview must start open with failure time',
    );
    const body = await text();
    assert(!body.includes('opaque-workspace-capability') && !body.includes('do-not-render'), 'Opaque token or secret reached DOM');

    const settingsOpened = await page().evaluate(
      `(() => { const button = document.querySelector('button[data-project-settings]'); if (!button) return false; button.click(); ` +
        `return true; })()`,
    );
    assert(settingsOpened === true, 'Could not open Project settings');
    // the Project settings document holds the buttons of the configuration editors (the navigator also says "Project settings")
    await waitFor('Project Settings', async () =>
      (await page().evaluate(`Boolean(document.querySelector('[data-open-config-editor="tasks"]')) ? true : undefined`)) === true
        ? true
        : undefined,
    );
    // the task form is the Tasks editor, a tab of its own (UX-013)
    await page().evaluate(`document.querySelector('[data-open-config-editor="tasks"]')?.click()`);
    await waitFor('the Tasks editor', async () =>
      (await page().evaluate(`Boolean(document.querySelector('[data-config-editor="tasks"]')) ? true : undefined`)) === true
        ? true
        : undefined,
    );
    await page().evaluate(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const state = useIDEStore.getState(); ` +
        `window.__zplcSmoke.taskLimitOriginalConfig = state.projectConfig; window.__zplcSmoke.taskLimitSeeded = ` +
        `Boolean(state.projectConfig); if (state.projectConfig) useIDEStore.setState({ projectConfig: { ...state.projectConfig, tasks: ` +
        `Array.from({ length: 16 }, (_, index) => ({ name: 'Task' + (index + 1), trigger: 'cyclic', interval: 100, priority: 5, ` +
        `programs: [] })) } }); })`,
    );
    await waitFor('task-limit smoke fixture', async () =>
      (await page().evaluate(`window.__zplcSmoke?.taskLimitSeeded && window.__zplcSmoke.taskLimitOriginalConfig ? true : undefined`)) ===
      true
        ? true
        : undefined,
    );
    await waitFor('task limit UI', async () =>
      (await text()).includes('Task limit reached: 16 of 16. Remove a task before adding another.') ? true : undefined,
    );
    await page().evaluate(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const button = ` +
        `[...document.querySelectorAll('button')].find((item) => item.textContent?.includes('Add task')); const originallyDisabled = ` +
        `button?.disabled === true && button?.getAttribute('type') === 'button' && Boolean(button?.getAttribute('aria-describedby')); ` +
        `const before = useIDEStore.getState().projectConfig?.tasks.length; if (button) { button.disabled = false; button.click(); } ` +
        `window.__zplcSmoke.taskLimitUi = Boolean(originallyDisabled && before === 16 && ` +
        `useIDEStore.getState().projectConfig?.tasks.length === 16); })`,
    );
    await waitFor('task-limit functional guard', async () =>
      (await page().evaluate(`window.__zplcSmoke?.taskLimitUi === true ? true : undefined`)) === true ? true : undefined,
    );
    await page().evaluate(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { useIDEStore.setState({ projectConfig: ` +
        `window.__zplcSmoke.taskLimitOriginalConfig }); window.__zplcSmoke.taskLimitRestored = useIDEStore.getState().projectConfig === ` +
        `window.__zplcSmoke.taskLimitOriginalConfig; })`,
    );
    await waitFor('restored task-limit smoke fixture', async () =>
      (await page().evaluate(`window.__zplcSmoke?.taskLimitRestored === true ? true : undefined`)) === true ? true : undefined,
    );
    assert(
      (await page().evaluate(
        `(() => { const list = [...document.querySelectorAll('[role="tablist"]')].find((item) => item.getAttribute('aria-label') === ` +
          `'Editor views'); const tabs = [...list?.querySelectorAll('[role="tab"]') ?? []]; return tabs.filter((tab) => ` +
          `tab.getAttribute('aria-selected') === 'true').length === 1 && ` +
          `document.getElementById('editor-tab-config:tasks')?.getAttribute('aria-selected') === 'true' && ` +
          `document.getElementById('editor-tab-config:tasks')?.tabIndex === 0 && ` +
          `document.getElementById('editor-panel')?.getAttribute('aria-labelledby') === 'editor-tab-config:tasks'; })()`,
      )) === true,
      'The Tasks editor must remain the selected editor tab',
    );
    // the toolchain card is part of the Target editor
    await page().evaluate(
      `import('/src/navigator/openConfigEditor.ts').then(({ openConfigEditorFromNavigator }) => openConfigEditorFromNavigator('target'))`,
    );
    await waitFor('the Target editor', async () =>
      (await page().evaluate(`Boolean(document.querySelector('[data-config-editor="target"]')) ? true : undefined`)) === true
        ? true
        : undefined,
    );
    assert(
      (await text()).includes('Firmware toolchain') && (await text()).includes('Not checked'),
      'Toolchain card did not start in its honest idle state',
    );
    assert(
      (await page().evaluate(
        `(() => { const card = [...document.querySelectorAll('details')].find((item) => item.textContent?.includes('Firmware ` +
          `toolchain')); card?.querySelector('summary')?.click(); const button = [...card?.querySelectorAll('button') ?? []].find((item) ` +
          `=> item.textContent?.includes('Choose checkout & check')); return Boolean(card?.open && button?.getAttribute('type') === ` +
          `'button' && button?.getAttribute('aria-describedby')); })()`,
      )) === true,
      'Toolchain card must expose an accessible human check action',
    );
    await page().evaluate(
      `([...document.querySelectorAll('button')].find((item) => item.textContent?.includes('Choose checkout & check')))?.focus()`,
    );
    await click('Choose checkout & check');
    await waitFor('toolchain attention result', async () => ((await text()).includes('Needs attention') ? true : undefined));
    await waitFor('toolchain action focus return', async () =>
      (await page().evaluate(
        `document.activeElement?.textContent?.includes('Choose checkout & check') && window.__zplcSmoke.toolchainCalls === 1 ? true : ` +
          `undefined`,
      )) === true
        ? true
        : undefined,
    );
    const toolchainText = String(
      await page().evaluate(
        `(() => [...document.querySelectorAll('details')].find((item) => item.textContent?.includes('Firmware toolchain'))?.innerText ?? ` +
          `'')()`,
      ),
    );
    assert(
      toolchainText.includes('Checks only local firmware build prerequisites.') &&
        !toolchainText.includes('Build runtime locally') &&
        !toolchainText.includes('rpi_pico') &&
        !toolchainText.includes('opaque-workspace-capability'),
      'Toolchain attention state leaked a board detail, opaque token, or build action',
    );
    await page().evaluate('window.__zplcSmoke.toolchainReady = true');
    await click('Choose checkout & check');
    await waitFor('ready toolchain build action', async () => ((await text()).includes('Build runtime locally') ? true : undefined));
    const readyToolchainText = await text();
    assert(
      readyToolchainText.includes('trusted checkout only') &&
        readyToolchainText.includes('does not flash, deploy, connect a device, or qualify hardware') &&
        !readyToolchainText.includes('do-not-render'),
      'Ready toolchain build scope or trust copy is missing',
    );
    await page().evaluate(`document.querySelector('button[aria-label="Build runtime locally"]')?.focus()`);
    await click('Build runtime locally');
    await waitFor('local firmware success', async () => ((await text()).includes('Local cross-build completed') ? true : undefined));
    await waitFor('local firmware build focus return', async () =>
      (await page().evaluate(`document.activeElement?.getAttribute('aria-label') === 'Build runtime locally' ? true : undefined`)) === true
        ? true
        : undefined,
    );
    const buildEvidence = (await page().evaluate(
      `(() => { const button = document.querySelector('button[aria-label="Build runtime locally"]'); const body = ` +
        `document.body.innerText; return { focus: document.activeElement === button, target: body.includes('Raspberry Pi Pico'), hash: ` +
        `body.includes('a'.repeat(64)), bytes: body.includes('52 bytes'), safe: !body.includes('do-not-render') && ` +
        `!body.includes('zephyrBoard') }; })()`,
    )) as Record<string, boolean>;
    assert(
      Object.values(buildEvidence).every(Boolean),
      `Safe local build evidence or focus recovery is missing: ${JSON.stringify(buildEvidence)}`,
    );
    await page().evaluate(`window.__zplcSmoke.deferToolchain = true`);
    await click('Choose checkout & check');
    await waitFor('reinspection start', async () => ((await text()).includes('Checking…') ? true : undefined));
    const reinspectionText = await text();
    assert(
      !reinspectionText.includes('Local cross-build completed') &&
        !reinspectionText.includes('a'.repeat(64)) &&
        !reinspectionText.includes('Build runtime locally'),
      'A new inspection must clear prior local-build evidence and capability before it settles',
    );
    await page().evaluate(
      `window.__zplcSmoke.deferToolchain = false; window.__zplcSmoke.resolveToolchain?.(window.__zplcSmoke.toolchainResult(false));`,
    );
    await waitFor('reinspection attention', async () => ((await text()).includes('Needs attention') ? true : undefined));
    await page().evaluate(`window.__zplcSmoke.toolchainReady = true`);
    await click('Choose checkout & check');
    await waitFor('reinspection ready', async () => ((await text()).includes('Build runtime locally') ? true : undefined));
    assert(
      !(await text()).includes('Local cross-build completed') && !(await text()).includes('a'.repeat(64)),
      'A ready reinspection must not revive evidence from a prior checkout',
    );
    await page().evaluate(
      `window.__zplcSmoke.buildMode = 'active'; document.querySelector('button[aria-label="Build runtime locally"]')?.focus()`,
    );
    await click('Build runtime locally');
    await waitFor('active build cancel action', async () => ((await text()).includes('Cancel build') ? true : undefined));
    await page().evaluate(`([...document.querySelectorAll('button')].find((item) => item.textContent?.includes('Cancel build')))?.focus()`);
    await click('Cancel build');
    await waitFor('cancelled local build', async () =>
      (await text()).includes('Build cancelled after local cleanup.') ? true : undefined,
    );
    await waitFor('cancelled local build focus return', async () =>
      (await page().evaluate(`document.activeElement?.getAttribute('aria-label') === 'Build runtime locally' ? true : undefined`)) === true
        ? true
        : undefined,
    );
    assert(
      (await page().evaluate(
        `window.__zplcSmoke.cancelCalls === 1 && document.activeElement?.getAttribute('aria-label') === 'Build runtime locally'`,
      )) === true,
      'Cancel must reach the bridge and return focus after the settled result',
    );
    await page().evaluate(
      `window.__zplcSmoke.buildMode = 'malformed'; document.querySelector('button[aria-label="Build runtime locally"]')?.focus()`,
    );
    await click('Build runtime locally');
    await waitFor('malformed local build failure', async () =>
      (await text()).includes('Firmware build did not complete.') ? true : undefined,
    );
    assert(!(await text()).includes('do-not-render'), 'Malformed firmware build result reached the DOM');
    // back to the settings tab alone, as the rest of the journey expects
    await page().evaluate(
      `import('/src/store/useConfigEditors.ts').then(({ useConfigEditors }) => useConfigEditors.getState().reset()).then(() => ` +
        `document.querySelector('button[data-project-settings]')?.click())`,
    );
    await waitFor('the settings tab again', async () =>
      (await page().evaluate(`document.getElementById('editor-tab-settings') ? true : undefined`)) === true ? true : undefined,
    );
    await page().evaluate(`document.getElementById('editor-tab-settings')?.focus()`);
    await Bun.sleep(50);
    assert(
      (await page().evaluate(`document.activeElement?.id === 'editor-tab-settings'`)) === true,
      'Terminal build focus recovery must not override a later Settings focus',
    );
    await press('ArrowRight');
    await waitFor('settings keyboard file selection', async () =>
      (await page().evaluate(
        `document.activeElement?.id === 'editor-tab-aux-st' && ` +
          `document.getElementById('editor-tab-aux-st')?.getAttribute('aria-selected') === 'true' && ` +
          `!document.getElementById('editor-tab-settings') ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    await page().evaluate(`document.querySelector('button[data-project-settings]')?.click()`);
    await waitFor('settings reopened', async () =>
      (await page().evaluate(`document.getElementById('editor-tab-settings') ? true : undefined`)) === true ? true : undefined,
    );
    await page().evaluate(`document.querySelector('button[aria-label="Close Settings"]')?.click()`);
    await waitFor('settings close focus recovery', async () =>
      (await page().evaluate(
        `document.activeElement?.id === 'editor-tab-aux-st' && ` +
          `document.getElementById('editor-tab-aux-st')?.getAttribute('aria-selected') === 'true' ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    assert(
      (await page().evaluate(
        `(() => { const tab = document.getElementById('editor-tab-aux-st'); const event = new KeyboardEvent('keydown', { key: ` +
          `'ArrowLeft', bubbles: true, cancelable: true }); tab?.dispatchEvent(event); return event.defaultPrevented && ` +
          `document.activeElement === tab && window.__zplcSmoke.getState?.().activeFileId === 'aux-st'; })()`,
      )) === true,
      'Supported keys on a single editor tab must prevent browser scrolling',
    );
    const emptyLd = JSON.stringify({ name: 'Undo smoke', variables: { local: [], outputs: [] }, rungs: [] }, null, 2);
    await page().evaluate(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const state = useIDEStore.getState(); const files = new ` +
        `Map(state.loadedFiles); files.set('motor-ld', { id: 'motor-ld', name: 'Motor.ld.json', path: 'src/Motor.ld.json', language: ` +
        `'LD', content: ${JSON.stringify(emptyLd)}, isModified: false, parentPath: 'src' }); useIDEStore.setState({ loadedFiles: files ` +
        `}); useIDEStore.getState().setActiveFile('motor-ld'); })`,
    );
    await waitFor('LD visual editor', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.getState?.().activeFileId === 'motor-ld' && document.querySelector('[role="toolbar"][aria-label="Visual ` +
          `editor history"]') ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    const visualHistoryControls = await page().evaluate(
      `(() => { const toolbar = document.querySelector('[role="toolbar"][aria-label="Visual editor history"]'); const undo = ` +
        `toolbar?.querySelector('button[aria-label="Undo visual edit"]'); const redo = toolbar?.querySelector('button[aria-label="Redo ` +
        `visual edit"]'); return Boolean(toolbar) && !toolbar?.closest('[role="tablist"]') && undo?.getAttribute('aria-keyshortcuts') ` +
        `=== 'Control+Z' && redo?.getAttribute('aria-keyshortcuts') === 'Control+Shift+Z' && undo?.tabIndex === 0 && redo?.tabIndex ` +
        `=== 0 && undo?.disabled && redo?.disabled; })()`,
    );
    assert(visualHistoryControls === true, 'Visual history toolbar must expose initially disabled, labelled controls');
    await click('Add rung');
    const rungOne = await waitFor('first LD visual change', async () => {
      const content = await page().evaluate(`window.__zplcSmoke.getFileContent?.('motor-ld')`);
      return typeof content === 'string' && content !== emptyLd ? content : undefined;
    });
    await click('Add rung');
    const rungTwo = await waitFor('second LD visual change', async () => {
      const content = await page().evaluate(`window.__zplcSmoke.getFileContent?.('motor-ld')`);
      return typeof content === 'string' && content !== rungOne ? content : undefined;
    });
    assert(
      (await page().evaluate(
        `!document.querySelector('button[aria-label="Undo visual edit"]')?.disabled && document.querySelector('button[aria-label="Redo ` +
          `visual edit"]')?.disabled`,
      )) === true,
      'Visual change must enable only undo',
    );
    const burstUndo = await page().evaluate(
      `(() => { const wrapper = document.querySelector('[role="toolbar"][aria-label="Visual editor history"]')?.parentElement; const ` +
        `first = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }); const second = new ` +
        `KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }); wrapper?.dispatchEvent(first); ` +
        `wrapper?.dispatchEvent(second); return first.defaultPrevented && second.defaultPrevented && ` +
        `window.__zplcSmoke.getFileContent?.('motor-ld') === ${JSON.stringify(emptyLd)}; })()`,
    );
    assert(burstUndo === true, 'Two Ctrl+Z events in one task must traverse C → B → A');
    const burstRedo = await page().evaluate(
      `(() => { const wrapper = document.querySelector('[role="toolbar"][aria-label="Visual editor history"]')?.parentElement; const ` +
        `first = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }); const ` +
        `second = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true }); ` +
        `wrapper?.dispatchEvent(first); wrapper?.dispatchEvent(second); return first.defaultPrevented && second.defaultPrevented && ` +
        `window.__zplcSmoke.getFileContent?.('motor-ld') === ${JSON.stringify(rungTwo)}; })()`,
    );
    assert(burstRedo === true, 'Two Ctrl+Shift+Z events in one task must traverse A → B → C');
    await page().evaluate(`document.querySelector('button[data-project-settings]')?.click()`);
    await waitFor('settings over LD', async () =>
      (await page().evaluate(`document.getElementById('editor-tab-settings') ? true : undefined`)) === true ? true : undefined,
    );
    assert(
      (await page().evaluate(
        `(() => { const event = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }); ` +
          `document.getElementById('editor-panel')?.dispatchEvent(event); return !event.defaultPrevented && ` +
          `window.__zplcSmoke.getFileContent?.('motor-ld') === ${JSON.stringify(rungTwo)}; })()`,
      )) === true,
      'Settings must not receive visual undo shortcuts from an underlying LD tab',
    );
    await page().evaluate(`document.querySelector('button[aria-label="Close Settings"]')?.click()`);
    await waitFor('LD after settings shortcut test', async () =>
      (await page().evaluate(
        `window.__zplcSmoke.getState?.().activeFileId === 'motor-ld' && !document.getElementById('editor-tab-settings') ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    assert(
      (await page().evaluate(
        `(() => { const wrapper = document.querySelector('[role="toolbar"][aria-label="Visual editor history"]')?.parentElement; const ` +
          `input = document.createElement('textarea'); wrapper?.append(input); input.focus(); const event = new KeyboardEvent('keydown', ` +
          `{ key: 'z', ctrlKey: true, bubbles: true, cancelable: true }); input.dispatchEvent(event); input.remove(); return ` +
          `!event.defaultPrevented && window.__zplcSmoke.getFileContent?.('motor-ld') === ${JSON.stringify(rungTwo)}; })()`,
      )) === true,
      'Visual shortcuts must leave editable controls inside the visual panel alone',
    );
    await page().evaluate(`import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => useIDEStore.getState().setActiveFile('aux-st'))`);
    await waitFor('Aux ST after visual history smoke', async () =>
      (await page().evaluate(`window.__zplcSmoke.getState?.().activeFileId === 'aux-st' ? true : undefined`)) === true ? true : undefined,
    );
    await page().evaluate(
      `import('/src/store/useIDEStore.ts').then(({ useIDEStore }) => { const state = useIDEStore.getState(); useIDEStore.setState({ ` +
        `projectConfigDirty: true, debug: { ...state.debug, forcedValues: new Map(), forcesUnconfirmed: false } }); ` +
        `window.__zplcSmoke.closeDirty = useIDEStore.getState().hasUnsavedChanges(); })`,
    );
    await waitFor('dirty project before close', async () =>
      (await page().evaluate('window.__zplcSmoke.closeDirty ? true : undefined')) === true ? true : undefined,
    );
    await page().evaluate(
      `import('/src/store/useShellLayout.ts').then(({ useShellLayout }) => { const shell = useShellLayout.getState(); ` +
        `shell.showActivity('project'); shell.setNavigatorMode('files'); })`,
    );
    await waitFor('Explorer in the primary sidebar before close project', async () =>
      (await page().evaluate(`Boolean(document.querySelector('[aria-label="Primary sidebar"] [role="tree"]')) ? true : undefined`)) === true
        ? true
        : undefined,
    );
    assert(
      (await page().evaluate(`Boolean(document.querySelector('button[aria-label="Close project"]'))`)) === false,
      'Close project is a File command (SHL-013): the Explorer has no control for it',
    );
    await page().evaluate(`import('/src/commands/bus.ts').then(({ runCommand }) => runCommand('file.closeProject'))`);
    await Bun.sleep(100);
    const closeDialog = (await page().evaluate(
      `(() => { const dialog = document.querySelector('[role="alertdialog"]'); return { dialog: dialog?.textContent ?? null, project: ` +
        `false }; })()`,
    )) as { dialog: string | null; project: boolean };
    assert(
      closeDialog.dialog?.includes('Discard unsaved changes?'),
      `Unsaved close confirmation did not open: ${JSON.stringify(closeDialog)}`,
    );
    assert(
      (await page().evaluate(
        `(() => { const dialog = document.querySelector('[role="alertdialog"]'); return dialog?.textContent?.includes('Changes to this ` +
          `project will be lost when it closes.') && [...dialog.querySelectorAll('button')].some((button) => button.textContent?.trim() ` +
          `=== 'Continue editing') && [...dialog.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Save all ` +
          `and close') && [...dialog.querySelectorAll('button')].some((button) => button.textContent?.trim() === 'Discard changes ` +
          `and close'); })()`,
      )) === true,
      'Unsaved close confirmation must explain the loss and offer save, discard and cancel',
    );
    assert(
      (await page().evaluate(
        `(() => { const dialog = document.querySelector('[role="alertdialog"]'); return ` +
          `Boolean(dialog?.contains(document.activeElement)) && document.activeElement?.textContent?.trim() === 'Continue editing'; })()`,
      )) === true,
      'An alert dialog must start with focus on Cancel, inside the dialog',
    );
    await page().command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', modifiers: 8 });
    await page().command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', modifiers: 8 });
    assert(
      (await page().evaluate(`document.activeElement?.textContent?.trim() === 'Save all and close'`)) === true,
      'Shift+Tab must wrap inside the dialog',
    );
    await press('Tab');
    assert(
      (await page().evaluate(`document.activeElement?.textContent?.trim() === 'Continue editing'`)) === true,
      'Tab must wrap inside the dialog',
    );
    await press('Tab');
    assert(
      (await page().evaluate(`document.activeElement?.textContent?.trim() === 'Discard changes and close'`)) === true,
      'Tab must stay within the dialog controls',
    );
    await press('Escape');
    await waitFor('unsaved close cancellation focus recovery', async () =>
      (await page().evaluate(
        `!document.querySelector('[role="alertdialog"]') && window.__zplcSmoke.getState?.().activeFileId === 'aux-st' ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    await page().evaluate(`import('/src/commands/bus.ts').then(({ runCommand }) => runCommand('file.closeProject'))`);
    await waitFor('unsaved close confirmation reopened', async () =>
      (await page().evaluate(`document.querySelector('[role="alertdialog"]') ? true : undefined`)) === true ? true : undefined,
    );
    await click('Discard changes and close');
    await waitFor('explicit unsaved project discard', async () =>
      (await page().evaluate(
        `!document.querySelector('[role="alertdialog"]') && window.__zplcSmoke.getState?.().isProjectOpen === false ? true : undefined`,
      )) === true
        ? true
        : undefined,
    );
    assert([...browserErrors, ...page().errors].length === 0, `Browser errors: ${[...browserErrors, ...page().errors].join(' | ')}`);
    console.log('Studio renderer vertical smoke passed at 1366x768 (mock bridge backed by a real native POSIX Tool API result; not HIL).');
  } finally {
    if (cdp) browserErrors.push(...cdp.errors);
    cdp?.close();
    await stop(browser);
    await stop(vite);
    if (tempRoot.startsWith(join(tmpdir(), 'zplc-studio-smoke-')) && existsSync(tempRoot))
      rmSync(tempRoot, { recursive: true, force: true });
  }
}

await main();
