/** UXV wrong-language: the window-wide error of the application offers its recovery in the language of the interface. */
import { afterAll, describe, expect, it, mock } from 'bun:test';
import { setupDom, stubProjectLoader } from './test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { useAppSettings } = await import('./store/useAppSettings');

// The application fails while rendering, so the root boundary of main.tsx shows its error with Retry and the recovery.
const realApp = { ...(await import('./App.tsx')) };
await mock.module('./App.tsx', () => ({
  default: () => {
    throw new Error('boom');
  },
}));
await mock.module('./index.css', () => ({}));
afterAll(async () => {
  await mock.module('./App.tsx', () => realApp);
});

describe('the root error of the application', () => {
  it('offers to close the project in Spanish when the interface is in Spanish', async () => {
    useAppSettings.getState().update({ language: 'es' });
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    let unmount: (() => unknown) | undefined;
    const silence = console.error;
    console.error = () => undefined;
    try {
      let main: typeof import('./main.tsx') | undefined;
      await dom.act(async () => {
        main = await import('./main.tsx');
      });
      unmount = () => dom.act(() => main!.root.unmount());
      await dom.waitFor(() => expect(document.querySelector('[data-region-error]')).not.toBeNull());
      expect(dom.screen.getByRole('button', { name: 'Cerrar el proyecto y descartar los cambios' })).toBeTruthy();
      expect(document.body.textContent).not.toContain('Close project');
    } finally {
      await unmount?.();
      root.remove();
      console.error = silence;
    }
  });
});
