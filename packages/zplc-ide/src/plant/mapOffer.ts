/** The unsaved bindings of one scene's plant map as a document that Save, Save all and the close guards know (FLW-005). */
import type { KnownText } from '../store/diskCheck';
import { offerPlantMapSave, usePlantMapSave } from '../store/saveAll';
import { saveProjectPlantMap, saveScenePlantMap } from './persistence/sceneFiles';

/**
 * Offers `text` as the unsaved map of the scene `key` (`project`, or `file:<name>`); `onSaved` runs once it is on disk. `known` is what
 * the disk held of the map: bindings added to an offer keep what the first one knew.
 */
export function offerPlantMap(handle: FileSystemDirectoryHandle, key: string, text: string, known: KnownText, onSaved?: () => void): void {
  const earlier = usePlantMapSave.getState().offers[key];
  const base = earlier ? earlier.known : known;
  const file = key === 'project' ? undefined : key.slice('file:'.length);
  const withdraw = offerPlantMapSave({
    key,
    text,
    name: file === undefined ? 'plant-map.json' : `${file}.plant-map.json`,
    known: base,
    save: async () => {
      if (file === undefined) await saveProjectPlantMap(handle, text, base);
      else await saveScenePlantMap(handle, file, text, base);
      withdraw();
      onSaved?.();
    },
  });
}
