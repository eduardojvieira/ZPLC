import { afterEach, expect, it } from 'bun:test';
import { setupDom } from '../test/dom';

const dom = await setupDom();
const { useNotifications } = await import('../store/notifications');
const { useRunNotice } = await import('./useRunNotice');

type State = Parameters<typeof useRunNotice>[0];
function Bar({ state }: { state: State }) {
  useRunNotice(state);
  return null;
}
/** The bar in a state, and how to change it. */
function bar(first: State) {
  const { rerender } = dom.render(<Bar state={first} />);
  return (next: State) => rerender(<Bar state={next} />);
}
const report = (status: 'success' | 'error', title: string) =>
  dom.act(() => useNotifications.getState().report({ kind: 'run', status, title, details: 'output' }));
const titles = () => useNotifications.getState().items.map((item) => item.title);
const RUNS = dom.t('studio.flow.done.run');

afterEach(() => useNotifications.getState().clear());

it('LF-02 the notice of a start is told while the state is still the old one, and stays while the program runs', () => {
  const go = bar('stopped');
  report('success', RUNS);
  expect(titles()).toEqual([RUNS]);
  go('running');
  expect(titles()).toEqual([RUNS]);
});

it('LF-02 it goes away when the program stops or pauses', () => {
  for (const end of ['stopped', 'paused'] as const) {
    const go = bar('stopped');
    report('success', RUNS);
    go('running');
    go(end);
    expect(titles()).toEqual([]);
  }
});

it('LF-02 a breakpoint of the first scan can pause the program first: the notice that comes after it goes away too', () => {
  const go = bar('stopped');
  go('paused');
  report('success', RUNS);
  expect(titles()).toEqual([]);
});

it('LF-02 an error and a run that was asked to stop before its first scan stay', () => {
  for (const [status, title] of [
    ['error', 'It did not start'],
    ['success', dom.t('studio.flow.done.hold')],
  ] as const) {
    const go = bar('running');
    report(status, title);
    go('paused');
    go('stopped');
    expect(titles()).toEqual([title]);
    dom.act(() => useNotifications.getState().clear());
  }
});
