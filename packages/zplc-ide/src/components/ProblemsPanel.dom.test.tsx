// What a click on a problem opens.
import { afterEach, expect, it } from 'bun:test';
import { bindCommands } from '../commands/bus';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { ProblemsPanel } = await import('./ProblemsPanel');

let unbind = () => {};
afterEach(() => unbind());

it('a click on a problem of the tasks opens their editor, and one on a problem of a source opens the source (SU-31)', async () => {
  const opened: string[] = [];
  unbind = bindCommands({ 'project.tasks': () => void opened.push('the tasks editor') });
  const tree = {
    name: 'p',
    path: '',
    type: 'directory',
    children: [{ name: 'Motor.st', path: 'src/Motor.st', type: 'file', language: 'ST' }],
  };
  const { user } = dom.render(
    <ProblemsPanel
      summary=""
      live={[]}
      buildMessages={[
        { type: 'error', message: 'no such program', file: 'zplc.json', line: 1, code: 'INVALID_TASK_CONFIGURATION' },
        { type: 'error', message: 'unknown name', file: 'src/Motor.st', line: 3 },
      ]}
      checked
      fileTree={tree as never}
      onActivate={(problem) => void opened.push(problem.file!)}
    />,
  );
  await user.click(dom.screen.getByRole('button', { name: /no such program/ }));
  await user.click(dom.screen.getByRole('button', { name: /unknown name/ }));
  expect(opened).toEqual(['the tasks editor', 'src/Motor.st']);
});

it('does not say that no problem was found under a problem of the live check', () => {
  const panel = (live: unknown[]) => (
    <ProblemsPanel summary="" live={live as never} buildMessages={[]} checked={false} fileTree={null as never} onActivate={() => {}} />
  );
  // the way to compile stays, with a live problem or without one
  const compile = () => dom.screen.queryByRole('button', { name: dom.t('command.build.compile') });
  const view = dom.render(panel([{ type: 'error', message: "Unknown identifier 'Valve'", file: 'src/Motor.st', line: 3 }]));
  expect(document.body.textContent).toContain("Unknown identifier 'Valve'");
  expect(dom.screen.queryByText(dom.t('panel.problems.empty.title'))).toBeNull();
  expect(dom.screen.getByText(dom.t('panel.problems.empty.unchecked'))).toBeTruthy();
  expect(compile()).not.toBeNull();
  view.rerender(panel([]));
  expect(dom.screen.getByText(dom.t('panel.problems.empty.title'))).toBeTruthy();
});
