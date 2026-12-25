/**
 * "Save all" (spec 013 FLW-005): every modified file and the project configuration, with the failures named. Files go through
 * `saveAllFiles`, which saves only the modified ones and does not touch the configuration, so the configuration is saved here
 * when it is still modified (the plan's Unconfirmed item, confirmed in `fileActions.ts`).
 */
import { create } from 'zustand';
import type { KnownText } from './diskCheck';
import { currentFileId } from './projectTreeActions';
import { logSaveFailure } from './saveFailure';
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

/** `settings: false` leaves the project configuration as it is, unsaved (autosave, `unsavedDocuments.ts`). */
export function saveAllDocuments(options: { settings?: boolean } = {}): Promise<SaveAllResult> {
  const result = saveEveryDocument(options);
  running = Promise.allSettled([running, result]);
  return result;
}

let running: Promise<unknown> = Promise.resolve();
/** When no "Save all" is under way. */
export const savesEnded = (): Promise<unknown> => running;

async function saveEveryDocument({ settings = true }: { settings?: boolean }): Promise<SaveAllResult> {
  const own = await saveStoreDocuments(settings);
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

async function saveStoreDocuments(settings: boolean): Promise<SaveAllResult> {
  const before = useIDEStore.getState();
  const modifiedIds = [...before.loadedFiles].filter(([, file]) => file.isModified).map(([id]) => id);
  const configModified = settings && before.projectConfigDirty;
  if (modifiedIds.length === 0 && !configModified) return { saved: 0, failed: [] };

  await before.saveAllFiles({ quiet: true });
  const failed: string[] = [];
  const after = useIDEStore.getState();
  for (const id of modifiedIds) {
    const file = after.loadedFiles.get(currentFileId(after, id)); // it may have been renamed while the others were written
    if (file?.isModified) failed.push(file.path);
  }
  if (configModified) {
    await after.saveProjectConfig({ quiet: true });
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
  /** What the disk held when the first of these bindings was made (`diskCheck.ts`). */
  known?: KnownText;
  save: () => Promise<void>;
}
/**
 * The offers by scene key, in a store, so a view that shows the modified mark (the window close guard) re-renders when they come and
 * go, and the editor finds its scene's working copy again after its tab or its scene was left. `rewritten` counts the maps changed from
 * outside the editor (a rename), which then shows the new text.
 */
export const usePlantMapSave = create<{ offers: Readonly<Record<string, PlantMapSave>>; rewritten: number }>(() => ({
  offers: {},
  rewritten: 0,
}));

const withoutOffer = (key: string) =>
  usePlantMapSave.setState(({ offers }) => ({ offers: Object.fromEntries(Object.entries(offers).filter(([k]) => k !== key)) }));

/** Takes the unsaved bindings of the map of scene `key` away from the offers (a scene edit takes them over); undefined when none. */
export function takePlantMapOffer(key: string): PlantMapSave | undefined {
  const offer = usePlantMapSave.getState().offers[key];
  if (offer) withoutOffer(key);
  return offer;
}

/** Offered by the plant map editor while its bindings are unsaved; the returned function withdraws exactly this offer. */
export function offerPlantMapSave(offer: PlantMapSave): () => void {
  usePlantMapSave.setState(({ offers }) => ({ offers: { ...offers, [offer.key]: offer } }));
  return () => {
    if (usePlantMapSave.getState().offers[offer.key] === offer) withoutOffer(offer.key);
  };
}

// The offered map is a modified document like the others: Save all writes it through the same writer, and the guards name it.
registerSaveAllParticipant(async () => {
  const result: SaveAllResult = { saved: 0, failed: [] };
  for (const offer of Object.values(usePlantMapSave.getState().offers)) {
    try {
      await offer.save();
      result.saved += 1;
    } catch (error) {
      logSaveFailure(offer.name, error);
      result.failed = [...result.failed, offer.name];
    }
  }
  return result;
});
registerUnsavedSource({
  has: () => Object.keys(usePlantMapSave.getState().offers).length > 0,
  names: () => Object.values(usePlantMapSave.getState().offers).map((offer) => offer.name),
  discard: () => usePlantMapSave.setState({ offers: {} }),
});

/**
 * Save when the active document is a configuration editor (FLW-005: Save saves the active document): the project configuration
 * through `saveProjectConfig` (also from the project Settings view), the plant map through its editor's own writer. Null when no
 * configuration editor is active, so Save is the active file's; 'nothing' when that configuration has nothing unsaved. A scene
 * being edited is saved before this is asked. `mapKey` is the scene whose map the plant map editor shows.
 */
export async function saveActiveConfiguration(mapKey = 'project'): Promise<{ name: string; saved: boolean } | 'nothing' | null> {
  // The project Settings view edits the project configuration and outranks a configuration tab, as in the editor area.
  const kind = useIDEStore.getState().showSettings ? 'settings' : useConfigEditors.getState().active;
  if (kind === null) return null;
  if (kind === 'plantMap') {
    const offer = usePlantMapSave.getState().offers[mapKey];
    if (!offer) return 'nothing';
    try {
      await offer.save();
      return { name: offer.name, saved: true };
    } catch (error) {
      logSaveFailure(offer.name, error);
      return { name: offer.name, saved: false };
    }
  }
  if (!useIDEStore.getState().projectConfigDirty) return 'nothing';
  await useIDEStore.getState().saveProjectConfig();
  return { name: 'zplc.json', saved: !useIDEStore.getState().projectConfigDirty };
}
