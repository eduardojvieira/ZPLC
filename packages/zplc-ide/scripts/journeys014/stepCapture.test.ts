import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import { setupDom } from '../../src/test/dom';
import type { App } from '../journeyApp';
import { decodePng } from '../ux/compare';
import type { ElementMeasure } from '../ux/measurement';
import {
  classifyDifference,
  coverage,
  journeysReport,
  liveFaults,
  pageBoxes,
  stepShot,
  SURFACES,
  surfacesIn,
  type StepRecord,
} from './stepCapture';

await setupDom();

type Block = { x: number; y: number; width: number; height: number; level: number };
/** A PNG of one grey level with blocks of other levels (8 bits RGBA, filter 0). */
function png(width: number, height: number, level: number, blocks: Block[] = []): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const block = blocks.find((b) => x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height);
      const shade = block?.level ?? level;
      raw.set([shade, shade, shade, 255], y * (width * 4 + 1) + 1 + x * 4);
    }
  const chunk = (type: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'ascii');
    return Buffer.concat([head, body, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A pale grey text on white: the contrast detector finds it. */
const paleText: ElementMeasure = {
  name: 'p[data-pale]',
  parent: null,
  rect: { x: 10, y: 10, width: 100, height: 20 },
  scroll: { width: 100, height: 20 },
  client: { width: 100, height: 20 },
  overflowX: 'visible',
  overflowY: 'visible',
  textOverflow: 'clip',
  lineClamp: false,
  text: 'Open project',
  readable: false,
  color: [220, 220, 220, 1],
  background: [255, 255, 255, 1],
  fontSize: 13,
  fontWeight: 400,
  control: false,
  disabled: false,
  focusRing: null,
  blocked: null,
  clip: { x: 0, y: 0, width: 1440, height: 900 },
  modal: false,
  field: null,
};

/** A page that answers the scripts of a step capture: the picture, the measurement, the surfaces and the 3D canvases. */
function fakeApp(seen: string[]): App & { scripts: string[] } {
  const scripts: string[] = [];
  return {
    scripts,
    cdp: { command: async () => ({ data: png(4, 4, 90).toString('base64') }) },
    eval: async (expression: string) => {
      scripts.push(expression);
      if (expression.includes('function collectMeasurement'))
        return { viewport: { width: 1440, height: 900 }, locale: 'es', elements: [paleText], scene: null };
      if (expression.includes('function findTextOutOfBox')) return [];
      if (expression.includes('function surfacesIn')) return seen;
      if (expression.includes('function pageBoxes'))
        return {
          live: [{ name: 'Output clock', rect: { x: 0, y: 800, width: 60, height: 16 } }],
          landmarks: [{ name: '.monaco-editor', rect: { x: 300, y: 100, width: 800, height: 500 } }],
        };
      if (expression.includes('[data-plant-canvas]')) return [];
      return undefined;
    },
  } as unknown as App & { scripts: string[] };
}

const untouchable = new Proxy({} as App, {
  get: (_, name) => () => {
    throw new Error(`the capture touched the app (${String(name)})`);
  },
});

const cacheFolder = (name: string) => join(mkdtempSync(join(tmpdir(), `jrn-steps-${name}-`)), '.cache', name);

describe('each step of a golden journey is captured and measured', () => {
  test('with ZPLC_JOURNEY_CAPTURE unset a step does nothing at all', async () => {
    await stepShot(untouchable, 4, 1, 'the project open', {});
  });

  test('a step leaves its picture and one manifest record with what the detectors found and the surfaces seen', async () => {
    const folder = cacheFolder('dev-es');
    const app = fakeApp(['assistant', 'preferences']);
    const env = { ZPLC_JOURNEY_CAPTURE: folder, ZPLC_JOURNEY_LOCALE: 'es' };
    await stepShot(app, 4, 2, 'the assistant set up in Preferences', env);
    await stepShot(app, 5, 11, 'the rungs the agent drew', { ...env, ZPLC_JOURNEY_EXECUTABLE: '/opt/zplc/zplc' });
    const notice = { title: 'Una prueba falló una comprobación', keys: ['notices.tests.assertion'], covered: ['agent-mode-ask'] };
    await stepShot(app, 4, '06-notice', 'a notice over the Ask mode', env, { notice });

    expect(readdirSync(folder).sort()).toEqual(['j4-s02.png', 'j4-s06-notice.png', 'j5-s11.png', 'manifest.json']);
    const { captures } = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as { captures: StepRecord[] };
    expect(captures).toHaveLength(3);
    const [first, second, third] = captures;
    expect(first).toMatchObject({
      name: 'j4-s02',
      file: 'j4-s02.png',
      journey: 4,
      step: 2,
      label: 'the assistant set up in Preferences',
      locale: 'es',
      build: 'dev',
      surfaces: ['assistant', 'preferences'],
      canvases: [],
    });
    expect(first!.commit).toMatch(/^[0-9a-f]{40}$|^unknown$/);
    expect(first!.defects.some((defect) => defect.kind === 'contrast' && defect.where === 'p[data-pale]')).toBe(true);
    expect(second).toMatchObject({ name: 'j5-s11', journey: 5, step: 11, build: 'packaged' });
    // the boxes a difference is traced to: what is live by nature, and every measured element and landmark of the page
    expect(first!.live).toEqual([{ name: 'Output clock', rect: { x: 0, y: 800, width: 60, height: 16 } }]);
    expect(first!.boxes).toContainEqual({ name: 'p[data-pale]', rect: paleText.rect });
    expect(first!.boxes).toContainEqual({ name: '.monaco-editor', rect: { x: 300, y: 100, width: 800, height: 500 } });
    expect(third).toMatchObject({ name: 'j4-s06-notice', step: '06-notice', evidence: { notice } });
    // the motion style of a capture is taken away again: the journey goes on with the page as it was
    expect(app.scripts.filter((script) => script.includes('jrn-step-still')).length).toBe(3 * 2);
  });

  test('a step waits for the page to hold still: pictures are taken until two in a row show the same', async () => {
    const folder = cacheFolder('dev-en');
    const app = fakeApp([]);
    const pictures = [png(4, 4, 90), png(4, 4, 120), png(4, 4, 120)];
    app.cdp.command = (async () => ({ data: (pictures.shift() ?? png(4, 4, 120)).toString('base64') })) as App['cdp']['command'];
    await stepShot(app, 4, 1, 'the project open', { ZPLC_JOURNEY_CAPTURE: folder });
    expect(pictures).toHaveLength(0);
    const [record] = (JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as { captures: StepRecord[] }).captures;
    expect(record!.settle).toMatchObject({ settled: true, pictures: 3 });
    expect(decodePng(readFileSync(join(folder, 'j4-s01.png'))).data[0]).toBe(120);
  });

  test('a step waits while an editor or a plant still says it is loading, even when two pictures in a row are the same', async () => {
    const folder = cacheFolder('dev-es');
    const app = fakeApp([]);
    let loading = 2;
    const evaluate = app.eval.bind(app);
    app.eval = (async (expression: string) =>
      expression.includes('function loadingShown') ? loading-- > 0 : evaluate(expression)) as App['eval'];
    await stepShot(app, 3, 7, 'the Guide of the lesson', { ZPLC_JOURNEY_CAPTURE: folder, ZPLC_JOURNEY_LOCALE: 'es' });
    const [record] = (JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as { captures: StepRecord[] }).captures;
    expect(record!.settle).toMatchObject({ settled: true, pictures: 4 });
  });

  test('a step already captured in the folder is refused: a run never overwrites a picture', async () => {
    const folder = cacheFolder('dev-en');
    const env = { ZPLC_JOURNEY_CAPTURE: folder };
    await stepShot(fakeApp([]), 4, 1, 'the project open', env);
    await expect(stepShot(fakeApp([]), 4, 1, 'the project open', env)).rejects.toThrow('j4-s01.png is already in');
  });
});

describe('the seven surfaces a step shows are told apart by the page', () => {
  const page = (html: string) => {
    document.body.innerHTML = html;
    return surfacesIn(document);
  };
  const tab = (id: string, selected = true) => `<div role="tab" id="editor-tab-${id}" aria-selected="${selected}"></div>`;
  const lines = (text: string) => `<div class="monaco-editor"><div class="view-lines"><div class="view-line">${text}</div></div></div>`;

  test('the text editor counts with a program in it, and not empty, nor a difference in the review document', () => {
    expect(page(`${tab('file:src/FirstBlink.st')}${lines('PROGRAM FirstBlink')}`)).toEqual(['text-editor']);
    expect(page(`${tab('file:src/Blink.il')}${lines('LD TRUE')}`)).toEqual(['text-editor']);
    expect(page(`${tab('file:src/FirstBlink.st')}${lines('&nbsp;')}`)).toEqual([]);
    expect(page(`${tab('review:changes')}<div class="monaco-diff-editor">${lines('PROGRAM FirstBlink')}</div>`)).toEqual([]);
  });

  test('a graphical editor is an open Ladder, FBD or SFC document', () => {
    expect(page(`${tab('file:src/BeltToSensor.ld.json')}<div data-ld-toolbox></div>`)).toEqual(['graphical-editor']);
    expect(page(`${tab('file:src/Mix.fbd.json')}<div class="react-flow"></div>`)).toEqual(['graphical-editor']);
    expect(page(`${tab('file:src/Seq.sfc.json')}<div class="react-flow"></div>`)).toEqual(['graphical-editor']);
    expect(page(`${tab('file:src/BeltToSensor.ld.json', false)}<div data-ld-toolbox></div>`)).toEqual([]);
  });

  test('a reading counts only with a figure on its page', () => {
    expect(page('<div data-reading-page="ld-1"><figure data-reading-block="ld-figure"></figure></div>')).toEqual(['reading-figure']);
    expect(page('<div data-reading-page="ld-1"><p>Text only</p></div>')).toEqual([]);
  });

  test('the Guide counts once a Check has a result, passed or failed', () => {
    const guide = (grade: string) => `<aside data-sidebar-kind="secondary"><section data-learn-grade="${grade}"></section></aside>`;
    expect(page(guide('passed'))).toEqual(['guide-check']);
    expect(page(guide('failed'))).toEqual(['guide-check']);
    expect(page(guide('none'))).toEqual([]);
  });

  test('the plant counts with its scene drawn and fed by a running program, not while it waits for Run or is edited', () => {
    const plant = (inside: string, visible = 'true') =>
      `<div data-plant-document data-visible="${visible}"><div data-plant-panel><canvas data-plant-canvas></canvas>${inside}</div></div>`;
    expect(page(plant(''))).toEqual(['plant-running']);
    expect(page(plant('<p data-plant-unbound>Waiting for Run</p>'))).toEqual([]);
    expect(page(plant('<div data-plant-editor></div>'))).toEqual([]);
    expect(page(plant('', 'false'))).toEqual([]);
  });

  test('Preferences count while their tab is the one shown, and the Assistant while its panel is in a sidebar', () => {
    expect(page(`${tab('preferences')}<div data-preferences-document></div>`)).toEqual(['preferences']);
    expect(page(`${tab('preferences', false)}<div data-preferences-document></div>`)).toEqual([]);
    expect(page('<aside data-sidebar-kind="secondary"><div role="region"><button id="agent-mode-ask"></button></div></aside>')).toEqual([
      'assistant',
    ]);
  });

  test('a page that shows several surfaces lists each of them once, in the order of the seven', () => {
    expect(
      page(`${tab('preferences')}<div data-preferences-document></div><aside data-sidebar-kind="secondary">
        <button id="agent-mode-ask"></button><section data-learn-grade="passed"></section></aside>`),
    ).toEqual(['guide-check', 'preferences', 'assistant']);
  });
});

const step = (name: string, surfaces: string[], extra: Partial<StepRecord> = {}): StepRecord => ({
  name,
  file: `${name}.png`,
  journey: Number(name.slice(1, name.indexOf('-'))),
  step: Number(name.slice(name.indexOf('-s') + 2)),
  label: `step ${name}`,
  locale: 'en',
  build: 'dev',
  commit: 'abc',
  surfaces,
  defects: [],
  canvases: [],
  live: [],
  boxes: [],
  ...extra,
});

describe('a difference is traced to the elements under its changed pixels, and live content is told apart', () => {
  const picture = (blocks: Block[] = []) => decodePng(png(120, 60, 200, blocks));
  const clock = { name: 'Output clock', rect: { x: 0, y: 40, width: 30, height: 12 } };
  const boxes = [
    { name: 'main', rect: { x: 0, y: 0, width: 120, height: 60 } },
    { name: 'button[data-save]', rect: { x: 60, y: 5, width: 20, height: 10 } },
  ];

  test('changed pixels all inside live elements are live, named by those elements', () => {
    expect(classifyDifference(picture(), picture([{ x: 2, y: 42, width: 8, height: 6, level: 0 }]), [clock], boxes)).toEqual({
      kind: 'live',
      elements: ['Output clock'],
    });
  });

  test('any changed pixel outside them is to explain, with each region and the smallest element that holds it', () => {
    const changed = picture([
      { x: 2, y: 42, width: 8, height: 6, level: 0 },
      { x: 62, y: 7, width: 5, height: 4, level: 0 },
      { x: 100, y: 30, width: 3, height: 3, level: 90 },
    ]);
    expect(classifyDifference(picture(), changed, [clock], boxes)).toEqual({
      kind: 'to explain',
      live: ['Output clock'],
      regions: [
        { rect: { x: 62, y: 7, width: 5, height: 4 }, under: 'button[data-save]' },
        { rect: { x: 100, y: 30, width: 3, height: 3 }, under: 'main' },
      ],
    });
  });

  test('a region no measured element holds is said so, and pictures of different sizes are to explain', () => {
    expect(classifyDifference(picture(), picture([{ x: 62, y: 7, width: 2, height: 2, level: 0 }]), [], [])).toEqual({
      kind: 'to explain',
      live: [],
      regions: [{ rect: { x: 62, y: 7, width: 2, height: 2 }, under: 'no measured element' }],
    });
    expect(classifyDifference(picture(), decodePng(png(10, 10, 200)), [], boxes)).toEqual({
      kind: 'to explain',
      live: [],
      regions: [{ rect: { x: 0, y: 0, width: 120, height: 60 }, under: 'the pictures differ in size' }],
    });
  });

  // an edge between a black half and a white half, its pixels of the border drawn grey, as text and borders are smoothed
  const edge = (border: number, blocks: Block[] = []) =>
    decodePng(
      png(120, 60, 0, [
        { x: 61, y: 0, width: 59, height: 60, level: 255 },
        { x: 60, y: 0, width: 1, height: 60, level: border },
        ...blocks,
      ]),
    );

  test('a border pixel of an edge drawn a little lighter or darker is antialias, its region traced as any other', () => {
    expect(classifyDifference(edge(100), edge(140), [], boxes)).toEqual({
      kind: 'antialias',
      live: [],
      regions: [{ rect: { x: 60, y: 0, width: 1, height: 60 }, under: 'main' }],
    });
  });

  test('the same small change in a flat area, or a large change on the edge, is to explain', () => {
    expect(classifyDifference(edge(100), edge(100, [{ x: 20, y: 20, width: 1, height: 1, level: 40 }]), [], boxes)).toMatchObject({
      kind: 'to explain',
      regions: [{ rect: { x: 20, y: 20, width: 1, height: 1 }, under: 'main' }],
    });
    expect(classifyDifference(edge(100), edge(250), [], boxes)).toMatchObject({ kind: 'to explain' });
  });

  test('antialias next to a change to explain does not hide it: the whole difference is to explain', () => {
    const both = edge(140, [{ x: 20, y: 20, width: 1, height: 1, level: 40 }]);
    expect(classifyDifference(edge(100), both, [], boxes)).toMatchObject({
      kind: 'to explain',
      regions: [
        { rect: { x: 60, y: 0, width: 1, height: 60 }, under: 'main' },
        { rect: { x: 20, y: 20, width: 1, height: 1 }, under: 'main' },
      ],
    });
  });

  test('identical pictures have nothing to classify', () => {
    expect(classifyDifference(picture(), picture(), [clock], boxes)).toEqual({ kind: 'same' });
  });
});

describe('the elements live by nature are found on the page', () => {
  test('the time of an Output line, the latency, the caret, the 3D canvas and the endpoint of the scripted model are live', () => {
    document.body.innerHTML = `
      <div data-output-level="normal"><div><label>Detailed output</label><span data-output-hidden>1 hidden</span></div>
        <div><svg></svg><span>[11:00:01]</span><span>Opened project</span></div></div>
      <div data-assistant-settings><input value="http://127.0.0.1:39139"><input value="mock-plc-1">
        <p role="status">The connection works (21 ms).</p></div>
      <div class="monaco-editor"><div class="cursor"></div><span class="inline-debug-value-true">Lamp=TRUE</span></div>
      <canvas data-plant-canvas></canvas>
      <button id="console-tab-trace">Trace <span>12</span></button>
      <div data-faceplate><table><tr><th>Name</th><th>Value</th></tr>
        <tr data-output="FirstBlink.Lamp"><td>Lamp</td><td>TRUE</td></tr></table></div>
      <section><div data-status-line><span data-status-item>Simulation</span>
        <span data-status-item><span role="status">Running slower than real time</span></span></div></section>
      <div id="editor-panel" style="overflow: auto">Preferences of this computer</div>`;
    const real = Element.prototype.getBoundingClientRect;
    // happy-dom has no layout: every element gets a box
    Element.prototype.getBoundingClientRect = () => ({ x: 1, y: 2, width: 3, height: 4 }) as DOMRect;
    const panel = document.getElementById('editor-panel')!;
    Object.defineProperties(panel, { scrollHeight: { value: 1890 }, clientHeight: { value: 700 }, scrollTop: { value: 40 } });
    try {
      const { live, landmarks, scrolls } = pageBoxes();
      expect(live.map((box) => box.name)).toEqual([
        'Output clock',
        'connection time',
        'editor caret',
        '3D canvas',
        'inline live values',
        'Trace sample count',
        'operational status',
        'Live I/O values',
        'endpoint of the scripted model',
      ]);
      expect(live[0]!.rect).toEqual({ x: 1, y: 2, width: 3, height: 4 });
      // a live element keeps its text, so that only its changing values may differ: a table row by row, cell by cell
      expect(live.find((box) => box.name === 'operational status')?.text).toBe('Running slower than real time');
      expect(live.find((box) => box.name === 'Live I/O values')?.text).toBe('Name | Value / Lamp | TRUE');
      expect(live.find((box) => box.name === 'endpoint of the scripted model')?.text).toBe('http://127.0.0.1:39139');
      expect(landmarks.map((box) => box.name)).toEqual(['.monaco-editor', '[data-plant-canvas]', '#editor-panel', '[data-status-line]']);
      // a landmark keeps its text, so a region can be traced to a text that differs between two pictures
      expect(landmarks.find((box) => box.name === '#editor-panel')?.text).toBe('Preferences of this computer');
      // and an element that scrolls keeps its scroll, so a scrollbar that differs is read from both pages
      expect(scrolls).toEqual([
        { name: 'div#editor-panel', rect: { x: 1, y: 2, width: 3, height: 4 }, top: 40, height: 1890, client: 700 },
      ]);
    } finally {
      Element.prototype.getBoundingClientRect = real;
    }
  });
});

describe('a live element may differ only in its changing values', () => {
  const at = { x: 0, y: 0, width: 40, height: 10 };
  const lit = decodePng(png(120, 60, 0, [{ x: 0, y: 0, width: 60, height: 30, level: 200 }]));
  const status = (text: string) => [{ name: 'operational status', rect: at, text }];
  test('the status line may change its numbers, not its words: the other words are a state', () => {
    expect(liveFaults(lit, status('Running 10 ms'), lit, status('Running 12 ms'))).toEqual([]);
    expect(liveFaults(lit, status('Running'), lit, status('Running slower than real time'))).toEqual([
      { kind: 'state', rect: at, text: 'state of operational status: "Running" and "Running slower than real time"' },
    ]);
    expect(liveFaults(lit, status('Stopped'), lit, status('Running'))).toEqual([
      { kind: 'state', rect: at, text: 'state of operational status: "Stopped" and "Running"' },
    ]);
  });

  test('the Live I/O table may change its values, not its rows, names or columns', () => {
    const table = (text: string) => [{ name: 'Live I/O values', rect: at, text }];
    expect(liveFaults(lit, table('Name | Value / Lamp | TRUE'), lit, table('Name | Value / Lamp | FALSE'))).toEqual([]);
    expect(liveFaults(lit, table('Name | Value / Lamp | TRUE'), lit, table('Name | Value'))).toEqual([
      { kind: 'state', rect: at, text: 'state of Live I/O values: "Name | Value / Lamp | #" and "Name | Value"' },
    ]);
  });

  test('only the Value column of the Live I/O table is masked: another address is a state', () => {
    const head = 'Output | Type | Address | Value / ';
    const table = (row: string) => [{ name: 'Live I/O values', rect: at, text: `${head}${row}` }];
    expect(liveFaults(lit, table('Lamp | BOOL | %QX0.0 | FALSE'), lit, table('Lamp | BOOL | %QX0.0 | TRUE'))).toEqual([]);
    expect(liveFaults(lit, table('Lamp | BOOL | %QX0.0 | FALSE'), lit, table('Lamp | BOOL | %QX0.1 | TRUE'))).toEqual([
      {
        kind: 'state',
        rect: at,
        text: `state of Live I/O values: "${head}Lamp | BOOL | %QX0.0 | #" and "${head}Lamp | BOOL | %QX0.1 | #"`,
      },
    ]);
  });

  test('an IEC address is never masked, in any live text', () => {
    const values = (text: string) => [{ name: 'inline live values', rect: at, text }];
    expect(liveFaults(lit, values('%QX0.0 = 1'), lit, values('%QX0.0 = 0'))).toEqual([]);
    expect(liveFaults(lit, values('%QX0.0 = 1'), lit, values('%IW2 = 1'))).toEqual([
      { kind: 'text', rect: at, text: 'text of inline live values: "%QX0.0 = #" and "%IW2 = #"' },
    ]);
  });

  test('a live element shown in one run only is a state, and any other live text that differs in words is a text', () => {
    const clock = (text: string) => [{ name: 'Output clock', rect: at, text }];
    expect(liveFaults(lit, clock('[11:00:01]'), lit, clock('[11:00:07]'))).toEqual([]);
    expect(liveFaults(lit, clock('[11:00:01]'), lit, clock('Opened'))).toEqual([
      { kind: 'text', rect: at, text: 'text of Output clock: "[#]" and "Opened"' },
    ]);
    expect(liveFaults(lit, status('Running'), lit, [])).toEqual([
      { kind: 'state', rect: at, text: 'state of operational status: shown in the first run only' },
    ]);
  });

  test('a 3D canvas must not be blank in either run', () => {
    const blank = decodePng(png(120, 60, 30));
    const canvas = [{ name: '3D canvas', rect: { x: 0, y: 0, width: 120, height: 60 } }];
    expect(liveFaults(lit, canvas, lit, canvas)).toEqual([]);
    expect(liveFaults(lit, canvas, blank, canvas)).toEqual([
      { kind: 'state', rect: canvas[0]!.rect, text: 'state of 3D canvas: blank in the second run (variance 0)' },
    ]);
  });
});

describe('a 3D canvas blank in both runs is a state, even when the two pictures are the same', () => {
  test('a same row with a blank canvas is a state with the canvas of each run', () => {
    const folder = cacheFolder('blank');
    const canvas = { name: '3D canvas', rect: { x: 0, y: 0, width: 4, height: 4 } };
    for (const run of ['dev-en', 'packaged-en']) {
      mkdirSync(join(folder, run), { recursive: true });
      writeFileSync(join(folder, run, 'j1-s16.png'), png(4, 4, 30));
      const captures = [step('j1-s16', ['plant-running'], { live: [canvas] })];
      writeFileSync(join(folder, run, 'manifest.json'), JSON.stringify({ captures }));
    }
    expect(journeysReport(folder)).toMatchObject({ same: 0, state: 1 });
    expect(readFileSync(join(folder, 'differences.md'), 'utf8')).toMatch(
      /\| j1-s16 .*\| state: \(0,0 4x4\) state of 3D canvas: blank in the first run \(variance 0\); .*blank in the second run/m,
    );
  });
});

describe('the coverage of the seven surfaces over the journeys', () => {
  test('every surface lists the steps that show it, and the ones no step shows are missing', () => {
    const result = coverage([
      step('j4-s01', ['preferences']),
      step('j4-s02', ['assistant', 'preferences']),
      step('j5-s03', ['text-editor']),
      step('j5-s03', ['text-editor'], { build: 'packaged' }),
    ]);
    expect(result.seen.preferences).toEqual(['j4-s01', 'j4-s02']);
    expect(result.seen['text-editor']).toEqual(['j5-s03']);
    expect(result.missing).toEqual(['graphical-editor', 'reading-figure', 'guide-check', 'plant-running']);
    expect(coverage(SURFACES.map((surface, at) => step(`j1-s0${at}`, [surface]))).missing).toEqual([]);
  });
});

describe('the report sets each step of the development host against the same step of the packaged app', () => {
  function run(folder: string, pictures: Record<string, number>, defects: Record<string, string> = {}) {
    mkdirSync(folder, { recursive: true });
    for (const [name, level] of Object.entries(pictures)) writeFileSync(join(folder, `${name}.png`), png(4, 4, level));
    const captures = Object.entries(pictures).map(([name, level]) =>
      step(name, name === 'j4-s01' ? ['preferences'] : [], {
        defects: defects[name] ? [{ kind: 'contrast', where: defects[name]!, detail: '1.2 to 1' }] : [],
        // the clock of j5-s03 covers its whole picture; j4-s02 has a button there and nothing live
        live:
          name === 'j5-s03'
            ? [{ name: 'Output clock', rect: { x: 0, y: 0, width: 4, height: 4 }, text: `[11:00:0${level % 10}]` }]
            : name === 'j1-s17'
              ? [
                  {
                    name: 'operational status',
                    rect: { x: 0, y: 0, width: 4, height: 4 }, // the status line of j1-s17 reads another state in the packaged app
                    text: folder.includes('packaged') ? 'Running slower than real time' : 'Running',
                  },
                ]
              : [],
        settle: { settled: !(name === 'j4-s03' && folder.endsWith('packaged-en')), pictures: 3, ms: 900 },
        boxes: [{ name: 'button[data-save]', rect: { x: 0, y: 0, width: 4, height: 4 } }],
      }),
    );
    writeFileSync(join(folder, 'manifest.json'), `${JSON.stringify({ captures }, null, 2)}\n`);
  }

  test('one row per step says same or differs with its measure, the detector records of each run and an explanation to write', () => {
    const folder = cacheFolder('trial');
    run(
      join(folder, 'dev-en'),
      { 'j1-s17': 100, 'j4-s01': 100, 'j4-s02': 100, 'j4-s03': 100, 'j5-s01': 100, 'j5-s03': 100 },
      { 'j4-s02': 'button[data-dev]' },
    );
    run(
      join(folder, 'packaged-en'),
      { 'j1-s17': 110, 'j4-s01': 100, 'j4-s02': 180, 'j4-s03': 101, 'j5-s02': 100, 'j5-s03': 120 },
      { 'j4-s02': 'button[data-packaged]' },
    );
    run(join(folder, 'dev-en-repeat'), { 'j4-s01': 100, 'j4-s02': 140, 'j5-s01': 100 });

    const result = journeysReport(folder);

    expect(result).toMatchObject({
      same: 1,
      live: 1,
      rasterization: 1,
      state: 1,
      toExplain: 1,
      onlyOne: 2,
      notSettled: 1,
      notRun: ['dev-es', 'packaged-es'],
    });
    const report = readFileSync(join(folder, 'differences.md'), 'utf8');
    expect(report).toContain('| j4-s01 | step j4-s01 | same |');
    const row = report.split('\n').find((line) => line.startsWith('| j4-s02 | step j4-s02 |'))!;
    expect(row.split(' | ').slice(2)).toEqual([
      'differs: 16 pixels outside the 3D canvases (up to 80 of 255), 0 inside',
      'contrast button[data-dev]',
      'contrast button[data-packaged]',
      '(0,0 4x4) under button[data-save]',
      // the cause of each region, and whether the same region also differs between two development runs
      'to explain: (0,0 4x4) to explain: up to 80 of 255 on 16 pixels, also differs dev vs dev |',
    ]);
    // a step whose page did not hold still is flagged, never silently compared
    expect(report).toMatch(
      new RegExp(
        '\\| j4-s03 .*\\| not settled after 8 s in packaged; ' +
          'rasterization: \\(0,0 4x4\\) rasterization: at most 1 of 255 on 16 pixels, invisible \\|$',
        'm',
      ),
    );
    // a live element whose words differ is no longer live: a state, with its crop
    expect(report).toMatch(
      /\| j1-s17 .*\| state: \(0,0 4x4\) state of operational status: "Running" and "Running slower than real time" \|$/m,
    );
    // every region of a difference has its crop (dev, packaged, their difference) on a sheet of at most 8
    expect(readdirSync(join(folder, 'crops')).sort()).toEqual([
      'en-01.html',
      'en-j1-s17-1.png',
      'en-j4-s02-1.png',
      'en-j4-s03-1.png',
      // a live row has its crop too
      'en-j5-s03-1.png',
      'index.html',
      'repeat-01.html',
      'repeat-j4-s02-1.png',
    ]);
    expect(report).toContain('| j5-s03 | step j5-s03 | differs: 16 pixels');
    expect(report).toMatch(/\| j5-s03 .*\| live: Output clock \|$/m);
    // a state, a text, a presence or a layout is drawn in the tone of a change; rasterization in the neutral one
    const sheet = readFileSync(join(folder, 'crops', 'en-01.html'), 'utf8');
    expect(sheet).toMatch(/<section class="changed"><h2>j1-s17 region 1 of 1<\/h2>/);
    expect(sheet).toMatch(/<section class="same"><h2>j4-s03 region 1 of 1<\/h2>/);
    expect(report).toContain('| j5-s01 | step j5-s01 | only in dev |');
    expect(report).toContain('| j5-s02 | step j5-s02 | only in packaged |');
    expect(report).toContain('dev-es and packaged-es: not captured');
    // two development runs of one build differ where the content is live: shown, never hidden
    expect(report).toContain('## Run to run: dev-en against dev-en-repeat');
    const repeatRow = report.split('\n').find((line) => line.startsWith('| j4-s02 | differs: 16 pixels outside the 3D canvases'))!;
    expect(repeatRow).toEndWith('| (0,0 4x4) under button[data-save] | to explain: (0,0 4x4) to explain: up to 40 of 255 on 16 pixels |');
    // the coverage of the seven, with what is missing
    expect(report).toContain('| preferences | j4-s01 |');
    expect(report).toContain('| assistant | MISSING |');
    expect(existsSync(join(folder, 'pairs-en', 'index.html'))).toBe(true);
    expect(
      readdirSync(join(folder, 'pairs-en'))
        .filter((file) => file.endsWith('.html'))
        .sort(),
      // six steps that both runs hold, two pictures each: more than 8 pictures take a second sheet
    ).toEqual(['index.html', 'pair-01.html', 'pair-02.html']);

    expect(() => journeysReport(folder)).toThrow('already holds a report');
  });
});
