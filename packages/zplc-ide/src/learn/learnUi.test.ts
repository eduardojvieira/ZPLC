import { afterEach, describe, expect, it, mock } from 'bun:test';
import { projectLoaderStub } from '../test/projectLoaderStub';

await mock.module('../utils/projectLoader', () => projectLoaderStub());
const { useIDEStore } = await import('../store/useIDEStore');
const { useLearnUi } = await import('./learnUi');
const { LESSON_INDEX } = await import('./lessonCatalog');

const lessonId = LESSON_INDEX.lessons[0]!.id;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

const saved = {
  refreshRecentProjects: useIDEStore.getState().refreshRecentProjects,
  copyExampleProjectToFolder: useIDEStore.getState().copyExampleProjectToFolder,
};

afterEach(() => {
  useIDEStore.setState(saved as never);
  useLearnUi.setState({ starting: false });
});

describe('two lesson starts at once', () => {
  it('only the last start clears starting', async () => {
    const gates = [deferred<boolean>(), deferred<boolean>()];
    let calls = 0;
    useIDEStore.setState({
      refreshRecentProjects: async () => undefined,
      recentProjects: [],
      copyExampleProjectToFolder: () => {
        const gate = gates[calls];
        calls += 1;
        if (!gate) throw new Error('unexpected third start');
        return gate.promise;
      },
    } as never);
    const first = useLearnUi.getState().startLesson(lessonId);
    const second = useLearnUi.getState().startLesson(lessonId);
    expect(useLearnUi.getState().starting).toBe(true);
    for (let turn = 0; turn < 20 && calls < 2; turn += 1) await Promise.resolve();
    expect(calls).toBe(2);
    gates[0]!.resolve(false);
    await expect(first).resolves.toBe(false);
    expect(useLearnUi.getState().starting).toBe(true);
    gates[1]!.resolve(false);
    await expect(second).resolves.toBe(false);
    expect(useLearnUi.getState().starting).toBe(false);
  });
});
