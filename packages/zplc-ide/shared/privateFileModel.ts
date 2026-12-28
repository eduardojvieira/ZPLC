/**
 * One small private file under `<userData>`, read for learnPolicyModel.ts and lessonStageModel.ts with the same rule: only a
 * regular, unlinked file no larger than the limit answers its text. No user-data folder, a missing file, a link, a folder, an
 * oversized file or a read error is reported as missing or unreadable, never as valid.
 */
import { lstat, readFile } from 'node:fs/promises';
import path from 'node:path';

export type PrivateFileRead = { status: 'ok'; text: string } | { status: 'missing' } | { status: 'unreadable' };

const isMissing = (error: unknown): boolean => typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';

export async function readPrivateFile(userDataPath: string | undefined, filename: string, maxBytes: number): Promise<PrivateFileRead> {
  if (!userDataPath) return { status: 'missing' };
  const file = path.join(userDataPath, filename);
  let status;
  try {
    status = await lstat(file);
  } catch (error) {
    return isMissing(error) ? { status: 'missing' } : { status: 'unreadable' };
  }
  if (!status.isFile() || status.size > maxBytes) return { status: 'unreadable' };
  try {
    return { status: 'ok', text: await readFile(file, 'utf8') };
  } catch {
    return { status: 'unreadable' };
  }
}
