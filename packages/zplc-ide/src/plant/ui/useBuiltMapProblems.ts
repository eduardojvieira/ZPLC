/**
 * The points of the plant map that the last build of the sources does not have (SCN-012), told after Build and not only when the plant
 * starts or its map editor is open. The map is the one of the scene the plant document shows, else the project's own, with the bindings
 * that are not saved yet. An unbound signal is not told here: it is work to do, and the map editor lists it.
 */
import { useEffect, useMemo } from 'react';
import { resolvePlantMap } from '../../plants/plantMap';
import { listIoMap } from '../../runtime/ioMap';
import { debugMapOfSources } from '../../store/builtProgram';
import { usePlantMapSave } from '../../store/saveAll';
import { useIDEStore } from '../../store/useIDEStore';
import { usePlantDocument } from '../../store/usePlantDocument';
import { readTextAt } from '../../utils/fileSystem';
import { closedMapOf, usePlantEdit } from '../editSession';
import { classify } from '../editor/mapProblemText';
import { readMapText } from '../mapText';
import { sceneFilePaths, usePlantMapWrites } from '../persistence/sceneFiles';
import { usePlantMapProblems } from './plantMapProblems';
import { usePlantChoice } from './usePlantChoice';

export function useBuiltMapProblems(): void {
  const debugMap = useIDEStore(debugMapOfSources);
  const ioMap = useMemo(() => (debugMap ? listIoMap(debugMap) : null), [debugMap]);
  const handle = useIDEStore((state) => state.directoryHandle);
  const shown = usePlantChoice((state) => state.shown?.key);
  const key = shown?.startsWith('file:') ? shown : 'project';
  const offered = usePlantMapSave((state) => state.offers[key]?.text);
  const edited = usePlantEdit((state) => (state.sceneRef === key ? state.version : state.unsaved));
  const mapWrites = usePlantMapWrites((state) => state.revision);
  const sceneRevision = usePlantDocument((state) => state.sceneRevision);

  useEffect(() => {
    const tell = usePlantMapProblems.getState().tellBuilt;
    if (!ioMap || !handle) return tell([]);
    let current = true;
    const files = sceneFilePaths(key === 'project' ? null : key.slice('file:'.length));
    const text = async (): Promise<string | null> => {
      const { sceneRef, mapEditor } = usePlantEdit.getState();
      if (sceneRef === key && mapEditor) return JSON.stringify(mapEditor.map());
      return offered ?? closedMapOf(key) ?? ((await readTextAt(handle, files.scene)) === null ? null : readTextAt(handle, files.map));
    };
    void text()
      .catch(() => null)
      .then((read) => {
        if (!current) return;
        const parsed = readMapText(read ?? undefined).map;
        const problems = parsed ? resolvePlantMap(parsed, ioMap).problems : [];
        tell(problems.map((message) => classify(message.split(': ')[0]!, message)));
      });
    return () => {
      current = false;
    };
  }, [ioMap, handle, key, offered, edited, mapWrites, sceneRevision]);
}
