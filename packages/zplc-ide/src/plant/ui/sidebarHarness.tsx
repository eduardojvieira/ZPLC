/**
 * The page of the browser test of the Plant activity (PlantActivityView.browser.test.ts): it mounts the activity in a box as wide as
 * the primary sidebar, over the real kit CSS the Vite server serves, with a shipped scene shown and, when asked, edited.
 */
import { createRoot, type Root } from 'react-dom/client';
import '../core/plantCore'; // registers the shipped parts
import { parseScene } from '../core/scene';
import { usePlantEdit } from '../editSession';
import { useAppSettings } from '../../store/useAppSettings';
import { usePlantDocument } from '../../store/usePlantDocument';
import { PlantActivityView } from './PlantActivityView';
import { usePlantChoice } from './usePlantChoice';

let mounted: { root: Root; host: HTMLElement } | undefined;

export interface SidebarCase {
  key: string;
  scene: string;
  map: string;
  width: number;
  language: 'en' | 'es';
  editing: boolean;
}

export function mountSidebar(c: SidebarCase): void {
  unmountSidebar();
  useAppSettings.getState().update({ language: c.language });
  const parsed = parseScene(c.scene);
  if ('problems' in parsed) throw new Error(`the scene ${c.key} does not parse`);
  const map = JSON.parse(c.map);
  usePlantDocument.setState({ open: true, active: true });
  usePlantChoice.getState().show({ panel: 'harness', key: c.key, scene: parsed.scene, map });
  if (c.editing) usePlantEdit.getState().begin({ scene: parsed.scene, map }, c.key);
  const host = document.createElement('div');
  host.id = 'sidebar-harness';
  host.style.cssText = `position:fixed;left:0;top:0;width:${c.width}px;height:100vh;overflow:auto;z-index:9999;background:white`;
  document.body.append(host);
  const root = createRoot(host);
  root.render(<PlantActivityView />);
  mounted = { root, host };
}

export function unmountSidebar(): void {
  mounted?.root.unmount();
  mounted?.host.remove();
  mounted = undefined;
  usePlantEdit.getState().end();
  usePlantChoice.setState({ request: undefined, shown: undefined });
}
