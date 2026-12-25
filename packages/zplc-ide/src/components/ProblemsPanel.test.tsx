// IDE-020: the Problems tab labels the live diagnostics apart from the build's, lists errors first and offers a way to a location.
import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { stubProjectLoader } from '../test/dom';

await stubProjectLoader();
const { useAppSettings } = await import('../store/useAppSettings');
const { ProblemsPanel } = await import('./ProblemsPanel');
const { useIDEStore } = await import('../store/useIDEStore');
const { diagramProblem } = await import('./elementPlace');

const tree = {
  name: 'p',
  path: '',
  type: 'directory',
  children: [{ name: 'Motor.st', path: 'src/Motor.st', type: 'file', language: 'ST' }],
} as never;
const render = (patch: Partial<Parameters<typeof ProblemsPanel>[0]> = {}) =>
  renderToStaticMarkup(
    <ProblemsPanel
      summary="1 error · 1 warning"
      live={[]}
      buildMessages={[]}
      checked={false}
      fileTree={tree}
      activeFilePath="src/Motor.st"
      onActivate={() => undefined}
      {...patch}
    />,
  );

describe('a problem of a diagram (WE-12)', () => {
  it('says the place and the names the editor shows, and no line of the Structured Text made from it', () => {
    const chart = {
      path: 'src/main.sfc.json',
      content: JSON.stringify({
        steps: [
          { id: 'step_1', name: 'IDLE' },
          { id: 'step_2', name: 'FEED' },
        ],
        transitions: [{ id: 't_start', fromStep: 'step_1', toStep: 'step_2' }],
      }),
    };
    const before = useIDEStore.getState().loadedFiles;
    useIDEStore.setState({ loadedFiles: new Map([['f', chart]]) as never });
    const html = render({
      fileTree: {
        name: 'p',
        path: '',
        type: 'directory',
        children: [{ name: 'main.sfc.json', path: chart.path, type: 'file', language: 'SFC' }],
      } as never,
      buildMessages: [
        {
          type: 'error',
          message: "SFC transition 't_start' condition: Unknown identifier 'Strat' (position in the generated Structured Text)",
          file: chart.path,
          line: 74,
          column: 16,
          element: 'transition:t_start',
        },
      ],
    });
    useIDEStore.setState({ loadedFiles: before });
    const text = html.replace(/<[^>]*>/g, '').replaceAll('&#x27;', "'");
    expect(text).toContain("Unknown identifier 'Strat' src/main.sfc.json · Transition IDLE → FEED");
    expect(text).not.toMatch(/generated|74|t_start/);
  });
  it('says it in the language of the interface, with the names of the diagram where the text takes them', () => {
    const chart = JSON.stringify({ steps: [{ id: 'step_1', name: 'IDLE' }], transitions: [] });
    const before = useIDEStore.getState().loadedFiles;
    useIDEStore.setState({ loadedFiles: new Map([['f', { path: 'src/main.sfc.json', content: chart }]]) as never });
    const said = (message: string) => diagramProblem({ file: 'src/main.sfc.json', message, element: 'step:step_1' }, 'es').message;
    expect(said("Step 'step_1' action 'Fill' does not resolve")).toBe("La acción 'Fill' del paso 'IDLE' no existe");
    expect(said("Contact 'c1' '' must reference a declared BOOL variable")).not.toContain('must');
    useIDEStore.setState({ loadedFiles: before });
  });
});

describe('the Problems tab (IDE-020)', () => {
  it('labels the live diagnostics apart from the latest build and says what to do when nothing was checked', () => {
    const html = render({ live: [{ type: 'error', message: 'Unknown identifier', line: 3, column: 1 }] });
    expect(html).toContain('Live ST diagnostics · not build evidence');
    expect(html).toContain('aria-label="Latest build diagnostics"');
    expect(html).toContain('Compile the project to check it for problems.');
  });
  it('lists the errors of a build before its warnings, each with its position and a button to reach it', () => {
    const html = render({
      checked: true,
      buildMessages: [
        { type: 'warning', message: 'Unused variable', file: 'src/Motor.st', line: 9 },
        { type: 'error', message: 'Unknown identifier', file: 'src/Motor.st', line: 3, column: 2, code: 'UNKNOWN_IDENTIFIER' },
      ],
    });
    expect(html.indexOf('Unknown identifier')).toBeLessThan(html.indexOf('Unused variable'));
    expect(html).toContain('src/Motor.st:3:2');
    expect(html).toContain('data-diagnostic-code');
    expect((html.match(/<button/g) ?? []).length).toBe(2);
  });
  it('a problem of the tasks opens their editor, though it is in no source (SU-31)', () => {
    const problem = { type: 'error', message: "Task 'T' must reference exactly one PROGRAM", file: 'zplc.json', line: 1 };
    expect(render({ checked: true, buildMessages: [problem] })).not.toMatch(/<button(?![^>]*underline)[^>]*>/);
    expect(render({ checked: true, buildMessages: [{ ...problem, code: 'INVALID_TASK_CONFIGURATION' }] })).toMatch(
      /<button(?![^>]*underline)[^>]*>/,
    );
  });
  it('a warning about the settings of the project opens them, and gives no line of zplc.json', () => {
    const html = render({ checked: true, buildMessages: [{ type: 'warning', code: 'OPTION_IGNORED', message: 'm', file: 'zplc.json' }] });
    expect(html).toMatch(/<button(?![^>]*underline)[^>]*>/);
    expect(html).not.toContain('zplc.json:');
  });
  it('shows the messages that have a translation in the language of the interface, of the build and live', () => {
    const { language } = useAppSettings.getState().settings;
    const message = 'the count N of SHL must be an integer and this is a value of type DATE: give an integer';
    const problem = { type: 'error', message, file: 'src/Motor.st', line: 3 };
    try {
      useAppSettings.getState().update({ language: 'es' });
      expect(render({ checked: true, buildMessages: [problem] })).toContain('la cantidad N de SHL debe ser un entero');
      expect(render({ live: [problem] })).toContain('la cantidad N de SHL debe ser un entero');
      // a message with no text of its own: itself, then the sentence of its code, which a live one carries apart
      const exit = { ...problem, message: 'EXIT outside of loop' };
      const both = /EXIT outside of loop\n`?EXIT`? .*/;
      expect(render({ checked: true, buildMessages: [{ ...exit, code: 'JUMP_OUTSIDE_LOOP' }] })).toMatch(both);
      expect(render({ live: [{ ...exit, code: 'ST_SEMANTIC', errorCode: 'JUMP_OUTSIDE_LOOP' }] })).toMatch(both);
    } finally {
      useAppSettings.getState().update({ language });
    }
    expect(render({ checked: true, buildMessages: [problem] })).toContain(message);
  });
});
