/**
 * A file of the project that is no UTF-8 text (another tool wrote it in Windows-1252 or UTF-16) is read whole, and ZPLC writes UTF-8
 * (RB-15): said once per file, when the person opens it, when a session comes back with it, or when something edits it.
 */
import { t } from '../i18n';
import { useNotifications } from './notifications';
import { useIDEStore } from './useIDEStore';

export function startEncodingNotice(): () => void {
  let told = new Set<string>();
  const look = () => {
    const { loadedFiles, activeFileId } = useIDEStore.getState();
    for (const [id, file] of loadedFiles) {
      if (!file.encoding || told.has(file.path) || (id !== activeFileId && !file.isModified)) continue;
      told.add(file.path);
      const title = t('store.otherEncoding', { name: file.name, encoding: file.encoding });
      useIDEStore.getState().addConsoleEntry({ type: 'warning', message: title, source: 'system' });
      useNotifications.getState().report({ kind: 'save', status: 'warning', title, details: 'output' });
    }
  };
  look();
  return useIDEStore.subscribe((state, previous) => {
    if (state.projectSession !== previous.projectSession) told = new Set();
    if (state.loadedFiles !== previous.loadedFiles || state.activeFileId !== previous.activeFileId) look();
  });
}
