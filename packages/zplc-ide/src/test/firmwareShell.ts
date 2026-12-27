/**
 * The text shell of a board for the tests and the window journeys that have none: it says what the firmware said, and nothing of its own.
 *
 * The answers are literal ones of firmware/app on native_sim (fixtures/firmwareAnswers.json, with the commit they come from), and
 * firmware/tests/app_serial_answers/test_app_serial_answers.py fails in the CI when the firmware no longer gives them. What a double needs
 * to vary (the board, the counters) replaces the value of a field that the firmware sent; no field is added or taken away. A command whose
 * answer depends on what the program is doing was asked in every state. A command that was never recorded is an error here: record it, do
 * not invent its answer.
 */
import { getBoardIo, getBoardIoIdentity, getCompilerMemoryProfile, getZephyrBoardTarget } from '../config/boardProfiles';
import { ZPLC_REPO_VERSION } from '../version';
import recorded from './fixtures/firmwareAnswers.json';

type Answers = typeof recorded.answers;
export type AnswerName = keyof Answers;

const BY_NAME: Partial<Record<string, { command: string; answer: string }>> = recorded.answers;
/** The first answer to each command; the ones that depend on the state are looked up by it before. */
const BY_COMMAND = new Map(
  Object.values(recorded.answers)
    .reverse()
    .map(({ command, answer }) => [command, answer]),
);
export const SHELL_PROMPT = '\u001b[1;32mzplc:~$ ';
const PROMPT_AT = SHELL_PROMPT;
/** The image that the answers were recorded from, which is no board of the catalogue. */
export const RECORDED_BOARD = 'native_sim';

/** What the firmware answered to a command, whole: the echo, the text or JSON, the colours and the prompt. */
export const firmwareAnswer = (name: AnswerName): string => recorded.answers[name].answer;

const jsonIn = (answer: string): Record<string, unknown> =>
  JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)) as Record<string, unknown>;

/** The JSON object of a recorded answer. */
export const firmwareJson = (name: AnswerName): Record<string, unknown> => jsonIn(firmwareAnswer(name));

/** The recorded answer with other values in some fields of its JSON; a field that the firmware did not send is refused. */
function withValues(answer: string, values: Record<string, unknown>): string {
  const replaced = (into: Record<string, unknown>, from: Record<string, unknown>): Record<string, unknown> => {
    const out = { ...into };
    for (const [key, value] of Object.entries(from)) {
      if (!(key in into)) throw new Error(`the firmware sends no "${key}" in "${answer.slice(0, 40)}"`);
      const nested = typeof value === 'object' && value !== null && !Array.isArray(value);
      out[key] = nested ? replaced(into[key] as Record<string, unknown>, value as Record<string, unknown>) : value;
    }
    return out;
  };
  return (
    answer.slice(0, answer.indexOf('{')) + JSON.stringify(replaced(jsonIn(answer), values)) + answer.slice(answer.lastIndexOf('}') + 1)
  );
}

export interface ShellState {
  /** `blank` holds no program, `breakpoint` is paused at one, and `error` has a latched fault. */
  state: 'blank' | 'idle' | 'running' | 'paused' | 'breakpoint' | 'error';
  cycles: number;
  /** Where the program stands, when the double knows it. */
  pc?: number;
}

/** `zplc config set <key> <value>`: the firmware answers by the kind and the range of the key, which its refusals tell. */
function settingAnswer(line: string): string | undefined {
  const [, key, value] = /^zplc config set (\w+) (.*)$/.exec(line) ?? [];
  if (key === undefined || value === undefined) return undefined;
  const noNumber = BY_NAME[`config set ${key} (no number)`]?.answer;
  const tooLarge = BY_NAME[`config set ${key} (too large)`]?.answer;
  const taken = BY_NAME[`config set ${key}`]?.answer;
  if (noNumber === undefined || tooLarge === undefined || taken === undefined) return undefined;
  const told = (answer: string, got: string) =>
    (line + answer.slice(answer.indexOf('\r\n'))).replace(`got '${got}'`, () => `got '${value}'`);
  if (noNumber.includes(`got 'x'`) && !/^\d+$/.test(value)) return told(noNumber, 'x');
  const max = / from 0 to (\d+), got /.exec(tooLarge)?.[1];
  if (max !== undefined && Number(value) > Number(max)) return told(tooLarge, '4294967296');
  return line + taken.slice(taken.indexOf('\r\n'));
}

/** What the shell of `board` answers to a line. Throws for a line whose answer was never recorded. */
export function shellAnswer(line: string, board: string, now: ShellState): string {
  const inState = BY_NAME[`${line.replace(/^zplc /, '')} when ${now.state}`]?.answer;
  if (line === 'zplc status --json' && inState !== undefined) {
    return withValues(inState, { stats: { cycles: now.cycles }, ...(now.pc === undefined ? {} : { vm: { pc: now.pc } }) });
  }
  if (inState !== undefined) return inState;
  if (line === 'zplc sys info --json' && board !== RECORDED_BOARD) {
    const target = getZephyrBoardTarget(board);
    const memory = getCompilerMemoryProfile(board);
    if (!target || !memory) throw new Error(`The board ${board} has no profile to answer for.`);
    return withValues(firmwareAnswer('sys info'), {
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
  if (line === 'zplc sys io --json' && board !== RECORDED_BOARD) {
    const io = getBoardIoIdentity(board);
    if (!io) throw new Error(`The board ${board} has no I/O description to answer for.`);
    return withValues(firmwareAnswer('sys io'), {
      board_id: io.boardId,
      hash: io.hash,
      channels: getBoardIo(board)!.channels.length,
      input_bytes: io.inputBytes,
      output_bytes: io.outputBytes,
    });
  }
  const answer = BY_COMMAND.get(line) ?? settingAnswer(line);
  if (answer !== undefined) return answer;
  throw new Error(`No answer of the firmware is recorded for "${line}" (firmware/tests/app_serial_answers).`);
}

/** The JSON object of what the shell answers. */
export const shellJson = (line: string, board: string, now: ShellState): Record<string, unknown> => jsonIn(shellAnswer(line, board, now));

/** A frame of the device link as the firmware prints it: a line of its own, then the prompt. */
export const frameLine = (hex: string): string => `\r\nZF:${hex}\r\n${PROMPT_AT}`;
