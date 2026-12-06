/** UXV wrong-language: the window-wide error of the application offers its recovery in the language of the interface. */
import { afterAll, describe, expect, it, mock } from 'bun:test';
import { setupDom, stubProjectLoader } from './test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { useAppSettings } = await import('./store/useAppSettings');

// The application fails while rendering, so the root boundary of main.tsx shows its error with Retry and the recovery.
await mock.module('./App.tsx', () => ({
  default: () => {
    throw new Error('boom');
  },
}));
await mock.module('./index.css', () => ({}));
afterAll(() => mock.restore());

describe('the root error of the application', () => {
  it('offers to close the project in Spanish when the interface is in Spanish', async () => {
    useAppSettings.getState().update({ language: 'es' });
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    const silence = console.error;
    console.error = () => undefined;
    try {
      await dom.act(async () => {
        await import('./main.tsx');
      });
      await dom.waitFor(() => expect(document.querySelector('[data-region-error]')).not.toBeNull());
      expect(dom.screen.getByRole('button', { name: 'Cerrar el proyecto y descartar los cambios' })).toBeTruthy();
      expect(document.body.textContent).not.toContain('Close project');
    } finally {
      console.error = silence;
    }
  });
});
