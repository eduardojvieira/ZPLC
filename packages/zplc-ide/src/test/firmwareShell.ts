/**
 * The text shell of a board for the tests and the window journeys that have none: it says what the firmware said, and nothing of its own.
 *
 * The answers are literal ones of firmware/app on native_sim (fixtures/firmwareAnswers.json, with the commit they come from), and
 * firmware/tests/app_serial_answers/test_app_serial_answers.py fails in the CI when the firmware no longer gives them. What a double needs
 * to vary (the board, the state, the counters) replaces the value of a field that the firmware sent; no field is added or taken away. A
 * command that was never recorded is an error here: record it, do not invent its answer.
 */
import { getBoardIo, getBoardIoIdentity, getCompilerMemoryProfile, getZephyrBoardTarget } from '../config/boardProfiles';
import { ZPLC_REPO_VERSION } from '../version';
import recorded from './fixtures/firmwareAnswers.json';

type Answers = typeof recorded.answers;
export type AnswerName = keyof Answers;

const ANSWERS = new Map<string, string>(Object.values(recorded.answers).map(({ command, answer }) => [command, answer]));
const PROMPT_AT = '\u001b[1;32mzplc:~$ ';

/** What the firmware answered to a command, whole: the echo, the text or JSON, the colours and the prompt. */
export const firmwareAnswer = (name: AnswerName): string => recorded.answers[name].answer;

/** The JSON object of a recorded answer. */
export function firmwareJson(name: AnswerName): Record<string, unknown> {
  const answer = firmwareAnswer(name);
  return JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)) as Record<string, unknown>;
}

/** The recorded answer with other values in some fields of its JSON; a field that the firmware did not send is refused. */
function withValues(name: AnswerName, values: Record<string, unknown>): string {
  const sent = firmwareJson(name);
  const replaced = (into: Record<string, unknown>, from: Record<string, unknown>): Record<string, unknown> => {
    const out = { ...into };
    for (const [key, value] of Object.entries(from)) {
      if (!(key in into)) throw new Error(`the firmware sends no "${key}" in "${name}"`);
      const nested = typeof value === 'object' && value !== null && !Array.isArray(value);
      out[key] = nested ? replaced(into[key] as Record<string, unknown>, value as Record<string, unknown>) : value;
    }
    return out;
  };
  const answer = firmwareAnswer(name);
  return answer.slice(0, answer.indexOf('{')) + JSON.stringify(replaced(sent, values)) + answer.slice(answer.lastIndexOf('}') + 1);
}

export interface ShellState {
  state: 'idle' | 'running' | 'paused' | 'error';
  cycles: number;
}

const STATUS_OF = { idle: 'status loaded', running: 'status running', paused: 'status paused', error: 'status faulted' } as const;

/** What the shell of `board` answers to a line. Throws for a line whose answer was never recorded. */
export function shellAnswer(line: string, board: string, now: ShellState): string {
  if (line === 'zplc status --json') return withValues(STATUS_OF[now.state], { stats: { cycles: now.cycles } });
  if (line === 'zplc sys info --json') {
    const target = getZephyrBoardTarget(board);
    const memory = getCompilerMemoryProfile(board);
    if (!target || !memory) throw new Error(`The board ${board} has no profile to answer for.`);
    return withValues('sys info', {
      board: target.split('/')[0],
      board_profile: target,
      zplc_version: ZPLC_REPO_VERSION,
      memory: {
        work_size: memory.workSize,
        retain_size: memory.retainSize,
        code_size: memory.codeSizeMax,
        max_artifact_size: memory.codeSizeMax,
      },
    });
  }
  if (line === 'zplc sys io --json') {
    const io = getBoardIoIdentity(board);
    if (!io) throw new Error(`The board ${board} has no I/O description to answer for.`);
    return withValues('sys io', {
      board_id: io.boardId,
      hash: io.hash,
      channels: getBoardIo(board)!.channels.length,
      input_bytes: io.inputBytes,
      output_bytes: io.outputBytes,
    });
  }
  const same = ANSWERS.get(line);
  if (same !== undefined) return same;
  // a setting with another value: the firmware answers by the key
  const key = /^zplc config set (\w+) /.exec(line)?.[1];
  const set = key !== undefined && (recorded.answers as Record<string, { answer: string } | undefined>)[`config set ${key}`]?.answer;
  if (set) return line + set.slice(set.indexOf('\r\n'));
  throw new Error(`No answer of the firmware is recorded for "${line}" (firmware/tests/app_serial_answers).`);
}

/** A frame of the device link as the firmware prints it: a line of its own, then the prompt. */
export const frameLine = (hex: string): string => `\r\nZF:${hex}\r\n${PROMPT_AT}`;
