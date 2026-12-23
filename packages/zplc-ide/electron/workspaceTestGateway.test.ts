import { afterEach, describe, expect, it } from 'bun:test';
import { mkdtemp, mkdir, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { ToolWorkerError } from './toolWorkerHost';
import { createWorkspaceTestGateway, rootGeneration } from './workspaceTestGateway';

const temporaryRoots: string[] = [];

async function workspace(): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'zplc-workspace-gateway-')));
  temporaryRoots.push(root);
  return root;
}

/**
 * The gateway as the window uses it when it shows the folder `root`: every run and every manifest registration names
 * that folder as the one on screen (IDE-002). The cases of IDE-002 itself use the gateway directly.
 */
function shown(root: string) {
  const gateway = createWorkspaceTestGateway();
  return {
    register: gateway.register,
    registerProjectManifest: (owner: number, manifest: string) => gateway.registerProjectManifest(owner, manifest, dirname(manifest)),
    run: <T>(owner: number, request: unknown, runner: Parameters<typeof gateway.run<T>>[2]) => gateway.run(owner, request, runner, root),
    cancel: gateway.cancel,
    revokeOwner: gateway.revokeOwner,
  };
}

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('Workspace test gateway', () => {
  it('registers one opaque workspace and passes only its canonical root to its owner runner', async () => {
    const root = await workspace();
    const gateway = shown(root);

    const token = await gateway.register(7, root);
    expect(Object.keys(token)).toEqual(['workspaceId']);
    expect(JSON.stringify(token)).not.toContain(root);

    const result = await gateway.run(7, token, async (...args) => {
      expect(args[0]).toBe(root);
      expect(args[1]?.signal).toBeInstanceOf(AbortSignal);
      expect(args[1]?.jobId).toMatch(/^[0-9a-f-]{36}$/i);
      expect(args[1]?.startedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      return 'completed';
    });
    expect(result).toBe('completed');
  });

  it('registers only a direct zplc.json manifest and keeps its parent root opaque', async () => {
    const root = await workspace();
    const manifest = join(root, 'zplc.json');
    await writeFile(manifest, '{}');
    const gateway = shown(root);

    const token = await gateway.registerProjectManifest(7, manifest);
    await expect(gateway.run(7, token, async (receivedRoot) => receivedRoot)).resolves.toBe(root);

    for (const invalid of [join(root, 'other.json'), 'zplc.json', root]) {
      await expect(gateway.registerProjectManifest(7, invalid)).rejects.toThrow('Workspace is unavailable');
    }
  });

  it('rejects a manifest symlink where supported', async () => {
    const root = await workspace();
    const manifest = join(root, 'zplc.json');
    const target = join(root, 'manifest-target.json');
    await writeFile(target, '{}');
    const gateway = shown(root);
    try {
      await symlink(target, manifest, 'file');
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      if (code === 'EPERM' || code === 'EACCES') return;
      throw error;
    }

    await expect(gateway.registerProjectManifest(7, manifest)).rejects.toThrow('Workspace is unavailable');
  });

  it('fails closed for paths and token envelopes that do not match its current owner', async () => {
    const root = await workspace();
    const gateway = shown(root);
    const token = await gateway.register(7, root);
    const rejected = async (operation: () => Promise<unknown>) => {
      await expect(operation()).rejects.toThrow('Workspace is unavailable');
    };

    await rejected(() => gateway.register(0, root));
    await rejected(() => gateway.register(1, 'relative'));
    await rejected(() => gateway.register(1, __filename));
    await rejected(() => gateway.run(8, token, async () => undefined));
    await rejected(() => gateway.run(7, { workspaceId: `${token.workspaceId}-extra` }, async () => undefined));
    await rejected(() => gateway.run(7, { workspaceId: token.workspaceId, extra: true }, async () => undefined));
    await rejected(() => gateway.run(7, Object.create(null), async () => undefined));
    await gateway
      .run(8, token, async () => undefined)
      .catch((error: unknown) => {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).not.toContain(root);
      });
  });

  it('rejects symbolic-link roots when the operating system permits creating them', async () => {
    const root = await workspace();
    const link = `${root}-link`;
    const gateway = shown(root);
    try {
      await symlink(root, link, 'junction');
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
      if (code === 'EPERM' || code === 'EACCES') return;
      throw error;
    }
    temporaryRoots.push(link);

    await expect(gateway.register(7, link)).rejects.toThrow('Workspace is unavailable');
  });

  it('rejects a removed or replaced root before it invokes the runner', async () => {
    const root = await workspace();
    const gateway = shown(root);
    const token = await gateway.register(7, root);
    let called = false;
    await rm(root, { recursive: true, force: true });
    await expect(
      gateway.run(7, token, async () => {
        called = true;
      }),
    ).rejects.toThrow('Workspace is unavailable');
    expect(called).toBe(false);

    const replaced = await workspace();
    const secondGateway = shown(replaced);
    const secondToken = await secondGateway.register(7, replaced);
    await rm(replaced, { recursive: true, force: true });
    await mkdir(replaced);
    called = false;
    await expect(
      secondGateway.run(7, secondToken, async () => {
        called = true;
      }),
    ).rejects.toThrow('Workspace is unavailable');
    expect(called).toBe(false);
  });

  it('rejects a root replaced by another directory at the same path, even right after a removal', async () => {
    const root = await workspace();
    const gateway = shown(root);
    const token = await gateway.register(7, root);
    await rm(root, { recursive: true, force: true });
    await mkdir(root);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await rm(root, { recursive: true, force: true });
    await mkdir(root);
    let called = false;
    await expect(
      gateway.run(7, token, async () => {
        called = true;
      }),
    ).rejects.toThrow('Workspace is unavailable');
    expect(called).toBe(false);
  });

  it('still runs after the registered root gains, loses or edits entries', async () => {
    const root = await workspace();
    const gateway = shown(root);
    const token = await gateway.register(7, root);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await mkdir(join(root, 'scenes'));
    await writeFile(join(root, 'scene.json'), '{}');
    await rm(join(root, 'scenes'), { recursive: true });
    await expect(gateway.run(7, token, async () => 'ran')).resolves.toBe('ran');
  });

  it('permits only one in-flight operation and recovers after runner rejection', async () => {
    const root = await workspace();
    const gateway = shown(root);
    const registering = gateway.register(7, root);
    await expect(gateway.register(7, root)).rejects.toThrow('Workspace is unavailable');
    const token = await registering;
    let release: (() => void) | undefined;
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const running = gateway.run(
      7,
      token,
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
          markStarted?.();
        }),
    );
    await started;

    await expect(gateway.run(7, token, async () => undefined)).rejects.toThrow('Workspace is unavailable');
    await expect(gateway.register(7, root)).rejects.toThrow('Workspace is unavailable');
    release?.();
    await running;

    await expect(
      gateway.run(7, token, async () => {
        throw new Error(root);
      }),
    ).rejects.toThrow('Workspace is unavailable');
    await expect(gateway.run(7, token, async () => 'recovered')).resolves.toBe('recovered');
  });

  it('says which of its causes refused a request, and keeps what happened for the log of the main process', async () => {
    const root = await workspace();
    const other = await workspace();
    const gateway = createWorkspaceTestGateway();
    const codeOf = (call: Promise<unknown>) =>
      call.then(
        () => 'answered',
        (error: { code?: string }) => error.code,
      );
    const ok = async () => 'ok';
    expect(await codeOf(gateway.run(7, { workspaceId: crypto.randomUUID() }, ok, root))).toBe('not-linked');

    const stale = await gateway.register(7, other);
    const token = await gateway.register(7, root);
    expect(await codeOf(gateway.run(7, stale, ok, root))).toBe('not-linked');
    expect(await codeOf(gateway.run(7, token, ok, other))).toBe('not-linked');

    const release = Promise.withResolvers<void>();
    const first = gateway.run(7, token, () => release.promise, root);
    expect(await codeOf(gateway.run(7, token, ok, root))).toBe('busy');
    expect(await codeOf(gateway.register(7, root))).toBe('busy');
    release.resolve();
    await first;

    const fails = (error: Error) => gateway.run(7, token, () => Promise.reject(error), root);
    expect(await codeOf(fails(new ToolWorkerError('timeout')))).toBe('timeout');
    expect(await codeOf(fails(new ToolWorkerError('cancelled')))).toBe('cancelled');
    const broken = new Error(`ENOENT ${root}`);
    const seen = await fails(broken).catch((error: Error) => error);
    expect(seen).toMatchObject({ code: 'run-failed', message: 'Workspace is unavailable', cause: broken });

    await rm(root, { recursive: true });
    await mkdir(root);
    expect(await codeOf(gateway.run(7, token, ok, root))).toBe('folder-changed');
  });

  it('cancels only its active owner and releases the slot after the runner settles', async () => {
    const root = await workspace();
    const gateway = shown(root);
    const token = await gateway.register(7, root);
    let release: (() => void) | undefined;
    let signal: AbortSignal | undefined;
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const running = gateway.run(7, token, async (_root, options) => {
      signal = options.signal;
      markStarted?.();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return 'done';
    });
    await started;
    expect(gateway.cancel(8)).toEqual({ requested: false });
    expect(gateway.cancel(7)).toEqual({ requested: true });
    expect(signal?.aborted).toBe(true);
    await expect(gateway.run(7, token, async () => 'early')).rejects.toThrow('Workspace is unavailable');
    release?.();
    await expect(running).resolves.toBe('done');
    await expect(gateway.run(7, token, async () => 'next')).resolves.toBe('next');
  });

  it('aborts an active run when its owner is revoked without releasing it early', async () => {
    const root = await workspace();
    const gateway = shown(root);
    const token = await gateway.register(7, root);
    let release: (() => void) | undefined;
    let signal: AbortSignal | undefined;
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    const running = gateway.run(7, token, async (_root, options) => {
      signal = options.signal;
      markStarted?.();
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    });
    await started;
    expect(gateway.revokeOwner(7)).toBe(true);
    expect(signal?.aborted).toBe(true);
    await expect(gateway.register(7, root)).rejects.toThrow('Workspace is unavailable');
    release?.();
    await running;
    await expect(gateway.register(7, root)).resolves.toEqual({ workspaceId: expect.any(String) });
  });

  it('stales prior tokens and only lets the current owner revoke', async () => {
    const root = await workspace();
    const gateway = shown(root);
    const first = await gateway.register(7, await workspace());
    const second = await gateway.register(7, root);
    expect(second.workspaceId).not.toBe(first.workspaceId);
    // a build registers the folder again: a check that was asked for just before it is still about the same project
    expect(await gateway.register(7, root)).toEqual(second);
    const replaced = `${root}-old`;
    temporaryRoots.push(replaced);
    await rename(root, replaced);
    await mkdir(root);
    expect((await gateway.register(7, root)).workspaceId).not.toBe(second.workspaceId);
    await rm(root, { recursive: true });
    await rename(replaced, root);
    await gateway.register(7, root);
    await expect(gateway.run(7, first, async () => undefined)).rejects.toThrow('Workspace is unavailable');
    expect(gateway.revokeOwner(8)).toBe(false);
    expect(gateway.revokeOwner(7)).toBe(true);
    await expect(gateway.run(7, second, async () => undefined)).rejects.toThrow('Workspace is unavailable');
  });

  it('lets an admitted run finish when its owner revokes during root revalidation', async () => {
    const root = await workspace();
    const gateway = shown(root);
    const token = await gateway.register(7, root);
    let called = false;
    const running = gateway.run(7, token, async () => {
      called = true;
      return 'completed';
    });

    expect(gateway.revokeOwner(7)).toBe(true);
    await expect(running).resolves.toBe('completed');
    expect(called).toBe(true);
    await expect(gateway.run(7, token, async () => undefined)).rejects.toThrow('Workspace is unavailable');
  });

  it('invalidates a pending registration only for its owner', async () => {
    const root = await workspace();
    const gateway = shown(root);
    const foreignPending = gateway.register(7, root);
    expect(gateway.revokeOwner(8)).toBe(false);
    await expect(foreignPending).resolves.toEqual({ workspaceId: expect.any(String) });

    const pending = gateway.register(7, root);
    expect(gateway.revokeOwner(7)).toBe(true);
    await expect(pending).rejects.toThrow('Workspace is unavailable');

    const token = await gateway.register(7, root);
    await expect(gateway.run(7, token, async () => 'registered again')).resolves.toBe('registered again');
  });

  it('registers and runs only the folder that the window shows (IDE-002)', async () => {
    const shownRoot = await workspace();
    const otherRoot = await workspace();
    await writeFile(join(shownRoot, 'zplc.json'), '{}');
    await writeFile(join(otherRoot, 'zplc.json'), '{}');
    const gateway = createWorkspaceTestGateway();

    // A manifest of another folder, and any manifest while the window shows none, are refused.
    await expect(gateway.registerProjectManifest(7, join(otherRoot, 'zplc.json'), shownRoot)).rejects.toThrow('Workspace is unavailable');
    await expect(gateway.registerProjectManifest(7, join(shownRoot, 'zplc.json'), null)).rejects.toThrow('Workspace is unavailable');

    const token = await gateway.registerProjectManifest(7, join(shownRoot, 'zplc.json'), shownRoot);
    let called = 0;
    // The window now shows another folder, or none: the registered workspace is not the project of the editor.
    await expect(
      gateway.run(
        7,
        token,
        async () => {
          called += 1;
        },
        otherRoot,
      ),
    ).rejects.toThrow('Workspace is unavailable');
    await expect(
      gateway.run(
        7,
        token,
        async () => {
          called += 1;
        },
        null,
      ),
    ).rejects.toThrow('Workspace is unavailable');
    expect(called).toBe(0);
    await expect(gateway.run(7, token, async (root) => root, shownRoot)).resolves.toBe(shownRoot);
  });
});

describe('the generation that binds a registered root (81780319)', () => {
  it('is the birth time when the filesystem reports one, and the ctime of 2.0 when it reports none', () => {
    expect(rootGeneration({ birthtimeNs: 5n, ctimeNs: 9n })).toBe('birth:5');
    // a filesystem without birth time (some NFS or FUSE mounts) keeps the stricter ctime binding instead of (dev, ino) alone
    expect(rootGeneration({ birthtimeNs: 0n, ctimeNs: 9n })).toBe('ctime:9');
  });
});
