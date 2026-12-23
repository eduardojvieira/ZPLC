/** The unsaved bindings of one scene's plant map as a document that Save, Save all and the close guards know (FLW-005). */
import { offerPlantMapSave } from '../store/saveAll';
import { saveProjectPlantMap, saveScenePlantMap } from './persistence/sceneFiles';

/** Offers `text` as the unsaved map of the scene `key` (`project`, or `file:<name>`); `onSaved` runs once it is on disk. */
export function offerPlantMap(handle: FileSystemDirectoryHandle, key: string, text: string, onSaved?: () => void): void {
  const file = key === 'project' ? undefined : key.slice('file:'.length);
  const withdraw = offerPlantMapSave({
    key,
    text,
    name: file === undefined ? 'plant-map.json' : `${file}.plant-map.json`,
    save: async () => {
      if (file === undefined) await saveProjectPlantMap(handle, text);
      else await saveScenePlantMap(handle, file, text);
      withdraw();
      onSaved?.();
    },
  });
}
