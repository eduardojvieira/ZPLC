/**
 * "Save all" (spec 013 FLW-005): every modified file and the project configuration, with the failures named. Files go through
 * `saveAllFiles`, which saves only the modified ones and does not touch the configuration, so the configuration is saved here
 * when it is still modified (the plan's Unconfirmed item, confirmed in `fileActions.ts`).
 */
import { create } from 'zustand';
import { useConfigEditors } from './useConfigEditors';
import { registerUnsavedSource, useIDEStore } from './useIDEStore';

export type SaveAllResult = { saved: number; failed: readonly string[] };
export type SaveAllParticipant = () => Promise<SaveAllResult>;

const participants = new Set<SaveAllParticipant>();

/** A document outside `loadedFiles` (a plant scene, a plant map) joins "Save all" (FLW-006); returns the function that leaves. */
export function registerSaveAllParticipant(participant: SaveAllParticipant): () => void {
  participants.add(participant);
  return () => participants.delete(participant);
}

export async function saveAllDocuments(): Promise<SaveAllResult> {
  const own = await saveStoreDocuments();
  let saved = own.saved;
  const failed = [...own.failed];
  for (const participant of participants) {
    try {
      const result = await participant();
      saved += result.saved;
      failed.push(...result.failed);
    } catch (error) {
      failed.push(error instanceof Error ? error.message : String(error));
    }
  }
  return { saved, failed };
}

async function saveStoreDocuments(): Promise<SaveAllResult> {
  const before = useIDEStore.getState();
  const modifiedIds = [...before.loadedFiles].filter(([, file]) => file.isModified).map(([id]) => id);
  const configModified = before.projectConfigDirty;
  if (modifiedIds.length === 0 && !configModified) return { saved: 0, failed: [] };

  await before.saveAllFiles({ quiet: true });
  const failed: string[] = [];
  const after = useIDEStore.getState();
  for (const id of modifiedIds) if (after.loadedFiles.get(id)?.isModified) failed.push(after.loadedFiles.get(id)?.path ?? id);
  if (configModified) {
    await after.saveProjectConfig();
    if (useIDEStore.getState().projectConfigDirty) failed.push('zplc.json');
  }
  return { saved: modifiedIds.length + (configModified ? 1 : 0) - failed.length, failed };
}

/** The unsaved bindings of the plant map editor, outside a scene edit (its own Save button's writer), offered while they wait. */
export interface PlantMapSave {
  /** The scene the bindings belong to ('project' or 'file:<name>'), and the map text they make: the editor's working copy. */
  key: string;
  text: string;
  name: string;
  save: () => Promise<void>;
}
/**
 * The offer in a store, so a view that shows the modified mark (the window close guard) re-renders when it comes and goes, and the
 * editor finds its working copy again after its tab was left. ponytail: one map at a time; a binding in another scene's map
 * replaces the offer, keep one per key if two maps are edited at once.
 */
export const usePlantMapSave = create<{ offer: PlantMapSave | null }>(() => ({ offer: null }));

/** Offered by the plant map editor while its bindings are unsaved; the returned function withdraws exactly this offer. */
export function offerPlantMapSave(offer: PlantMapSave): () => void {
  usePlantMapSave.setState({ offer });
  return () => {
    if (usePlantMapSave.getState().offer === offer) usePlantMapSave.setState({ offer: null });
  };
}

// The offered map is a modified document like the others: Save all writes it through the same writer, and the guards name it.
registerSaveAllParticipant(async () => {
  const offer = usePlantMapSave.getState().offer;
  if (!offer) return { saved: 0, failed: [] };
  try {
    await offer.save();
    return { saved: 1, failed: [] };
  } catch {
    return { saved: 0, failed: [offer.name] };
  }
});
registerUnsavedSource({
  has: () => usePlantMapSave.getState().offer !== null,
  names: () => {
    const offer = usePlantMapSave.getState().offer;
    return offer ? [offer.name] : [];
  },
  discard: () => usePlantMapSave.setState({ offer: null }),
});

/**
 * Save when the active document is a configuration editor (FLW-005: Save saves the active document): the project configuration
 * through `saveProjectConfig` (also from the project Settings view), the plant map through its editor's own writer. Null when no
 * configuration editor is active, so Save is the active file's; 'nothing' when that configuration has nothing unsaved. A scene
 * being edited is saved before this is asked.
 */
export async function saveActiveConfiguration(): Promise<{ name: string; saved: boolean } | 'nothing' | null> {
  // The project Settings view edits the project configuration and outranks a configuration tab, as in the editor area.
  const kind = useIDEStore.getState().showSettings ? 'settings' : useConfigEditors.getState().active;
  if (kind === null) return null;
  if (kind === 'plantMap') {
    const offer = usePlantMapSave.getState().offer;
    if (!offer) return 'nothing';
    try {
      await offer.save();
      return { name: offer.name, saved: true };
    } catch {
      return { name: offer.name, saved: false };
    }
  }
  if (!useIDEStore.getState().projectConfigDirty) return 'nothing';
  await useIDEStore.getState().saveProjectConfig();
  return { name: 'zplc.json', saved: !useIDEStore.getState().projectConfigDirty };
}
