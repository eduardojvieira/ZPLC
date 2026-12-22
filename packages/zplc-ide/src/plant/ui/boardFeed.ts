/**
 * The life of a running Plant I/O mode (LNK-008, LNK-011). It starts when a person confirms and ends with their Stop, the board's
 * session, a real change of the scene, the plant map or the loaded program, the project or the window: never because the layout
 * rebuilt the panel that started it. What would take the plant away asks first (`store/feedGuard.ts`). Every end but the closing of
 * the window is told, in the plant document or, when that is not the view on screen, as a notification.
 */
import { useSyncExternalStore } from 'react';
import { t } from '../../i18n';
import { getCommandState, subscribeCommandState } from '../../commands/bus';
import { answerConfirmation, confirmAction, currentConfirmation, type ActionConfirmRequest } from '../../store/actionConfirm';
import { guardFeed } from '../../store/feedGuard';
import { bindIoModeLink, ioModeEndingText, setIoModeEnding, type BoardAfter, type IoModeEnding } from '../../store/ioModeStatus';
import { useLearnUi } from '../../learn/learnUi';
import { useIDEStore } from '../../store/useIDEStore';
import { useNotifications } from '../../store/notifications';
import { usePlantDocument } from '../../store/usePlantDocument';
import { announce } from '../../utils/announce';
import { readProjectSceneTexts, readSceneTexts, usePlantMapWrites } from '../persistence/sceneFiles';
import type { PlantIoAdapter } from './plantIoAdapter';
import { heldPlant, holdPlant, type HeldPlant } from './heldPlant';
import { refValue, type SceneRef } from './usePlantSession';

/** How one start ended, as the adapter knows it. */
export interface PlantIoEnd {
  /** The mode ran; false when the start failed. */
  ran: boolean;
  exit: IoModeEnding['exit'];
  failure: string | null;
  boardAfter: BoardAfter;
}

type Cause = 'project' | 'plant' | 'scene' | 'map' | 'program' | 'disconnected' | 'tab' | 'window';

interface Feed {
  adapter: PlantIoAdapter;
  cause: Cause | undefined;
  /** Resolves when the end was told. */
  over: Promise<void>;
  release: () => void;
}

let feed: Feed | undefined;
let question: ActionConfirmRequest | undefined;
const listeners = new Set<() => void>();
const publish = () => listeners.forEach((listener) => listener());

/** The question of a mode that ends by itself goes away, and what asked it does not happen. */
const dropQuestion = (): void => {
  if (question && currentConfirmation() === question) answerConfirmation(false);
};

const end = (cause: Cause): void => {
  if (!feed || feed.cause) return;
  feed.cause = cause;
  dropQuestion();
  void feed.adapter.dispose();
};

/** Another plant was chosen: the one that feeds the board goes away, and the mode with it. */
export const endFeedForAnotherPlant = (): void => end('plant');

/** Asks before the plant goes away. Nothing reaches the board before the answer; a yes answers when the mode is over. */
async function askToStop(): Promise<boolean> {
  const asked = feed;
  if (!asked) return true;
  if (question) return false; // it is being asked already, and one answer is enough
  const request: ActionConfirmRequest = {
    title: t('plantIo.leave.title'),
    description: t('plantIo.leave.description'),
    actionLabel: t('plant.ioMode.stop'),
    cancelLabel: t('plantIo.leave.keep'),
    destructive: true,
  };
  question = request;
  const yes = await confirmAction(request);
  if (question === request) question = undefined;
  if (!yes) return false;
  void asked.adapter.stop();
  await asked.over;
  return true;
}

// ---------------------------------------------------------------------------------------------------------------------------------
// What the plant was built from. A change is a change of content: the same bytes saved again, or a tree read again, is none.

const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : typeof value === 'object' && value !== null
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([key, inner]) => [key, sorted(inner)]),
        )
      : value;
const contentOf = (value: unknown): string => JSON.stringify(sorted(value)) ?? '';
/** The content of a JSON text; of a text that is no JSON, the text. */
const contentOfText = (text: string): string => {
  try {
    return contentOf(JSON.parse(text));
  } catch {
    return text;
  }
};
/** The program the application loaded, without the moment it was built. */
const programContent = (debugMap: object): string => contentOf({ ...debugMap, generatedAt: undefined });

interface Source {
  scene: string;
  map: string;
}
const openText = (path: string): string | undefined =>
  [...useIDEStore.getState().loadedFiles.values()].find((file) => file.path === path)?.content;

/** The files of the plant now, as the panel reads them; undefined for a scene that ships with ZPLC, which no one changes. */
async function sourceOf(ref: SceneRef): Promise<Source | undefined> {
  if (ref.kind !== 'project' && ref.kind !== 'file') return undefined;
  const { directoryHandle: root } = useIDEStore.getState();
  const open = { scene: openText('scene.json'), map: openText('plant-map.json') };
  const disk = root && (open.scene === undefined || open.map === undefined) ? await readProjectSceneTexts(root) : undefined;
  const project = { scene: open.scene ?? disk?.scene ?? '', map: open.map ?? disk?.map ?? '' };
  if (ref.kind === 'project' || !root) return { scene: contentOfText(project.scene), map: contentOfText(project.map) };
  const saved = await readSceneTexts(root, ref.name).catch(() => ({ scene: '', map: '' }));
  return { scene: contentOfText(saved.scene), map: contentOfText(saved.map || project.map) };
}

