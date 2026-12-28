/**
 * The one reader of the last stage the person had open in the lesson Guide (AIX-002): the lesson id and the key of the
 * stage, and nothing else. Studio writes it into `<userData>` (electron/lessonStage.ts); Studio's main process and
 * `zplc-mcp --user-data` (src/mcp/resources.ts) both read it here, so the rule has one implementation.
 *
 * Reading refuses a missing, linked, corrupt, oversized or foreign file, or no user-data folder at all. The file can be old
 * after a crash or from another window or copy of ZPLC; this reader checks only its shape, and every caller must match the
 * lesson id against the open lesson and the stage key against that lesson's stages before using it.
 */
import { isLessonId } from './learnProgressModel.js';
import { readPrivateFile } from './privateFileModel.js';

export interface LessonStage {
  lessonId: string;
  /** The key of the stage in the lesson text, such as `objective` or `edit`. */
  stage: string;
}

export const LESSON_STAGE_FILENAME = 'zplc-lesson-stage.v1.json';
/** The largest stage file read, in bytes and in characters. */
export const LESSON_STAGE_MAX_BYTES = 1024;
const STAGE_KEY = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export type LessonStageRead = { status: 'ok'; stage: LessonStage } | { status: 'missing' } | { status: 'unreadable' };

/** The stage of a value, or null for anything that is not exactly `{ lessonId, stage }` with two valid names. */
export function parseLessonStage(value: unknown): LessonStage | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length !== 2 || !keys.includes('lessonId') || !keys.includes('stage')) return null;
  if (typeof record.lessonId !== 'string' || !isLessonId(record.lessonId)) return null;
  if (typeof record.stage !== 'string' || !STAGE_KEY.test(record.stage)) return null;
  return { lessonId: record.lessonId, stage: record.stage };
}

/** The stage in a file's text, or undefined for anything else. */
export function readLessonStageText(raw: string): LessonStage | undefined {
  if (raw.length > LESSON_STAGE_MAX_BYTES) return undefined;
  try {
    return parseLessonStage(JSON.parse(raw)) ?? undefined;
  } catch {
    return undefined;
  }
}

/** The stage in `<userData>`, with why there is none when the file is missing or cannot be trusted. */
export async function readLessonStage(userDataPath: string | undefined): Promise<LessonStageRead> {
  const read = await readPrivateFile(userDataPath, LESSON_STAGE_FILENAME, LESSON_STAGE_MAX_BYTES);
  if (read.status !== 'ok') return read;
  const stage = readLessonStageText(read.text);
  return stage ? { status: 'ok', stage } : { status: 'unreadable' };
}

/** The stage in `<userData>` when its shape is valid, else undefined. */
export async function readOpenLessonStage(userDataPath: string | undefined): Promise<LessonStage | undefined> {
  const read = await readLessonStage(userDataPath);
  return read.status === 'ok' ? read.stage : undefined;
}
