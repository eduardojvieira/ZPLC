/** The unsaved bindings of one scene's plant map as a document that Save, Save all and the close guards know (FLW-005). */
import type { KnownText } from '../store/diskCheck';
import { offerPlantMapSave, usePlantMapSave, type PlantMapSave } from '../store/saveAll';
import { saveProjectPlantMap, saveScenePlantMap } from './persistence/sceneFiles';

type TakeBindings = (handle: FileSystemDirectoryHandle, key: string, text: string) => boolean;
let takeBindings: TakeBindings = () => false;
/** The edit session says whether bindings go into a scene that Done closed and nobody saved (`editSession.ts`). */
export const onBindingsOfClosedScene = (take: TakeBindings): void => void (takeBindings = take);

/**
 * Offers `text` as the unsaved map of the scene `key` (`project`, or `file:<name>`); `onSaved` runs once it is on disk. `known` is what
 * the disk held of the map: bindings added to an offer keep what the first one knew. A scene that Done closed and nobody saved takes them
 * itself: there is one unsaved map of a scene.
 */
export function offerPlantMap(handle: FileSystemDirectoryHandle, key: string, text: string, known: KnownText, onSaved?: () => void): void {
  if (takeBindings(handle, key, text)) return;
  const earlier = usePlantMapSave.getState().offers[key];
  const file = key === 'project' ? undefined : key.slice('file:'.length);
  const offer: PlantMapSave = {
    key,
    text,
    name: file === undefined ? 'plant-map.json' : `${file}.plant-map.json`,
    known: earlier ? earlier.known : known,
    save: async () => {
      if (file === undefined) await saveProjectPlantMap(handle, text, offer.known);
      else await saveScenePlantMap(handle, file, text, offer.known);
      withdraw();
      onSaved?.();
    },
  };
  const withdraw = offerPlantMapSave(offer);
}
