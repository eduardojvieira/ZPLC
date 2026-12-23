import { randomUUID } from 'node:crypto';
import { lstat, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join } from 'node:path';

import type { WorkspaceRefusal } from '../shared/workspaceRefusal.js';
import { isAllowedWorkspaceTestRequest } from './security.js';
import { ToolWorkerError } from './toolWorkerHost.js';

export interface WorkspaceTestToken {
  workspaceId: string;
}

interface WorkspaceIdentity {
  dev: string;
  ino: string;
  /** rootGeneration: the creation time of the directory (constant while entries come and go), or its ctime without one. */
  birthNs: string;
}

interface RegisteredWorkspace extends WorkspaceTestToken {
  ownerWebContentsId: number;
  canonicalRoot: string;
  identity: WorkspaceIdentity;
}

interface PendingRegistration {
  ownerWebContentsId: number;
  generation: number;
}

export interface WorkspaceTestRunOptions {
  signal: AbortSignal;
  /** Opaque execution identity allocated after the workspace request is admitted. */
  jobId: string;
  startedAt: string;
}

/** Why the gateway did not answer. `cause` is for the log of the main process; the renderer is told `code` and nothing else. */
export class WorkspaceUnavailableError extends Error {
  readonly code: WorkspaceRefusal;
  constructor(code: WorkspaceRefusal, cause?: unknown) {
    super('Workspace is unavailable', cause === undefined ? undefined : { cause });
    this.code = code;
    this.name = 'WorkspaceUnavailableError';
  }
}

const unavailable = (code: WorkspaceRefusal = 'not-linked', cause?: unknown): Error => new WorkspaceUnavailableError(code, cause);

function runFailure(error: unknown, signal: AbortSignal): Error {
  if (error instanceof ToolWorkerError && error.reason !== 'failed') return unavailable(error.reason, error);
  return unavailable(signal.aborted ? 'cancelled' : 'run-failed', error);
}

function validOwner(ownerWebContentsId: unknown): ownerWebContentsId is number {
  return typeof ownerWebContentsId === 'number' && Number.isSafeInteger(ownerWebContentsId) && ownerWebContentsId > 0;
}

// ctime moves whenever an entry is added or removed in the root, so it cannot tell a replacement from the app's own writes.
// A filesystem without birth time reports 0: there the ctime binding of 2.0 stays, stricter than (dev, ino) alone, and a Check
// after a new entry in the root asks the learner to open the lesson again.
export function rootGeneration(status: { birthtimeNs: bigint; ctimeNs: bigint }): string {
  return status.birthtimeNs > 0n ? `birth:${status.birthtimeNs}` : `ctime:${status.ctimeNs}`;
}

function identityOf(status: { dev: bigint; ino: bigint; birthtimeNs: bigint; ctimeNs: bigint }): WorkspaceIdentity {
  return { dev: String(status.dev), ino: String(status.ino), birthNs: rootGeneration(status) };
}

function sameIdentity(left: WorkspaceIdentity, right: WorkspaceIdentity): boolean {
  return left.dev === right.dev && left.ino === right.ino && left.birthNs === right.birthNs;
}

async function inspectRoot(candidateRoot: unknown): Promise<Pick<RegisteredWorkspace, 'canonicalRoot' | 'identity'>> {
  if (typeof candidateRoot !== 'string' || !isAbsolute(candidateRoot)) throw unavailable();
  try {
    const selected = await lstat(candidateRoot, { bigint: true });
    if (selected.isSymbolicLink() || !selected.isDirectory()) throw unavailable();

    const canonicalRoot = await realpath(candidateRoot);
    const canonical = await lstat(canonicalRoot, { bigint: true });
    if (canonical.isSymbolicLink() || !canonical.isDirectory()) throw unavailable();
    return { canonicalRoot, identity: identityOf(canonical) };
  } catch {
    throw unavailable();
  }
}

async function inspectProjectManifest(candidatePath: unknown): Promise<Pick<RegisteredWorkspace, 'canonicalRoot' | 'identity'>> {
  if (typeof candidatePath !== 'string' || !isAbsolute(candidatePath) || basename(candidatePath) !== 'zplc.json') throw unavailable();
  try {
    const manifest = await lstat(candidatePath, { bigint: true });
    if (manifest.isSymbolicLink() || !manifest.isFile()) throw unavailable();
    const inspected = await inspectRoot(dirname(candidatePath));
    const canonicalManifest = await realpath(candidatePath);
    if (canonicalManifest !== join(inspected.canonicalRoot, 'zplc.json')) throw unavailable();
    const canonical = await lstat(canonicalManifest, { bigint: true });
    if (canonical.isSymbolicLink() || !canonical.isFile()) throw unavailable();
    return inspected;
  } catch {
    throw unavailable();
  }
}

/** Whether `canonicalRoot` is the real path of the folder the window shows (null: the window shows none). */
async function isShownRoot(canonicalRoot: string, shownRoot: string | null): Promise<boolean> {
  if (shownRoot === null) return false;
  try {
    return canonicalRoot === (await realpath(shownRoot));
  } catch {
    return false;
  }
}

