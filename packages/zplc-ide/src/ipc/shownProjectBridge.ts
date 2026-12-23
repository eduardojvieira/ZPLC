/**
 * The workspace test bridge as a window uses it: every build, safety check and test run is sent with the id of the folder
 * that the window shows (IDE-002). The main process answers a request only when that id is the folder it holds for the
 * window now and the workspace is that folder's, so a request cannot reach a project other than the one on screen, whatever
 * the caller passes. The id is read when the request is made, never kept, so it follows the folder that is open. Each request takes its
 * turn (workspaceTurn.ts), because the main process does one at a time.
 */
import { useIDEStore } from '../store/useIDEStore';
import { projectRootId } from './projectFilesHandles';
import { cancelTurn, takeTurn, type WorkspaceOperation } from './workspaceTurn';

type Bridge = NonNullable<NonNullable<Window['electronAPI']>['workspaceTests']>;

export type ShownProjectBridge = Omit<Bridge, 'run' | 'compile' | 'safetyCheck' | 'lessonCheck' | 'cancel'> & {
  /** Cancels the operation that is named, and with `owner` only the one it was given with: it runs or waits for its turn. */
  cancel(operation: WorkspaceOperation, owner?: object): Promise<{ requested: boolean }>;
  run(request: { workspaceId: string; scenarioId?: string }): Promise<unknown>;
  compile(request: { workspaceId: string }, owner?: object): Promise<unknown>;
  safetyCheck(request: { workspaceId: string }): Promise<unknown>;
  lessonCheck(request: { workspaceId: string; lessonId: string }, owner?: object): Promise<unknown>;
};

const bound = new WeakMap<object, ShownProjectBridge>();

/** The id of the folder the window shows now; the empty string (which the main process refuses) when none is open. */
const shownRootId = (): string => projectRootId(useIDEStore.getState().directoryHandle) ?? '';

export function shownProjectBridge(bridge: Bridge): ShownProjectBridge;
export function shownProjectBridge(bridge: Bridge | undefined): ShownProjectBridge | undefined;
export function shownProjectBridge(bridge: Bridge | undefined): ShownProjectBridge | undefined {
  if (!bridge) return undefined;
  let wrapped = bound.get(bridge);
  if (!wrapped) {
    wrapped = {
      registerProjectFile: (file) => takeTurn(bridge, 'register', () => bridge.registerProjectFile(file)),
      registerProjectRoot: (request) => takeTurn(bridge, 'register', () => bridge.registerProjectRoot(request)),
      cancel: (operation, owner) => cancelTurn(bridge, operation, () => bridge.cancel(), owner),
      run: (request) => {
        const sent = { ...request, rootId: shownRootId() };
        return takeTurn(bridge, 'run', () => bridge.run(sent));
      },
      compile: (request, owner) => {
        const sent = { ...request, rootId: shownRootId() };
        return takeTurn(bridge, 'compile', () => bridge.compile(sent), owner);
      },
      safetyCheck: (request) => {
        const sent = { ...request, rootId: shownRootId() };
        return takeTurn(bridge, 'safetyCheck', () => bridge.safetyCheck(sent));
      },
      lessonCheck: (request, owner) => {
        const sent = { ...request, rootId: shownRootId() };
        return takeTurn(bridge, 'lessonCheck', () => bridge.lessonCheck(sent), owner);
      },
    };
    bound.set(bridge, wrapped);
  }
  return wrapped;
}

/** A review of a change set or an assistant request: they go by bridges of their own, and take their turn with the operations above. */
export const projectTurn = <T>(operation: 'review' | 'assistant', call: () => Promise<T>): Promise<T> => {
  const bridge = window.electronAPI?.workspaceTests;
  return bridge ? takeTurn(bridge, operation, call) : call();
};

export const cancelProjectTurn = (
  operation: 'review' | 'assistant',
  abort: () => Promise<{ requested: boolean }>,
): Promise<{ requested: boolean }> => {
  const bridge = window.electronAPI?.workspaceTests;
  return bridge ? cancelTurn(bridge, operation, abort) : abort();
};