/** Ends the mode when the files or the program it runs by change in content. Returns the function that stops looking. */
function watchContent(plant: HeldPlant | undefined): () => void {
  const start = useIDEStore.getState();
  const program = start.debug.debugMap ? programContent(start.debug.debugMap) : undefined;
  const offs = [
    useIDEStore.subscribe((state, before) => {
      const next = state.debug.debugMap;
      if (next && next !== before.debug.debugMap && programContent(next) !== program) end('program');
    }),
  ];
  if (plant) {
    let { ref } = plant;
    const { load } = plant;
    // A scene that was edited in the panel and is saved now makes the files equal to the plant that runs: no change either.
    const running: Source = { scene: contentOf(load.scene), map: contentOf(load.map) };
    let base = sourceOf(ref);
    let over = false;
    const look = async () => {
      const named = heldPlant()?.ref ?? ref;
      if (refValue(named) !== refValue(ref)) {
        // the running plant was saved into the project: from now on it is compared with that file
        ref = named;
        base = Promise.resolve(running);
      }
      const [was, now] = await Promise.all([base, sourceOf(ref)]);
      if (over || !was || !now) return;
      if (now.scene !== was.scene && now.scene !== running.scene) end('scene');
      else if (now.map !== was.map && now.map !== running.map) end('map');
    };
    let seen = `${openText('scene.json')}\n${openText('plant-map.json')}`;
    offs.push(
      () => (over = true),
      useIDEStore.subscribe((state, before) => {
        if (state.loadedFiles === before.loadedFiles) return;
        const now = `${openText('scene.json')}\n${openText('plant-map.json')}`;
        if (now === seen) return;
        seen = now;
        void look();
      }),
      usePlantMapWrites.subscribe(() => void look()),
      usePlantDocument.subscribe((state, before) => {
        if (state.sceneRevision !== before.sceneRevision) void look();
      }),
    );
  }
  return () => offs.forEach((off) => off());
}

// ---------------------------------------------------------------------------------------------------------------------------------

let told: () => void = () => undefined;

/** From the moment the entry is asked, the mode is kept here and not by the component that offered it. */
export function takeOverFeed(adapter: PlantIoAdapter, plant: HeldPlant | undefined): void {
  const letGo = plant ? holdPlant(plant) : () => undefined;
  const { projectSession } = useIDEStore.getState();
  const offs = [
    // the project first: opening another one replaces its files and its program too, and the reason is the project
    useIDEStore.subscribe((state) => {
      if (state.projectSession !== projectSession) end('project');
    }),
    subscribeCommandState(() => {
      if (!getCommandState().connected) end('disconnected');
    }),
    // every way to close the tab asks first; if one ever does not, the board is still not fed by a plant nobody can see
    usePlantDocument.subscribe((state, before) => {
      if (before.open && !state.open) end('tab');
    }),
    watchContent(plant),
  ];
  const close = () => end('window');
  window.addEventListener('beforeunload', close);
  feed = {
    adapter,
    cause: undefined,
    over: new Promise((resolve) => (told = resolve)),
    release: () => {
      offs.forEach((off) => off());
      window.removeEventListener('beforeunload', close);
      letGo();
    },
  };
  guardFeed(askToStop);
  publish();
}

/** Called once by the adapter for each start that was taken over, when nothing of it is left running. */
export function feedEnded(adapter: PlantIoAdapter, result: PlantIoEnd): void {
  if (feed?.adapter !== adapter) return;
  const { release } = feed;
  // a frame that fails because the board was disconnected is a disconnection, whatever the link called it
  const cause = feed.cause ?? (result.ran && result.exit !== 'CLOSED' && !getCommandState().connected ? 'disconnected' : undefined);
  feed = undefined;
  release();
  guardFeed(undefined);
  dropQuestion();
  bindIoModeLink(null);
  void adapter.dispose();
  if (cause !== 'window') {
    const ending = { exit: cause ?? (result.ran ? result.exit : undefined), failure: result.failure, boardAfter: result.boardAfter };
    const text = ioModeEndingText(ending);
    const stopped = !cause && result.exit === 'CLOSED';
    const { open, active } = usePlantDocument.getState();
    const seen = open && active && !useLearnUi.getState().homeOpen; // the Learn home covers the editor area
    if (stopped && seen) announce(`${text.what} ${text.board}`);
    else if (cause || !seen)
      useNotifications.getState().report({ kind: 'feed', status: 'warning', title: text.what, detail: text.board, details: 'output' });
    setIoModeEnding({ ...ending, quiet: stopped || cause !== undefined || !seen });
  }
  told();
  publish();
}

export const isFeeding = (): boolean => feed !== undefined;

/** A mode is starting or running, whoever shows it. */
export const useIsFeeding = (): boolean =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, isFeeding);

/** Whether this adapter is the one that feeds the board. */
export const feeds = (adapter: PlantIoAdapter): boolean => feed?.adapter === adapter;
