/**
 * Connects the Electron close guard to the store. The main process holds back a window close or a
 * reload while files are modified; this asks the user and answers with save, discard or cancel.
 */

import { useT } from '../i18n';
import { useCallback, useEffect, useState } from 'react';
import { useIDEStore, unsavedSourceNames } from '../store/useIDEStore';
import { saveAllDocuments, usePlantMapSave } from '../store/saveAll';
import { useSceneUnsaved } from '../plant/editSession';
import { flushSession } from '../store/sessionPersistence';
import { unsavedItems, unsavedOutcome, type UnsavedChoice } from '../utils/unsavedChanges';
import { UnsavedChangesDialog } from './UnsavedChangesDialog';

/** How long the close waits for the main process to store the session before it closes anyway. */
const SESSION_FLUSH_WAIT_MS = 1_500;

export function CloseGuard() {
  const { t } = useT();
  const [guard] = useState(() => window.electronAPI?.closeGuard);
  const [action, setAction] = useState<'close' | 'reload' | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const sceneUnsaved = useSceneUnsaved(); // the scene store is not the IDE store: its changes re-run this on their own
  const mapUnsaved = usePlantMapSave((state) => Object.keys(state.offers).length > 0); // nor are the plant maps' offers
  const dirty = useIDEStore((state) => state.hasUnsavedChanges()) || sceneUnsaved || mapUnsaved;
  const loadedFiles = useIDEStore((state) => state.loadedFiles);
  const projectConfigDirty = useIDEStore((state) => state.projectConfigDirty);

  useEffect(() => {
    void guard?.setDirty(dirty).catch(() => undefined);
  }, [guard, dirty]);

  useEffect(
    () =>
      guard?.onCloseRequested((next) => {
        setProblem(null); // the question is asked again: what an earlier save said is not about it
        setAction(next);
      }),
    [guard],
  );

  const answer = useCallback(
    async (choice: UnsavedChoice) => {
      if (choice === 'save') {
        setSaving(true);
        const { failed } = await saveAllDocuments();
        setSaving(false);
        if (failed.length > 0) {
          const message = t('closeGuard.saveFailed', { reason: failed.join('; ') });
          useIDEStore.getState().addConsoleEntry({ type: 'error', message, source: 'system' });
          setProblem(message);
        }
      }
      const proceed = unsavedOutcome(choice, useIDEStore.getState().hasUnsavedChanges()) === 'proceed';
      if (choice === 'save' && !proceed) return; // what could not be saved is still there: the question stays open
      setProblem(null);
      if (proceed) {
        // The main process destroys the window without unloading the page, so nothing else would send the session (IDE-008).
        await Promise.race([flushSession(), new Promise((resolve) => setTimeout(resolve, SESSION_FLUSH_WAIT_MS))]);
        await guard?.closeNow();
      }
      setAction(null);
    },
    [guard, t],
  );

  if (!action) return null;
  const verb = action === 'reload' ? 'reload' : 'close';
  return (
    <UnsavedChangesDialog
      title={t(`closeGuard.title.${verb}`)}
      items={[...unsavedItems(loadedFiles.values(), projectConfigDirty), ...unsavedSourceNames()]}
      problem={problem}
      busy={saving}
      saveLabel={t(`closeGuard.save.${verb}`)}
      discardLabel={t(`closeGuard.discard.${verb}`)}
      onChoice={(choice) => void answer(choice)}
    />
  );
}
