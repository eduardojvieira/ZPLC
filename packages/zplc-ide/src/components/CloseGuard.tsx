/**
 * Connects the Electron close guard to the store. The main process holds back a window close or a
 * reload while files are modified; this asks the user and answers with save, discard or cancel.
 */

import { useT } from '../i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useIDEStore, unsavedSourceNames } from '../store/useIDEStore';
import { saveAllDocuments, usePlantMapSave } from '../store/saveAll';
import { mayLeavePlant, useFeedGuarded } from '../store/feedGuard';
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

  const feeding = useFeedGuarded(); // a plant that feeds a board holds the window as unsaved work does (LNK-008)
  const held = dirty || feeding;
  const unsaved = useRef(dirty);
  useEffect(() => {
    unsaved.current = dirty;
    void guard?.setDirty(held).catch(() => undefined);
  }, [guard, dirty, held]);

  /** The last question is the one that stops a board (LNK-008); what comes before it changes nothing on the board. */
  const leave = useCallback(async () => {
    if (!(await mayLeavePlant('window'))) return;
    // The main process destroys the window without unloading the page, so nothing else would send the session (IDE-008).
    await Promise.race([flushSession(), new Promise((resolve) => setTimeout(resolve, SESSION_FLUSH_WAIT_MS))]);
    await guard?.closeNow();
  }, [guard]);

  useEffect(
    () =>
      guard?.onCloseRequested((next) => {
        setProblem(null); // the question is asked again: what an earlier save said is not about it
        if (unsaved.current) setAction(next);
        else void leave();
      }),
    [guard, leave],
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
      setAction(null);
      if (proceed) await leave();
    },
    [leave, t],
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
