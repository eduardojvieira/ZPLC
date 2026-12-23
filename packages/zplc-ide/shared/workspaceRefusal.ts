/**
 * Why the main process gave no answer to a build, a test run, a safety check or a lesson check. Only the code crosses to the renderer,
 * as the end of one fixed sentence: never a path, a stack or the text of an error. The renderer turns the code into words.
 */
export const WORKSPACE_REFUSALS = ['busy', 'not-linked', 'folder-changed', 'cancelled', 'timeout', 'run-failed'] as const;
export type WorkspaceRefusal = (typeof WORKSPACE_REFUSALS)[number];

export const WORKSPACE_FAILED = 'Workspace operation failed';

export const workspaceFailure = (code: WorkspaceRefusal): string => `${WORKSPACE_FAILED} (${code})`;

/** The code in the message of a rejected call, which Electron puts after a prefix of its own; undefined when it has none. */
export function workspaceRefusalOf(error: unknown): WorkspaceRefusal | undefined {
  const message = error instanceof Error ? error.message : '';
  return WORKSPACE_REFUSALS.find((code) => message.endsWith(workspaceFailure(code)));
}
