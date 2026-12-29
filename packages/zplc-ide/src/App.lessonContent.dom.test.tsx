import { describe, expect, it } from 'bun:test';
import { setupDom, stubMonaco, stubProjectLoader } from './test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { useIDEStore } = await import('./store/useIDEStore');
const { lessonContentStatus, resetLessonContent, setLessonContentReader } = await import('./learn/lessonCatalog');
const { installFullLessonContent } = await import('./test/lessonContent');
const { default: App } = await import('./App');

describe('a lesson content chunk that fails does not stop the project', () => {
  it('keeps the project open, never shows the chunk error, and handles the rejection', async () => {
    resetLessonContent();
    setLessonContentReader(async () => {
      throw new Error('lessonContent-secret');
    });
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => void unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);
    dom.patchStore(useIDEStore, { isProjectOpen: true, projectOpenError: null });
    const view = dom.render(<App />);
    try {
      await dom.waitFor(() => expect(lessonContentStatus()).toBe('error'));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(unhandled).toEqual([]);
      expect(useIDEStore.getState().isProjectOpen).toBe(true);
      expect(document.body.textContent ?? '').not.toContain('lessonContent-secret');
      expect(document.body.textContent ?? '').not.toContain(dom.t('app.workbenchFailedTitle'));
    } finally {
      view.unmount();
      process.off('unhandledRejection', onUnhandled);
      resetLessonContent();
      installFullLessonContent();
    }
  });
});