async function revalidateRoot(workspace: RegisteredWorkspace): Promise<boolean> {
  try {
    const currentCanonicalRoot = await realpath(workspace.canonicalRoot);
    if (currentCanonicalRoot !== workspace.canonicalRoot) return false;
    const status = await lstat(workspace.canonicalRoot, { bigint: true });
    return !status.isSymbolicLink() && status.isDirectory() && sameIdentity(workspace.identity, identityOf(status));
  } catch {
    return false;
  }
}

/**
 * Keeps the sole desktop test workspace opaque to the renderer until a future,
 * separately reviewed IPC boundary is wired to it.
 */
export function createWorkspaceTestGateway() {
  let workspace: RegisteredWorkspace | undefined;
  let pendingRegistration: PendingRegistration | undefined;
  let registrationGeneration = 0;
  let busy = false;
  let active: { owner: number; controller: AbortController; jobId: string; startedAt: string } | undefined;

  const register = async (
    ownerWebContentsId: number,
    inspect: () => Promise<Pick<RegisteredWorkspace, 'canonicalRoot' | 'identity'>>,
  ): Promise<WorkspaceTestToken> => {
    if (!validOwner(ownerWebContentsId)) throw unavailable();
    if (busy) throw unavailable('busy');
    busy = true;
    const generation = ++registrationGeneration;
    pendingRegistration = { ownerWebContentsId, generation };
    try {
      const inspected = await inspect();
      if (pendingRegistration?.generation !== generation) throw unavailable();
      // the same folder keeps its id: a request that was made just before the folder was registered again is still about it
      const known =
        workspace?.ownerWebContentsId === ownerWebContentsId &&
        workspace.canonicalRoot === inspected.canonicalRoot &&
        sameIdentity(workspace.identity, inspected.identity);
      workspace = {
        workspaceId: known ? workspace!.workspaceId : randomUUID(),
        ownerWebContentsId,
        ...inspected,
      };
      return { workspaceId: workspace.workspaceId };
    } finally {
      if (pendingRegistration?.generation === generation) pendingRegistration = undefined;
      busy = false;
    }
  };

  return {
    register(ownerWebContentsId: number, candidateRoot: string): Promise<WorkspaceTestToken> {
      return register(ownerWebContentsId, () => inspectRoot(candidateRoot));
    },

    /**
     * Registers the manifest of a project folder. `expectedRoot` is the real path of the folder that the window shows
     * (`projectFiles.currentRoot`): a manifest that lives anywhere else is refused, so a workspace is always the
     * project of the window (IDE-002).
     */
    registerProjectManifest(
      ownerWebContentsId: number,
      candidateManifest: string,
      expectedRoot: string | null,
    ): Promise<WorkspaceTestToken> {
      return register(ownerWebContentsId, async () => {
        const inspected = await inspectProjectManifest(candidateManifest);
        if (!(await isShownRoot(inspected.canonicalRoot, expectedRoot))) throw unavailable();
        return inspected;
      });
    },

    /**
     * Runs one operation on the registered workspace. `expectedRoot` is the real path of the folder that the window
     * shows now: a workspace of any other folder (an earlier project, a manifest chosen elsewhere) is refused, so Build
     * and Test can only act on the project of the editor (IDE-002).
     */
    async run<T>(
      ownerWebContentsId: number,
      request: unknown,
      runner: (canonicalRoot: string, options: WorkspaceTestRunOptions) => Promise<T> | T,
      expectedRoot: string | null,
    ): Promise<T> {
      if (!validOwner(ownerWebContentsId) || !isAllowedWorkspaceTestRequest(request)) throw unavailable();
      if (busy) throw unavailable('busy');
      if (!workspace) throw unavailable();

      const admittedWorkspace = workspace;
      if (
        admittedWorkspace.ownerWebContentsId !== ownerWebContentsId ||
        admittedWorkspace.workspaceId !== request.workspaceId ||
        expectedRoot === null ||
        admittedWorkspace.canonicalRoot !== expectedRoot
      )
        throw unavailable();

      busy = true;
      const controller = new AbortController();
      const execution = { owner: ownerWebContentsId, controller, jobId: randomUUID(), startedAt: new Date().toISOString() };
      active = execution;
      try {
        if (!(await revalidateRoot(admittedWorkspace))) throw unavailable('folder-changed');
        try {
          return await runner(admittedWorkspace.canonicalRoot, {
            signal: controller.signal,
            jobId: execution.jobId,
            startedAt: execution.startedAt,
          });
        } catch (error) {
          throw runFailure(error, controller.signal);
        }
      } finally {
        if (active?.controller === controller) active = undefined;
        busy = false;
      }
    },

    cancel(ownerWebContentsId: number): { requested: boolean } {
      if (!validOwner(ownerWebContentsId) || active?.owner !== ownerWebContentsId) return { requested: false };
      active.controller.abort();
      return { requested: true };
    },

    revokeOwner(ownerWebContentsId: number): boolean {
      if (!validOwner(ownerWebContentsId)) return false;
      let revoked = false;
      if (pendingRegistration?.ownerWebContentsId === ownerWebContentsId) {
        pendingRegistration = undefined;
        revoked = true;
      }
      if (workspace?.ownerWebContentsId === ownerWebContentsId) {
        workspace = undefined;
        revoked = true;
      }
      if (active?.owner === ownerWebContentsId) {
        active.controller.abort();
        revoked = true;
      }
      return revoked;
    },
  };
}
