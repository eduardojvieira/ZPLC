import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPOSITORY_ROOT } from './compile';
import type { DeviceIdentity } from './link';

/** The git checkout this copy was run from, or nulls when there is none (an installed package). */
export interface RepositoryState {
  commit: string | null;
  dirty: boolean | null;
}

export class FirmwareIdentityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FirmwareIdentityError';
  }
}

function git(root: string, ...args: string[]): string | null {
  const done = spawnSync('git', args, { cwd: root, encoding: 'utf8', timeout: 10_000 });
  return done.status === 0 ? done.stdout.trim() : null;
}

export function repositoryState(root = REPOSITORY_ROOT): RepositoryState {
  const commit = git(root, 'rev-parse', 'HEAD');
  if (!commit) return { commit: null, dirty: null };
  const status = git(root, 'status', '--porcelain');
  return { commit, dirty: status === null ? null : status !== '' };
}

/** The zephyr board target of each `--board` ide_id, from the one source boards.json. */
export function boardTargets(root = REPOSITORY_ROOT): Record<string, string> {
  const file = join(root, 'firmware/app/boards/boards.json');
  if (!existsSync(file))
    throw new FirmwareIdentityError(
      'this copy has no firmware/app/boards/boards.json, so --board cannot be compared with the board the firmware was built for. ' +
        'Nothing was started.',
    );
  const boards = JSON.parse(readFileSync(file, 'utf8')) as Array<{ ide_id: string; zephyr_board: string }>;
  return Object.fromEntries(boards.map((entry) => [entry.ide_id, entry.zephyr_board]));
}

/** Refuse a board that is not the one of --board, a dirty image, or firmware of another commit than this checkout. */
export function checkFirmwareIdentity(
  identity: DeviceIdentity,
  board: string,
  repository: RepositoryState,
  targets: Record<string, string> = boardTargets(),
): { note?: string } {
  const target = targets[board];
  if (!target)
    throw new FirmwareIdentityError(
      `--board ${board} is not an ide_id of firmware/app/boards/boards.json: use one ` +
        `of ${Object.keys(targets).sort().join(', ')}. Nothing was started.`,
    );
  const build = identity.build;
  if (!build)
    throw new FirmwareIdentityError(
      `the firmware does not report a build identity, so its target, dirty flag and commit cannot be checked against ` +
        `--board ${board}. Nothing was started.`,
    );
  if (build.board !== target)
    throw new FirmwareIdentityError(
      `the board says its firmware was built for ${build.board || 'an unknown target'}, and --board ${board} is ${target}: ` +
        `flash the firmware built for ${board}, or pass --board for the board in your hand. Nothing was started.`,
    );
  if (build.dirty !== false)
    throw new FirmwareIdentityError(
      `the firmware is ${build.dirty ? 'built from a dirty tree' : 'not reported as built from a clean tree'}: ` +
        'build it from a clean checkout (git status --short must print nothing) and flash it. Nothing was started.',
    );
  if (repository.commit !== null) {
    if (!build.commit || build.commit !== repository.commit)
      throw new FirmwareIdentityError(
        `the board runs firmware commit ${build.commit || 'unknown'}, and this checkout is ${repository.commit}: ` +
          'build and flash this checkout (git log -1), then run again. Nothing was started.',
      );
    return {};
  }
  return {
    note:
      `there is no git checkout here to compare the firmware commit with: the board target ${build.board} and the clean-tree flag ` +
      `were compared, and the firmware commit ${build.commit || 'unknown'} was recorded but not compared.`,
  };
}
