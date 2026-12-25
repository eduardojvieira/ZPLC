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
