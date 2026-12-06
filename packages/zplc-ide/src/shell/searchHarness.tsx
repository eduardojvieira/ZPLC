/**
 * The page of the browser test of the Search view (SearchView.browser.test.ts): it puts one file in the store and mounts the view
 * in a box as wide as the primary sidebar, over the real kit CSS the Vite server serves.
 */
import { createRoot } from 'react-dom/client';
import { useIDEStore } from '../store/useIDEStore';
import type { ProjectFileWithHandle } from '../types';
import { SearchView } from './SearchView';

export function mountSearch(path: string, content: string, width: number): void {
  useIDEStore.setState({
    fileTree: {
      id: 'root',
      name: 'P',
      type: 'directory',
      path: '',
      children: [{ id: path, name: path.split('/').pop()!, type: 'file', path, language: 'ST' }],
    },
    loadedFiles: new Map([[path, { content } as ProjectFileWithHandle]]),
  } as never);
  const host = document.createElement('div');
  host.id = 'search-harness';
  host.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:100vh;overflow:auto;z-index:9999;background:white`;
  document.body.append(host);
  createRoot(host).render(<SearchView />);
}
