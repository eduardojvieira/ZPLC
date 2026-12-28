/**
 * The classroom setting as the main process holds it (AIX-002, D-32): whether Learn, the assistant and an MCP client may show a
 * lesson's reference solution. Studio mirrors its `hideSolutions` setting here, into one small private file under the user-data
 * directory, and the assistant (`aiProvider.ts`) and `zplc-mcp --user-data` read it from that file, never from a value a page or
 * an agent sends. Writing is atomic (temporary file, then rename), as in `shellPreferences.ts`. Reading fails closed: a missing,
 * linked, corrupt, oversized or foreign file, or no user-data folder at all, means the solutions are hidden.
 */
import { createPrivateFile, type PrivateFileIo } from './privateFile.js';
import { LEARN_POLICY_FILENAME, readSolutionsHidden, type LearnPolicy } from '../shared/learnPolicyModel.js';

// The reader is shared with zplc-mcp (shared/learnPolicyModel.ts); this module keeps the store that writes the file.
export {
  LEARN_POLICY_FILENAME,
  parseLearnPolicy,
  readLearnPolicy,
  readSolutionsHidden,
  type LearnPolicy,
} from '../shared/learnPolicyModel.js';

/** The file operations of the store; a test replaces one to make a write fail. */
export type LearnPolicyIo = PrivateFileIo;

const isMissing = (error: unknown): boolean => typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';

export function createLearnPolicyStore(userDataPath: string, override: Partial<LearnPolicyIo> = {}) {
  const file = createPrivateFile(userDataPath, LEARN_POLICY_FILENAME, override);
  // Set when a save that hides solutions failed and the old file could not be removed: no file on disk says hidden, so this
  // process holds it until a later save succeeds.
  let heldHidden = false;
  return {
    /**
     * Writes the mirrored setting and rejects with the error when the write fails. A failed save that hides solutions never
     * leaves an older file that shows them: the old file is removed (a missing file reads as hidden), or, when even that
     * fails, this store answers hidden for the rest of the process.
     */
    save(next: LearnPolicy): Promise<void> {
      const text = JSON.stringify({ hideSolutions: next.hideSolutions });
      return file.serial(async () => {
        try {
          await file.replace(text);
          heldHidden = false;
        } catch (error) {
          if (next.hideSolutions) {
            await file.remove().catch((removal: unknown) => {
              if (!isMissing(removal)) heldHidden = true;
            });
          }
          throw error;
        }
      });
    },
    /** Read from the file each time, after any write in flight: no copy held here can be changed from outside. */
    async solutionsHidden(): Promise<boolean> {
      await file.settled();
      return heldHidden || readSolutionsHidden(userDataPath);
    },
    settled(): Promise<void> {
      return file.settled();
    },
  };
}
