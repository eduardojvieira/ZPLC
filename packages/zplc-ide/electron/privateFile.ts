/**
 * One private file under `<userData>`, written whole to a temporary file and renamed, mode 0600, one write after another.
 * learnPolicy.ts and lessonStage.ts share this so neither grows a second copy of the atomic write.
 */
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export interface PrivateFileIo {
  mkdir: typeof mkdir;
  writeFile: typeof writeFile;
  rename: typeof rename;
  unlink: typeof unlink;
}

const isMissing = (error: unknown): boolean => typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';

export function createPrivateFile(userDataPath: string, filename: string, override: Partial<PrivateFileIo> = {}) {
  const io: PrivateFileIo = { mkdir, writeFile, rename, unlink, ...override };
  const file = path.join(userDataPath, filename);
  let writing: Promise<void> = Promise.resolve();
  /** Runs `work` after every earlier operation on this file, and remembers the tail even when it failed. */
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const job = writing.then(work);
    writing = job.then(
      () => undefined,
      () => undefined,
    );
    return job;
  };
  return {
    file,
    serial,
    /** Writes `text` atomically; a caller runs it inside `serial` so it never races with a remove. */
    async replace(text: string): Promise<void> {
      const temporary = `${file}.${randomUUID()}.tmp`;
      try {
        await io.mkdir(path.dirname(file), { recursive: true });
        await io.writeFile(temporary, text, { mode: 0o600 });
        await io.rename(temporary, file);
      } catch (error) {
        await io.unlink(temporary).catch(() => undefined);
        throw error;
      }
    },
    /** Removes the file, treating one that is already gone as removed. */
    async remove(): Promise<void> {
      try {
        await io.unlink(file);
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    },
    settled(): Promise<void> {
      return writing;
    },
  };
}
