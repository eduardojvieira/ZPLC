/**
 * Plant I/O mode as the shell sees it (PLS-008, LNK-007, LNK-008, LNK-010, LNK-014). The M6 link is bound here behind a narrow
 * interface; nothing in this file starts it by itself: only `startIoMode`, called after a person confirmed the dialog, does.
 * The shape is the one plan-u3.md P8 states, plus `subscribe` so the rail repaints; if M6's contract differs, M6 wins and the
 * adapter that binds it absorbs the difference.
 */
import { useSyncExternalStore } from 'react';
import { t } from '../i18n';
import type { PlantExitReasonName } from '../plant/board/portTypes';
import type { PulseWarning } from '../plant/board/latency';
import { useNotifications } from './notifications';

export type IoModeState = 'off' | 'starting' | 'running' | 'failed';

/**
 * What a failure left on the board: it refused the mode and goes on as it was; the mode ran, so the board stops its program with the
 * outputs safe (LNK-011); the program was paused, stopped or reset, which is what ended the mode; or the entry got no answer, and nobody
 * can say.
 */
export type BoardAfter = 'untouched' | 'stopped' | 'paused' | 'unknown';

/** How the last start of the mode ended; kept until a person asks for the mode again. */
export interface IoModeEnding {
  /** Why a mode that ran ended: what the board or the link said, or what ZPLC ended it for. Absent when it never ran. */
  exit:
    | PlantExitReasonName
    | 'unconfirmed'
    | 'disconnected'
    | 'project'
    | 'plant'
    | 'scene'
    | 'map'
    | 'program'
    | 'tab'
    | 'window'
    | 'hidden'
    | 'crash'
    | 'pace'
    | undefined;
  /** Why the start failed, as located text; read only without `exit`. */
  failure: string | null;
  boardAfter: BoardAfter;
  /** It was already said (an announcement or a notification): the text on screen does not say it again. */
  quiet: boolean;
}

const BOARD_AFTER = {
  untouched: 'plant.ioMode.failedStaysBoard',
  stopped: 'plant.ioMode.failedStoppedBoard',
  paused: 'plant.ioMode.pausedBoard',
  unknown: 'plant.ioMode.failedUnknownBoard',
} as const satisfies Record<BoardAfter, string>;

/** The two sentences of an ending: what happened, and what it left on the board. */
export const ioModeEndingText = ({ exit, failure, boardAfter }: Omit<IoModeEnding, 'quiet'>): { what: string; board: string } => ({
  what: exit ? t(`plantIo.exit.${exit}`) : t('plant.ioMode.failed', { reason: (failure ?? '').replace(/\.$/, '') }),
  board: t(BOARD_AFTER[boardAfter]),
});

export interface IoModeLink {
  readonly state: IoModeState;
  readonly mirroring: boolean;
  readonly latencyMs: { last: number; worst: number } | null;
  /** Why the link is not running when it ended or could not start, as located text; absent or null otherwise. */
  readonly failure?: string | null;
  /** What that failure left on the board; absent reads as unknown. */
  readonly boardAfter?: BoardAfter;
  /** The link can miss the shortest pulse of the scene (LNK-014); absent or null otherwise. */
  readonly pulseWarning?: PulseWarning | null;
  start(): Promise<void>;
  stop(): Promise<void>;
  setMirroring(on: boolean): Promise<void>;
  subscribe(listener: () => void): () => void;
}

export interface IoModeStatus {
  state: IoModeState;
  mirroring: boolean;
  latencyMs: { last: number; worst: number } | null;
  /** Why the last start failed, as text (the located message of PLS-008). */
  failure: string | null;
  boardAfter: BoardAfter;
  pulseWarning: PulseWarning | null;
  ending: IoModeEnding | null;
  /** The confirmation dialog is open. */
  confirming: boolean;
}

const OFF: IoModeStatus = {
  state: 'off',
  mirroring: false,
  latencyMs: null,
  failure: null,
  boardAfter: 'unknown',
  pulseWarning: null,
  ending: null,
  confirming: false,
};

let link: IoModeLink | null = null;
let failure: string | null = null;
let confirming = false;
let ending: IoModeEnding | null = null;
let snapshot: IoModeStatus = OFF;
const listeners = new Set<() => void>();

function refresh(): void {
  snapshot = link
    ? {
        state: link.state,
        mirroring: link.mirroring,
        latencyMs: link.latencyMs,
        failure: failure ?? link.failure ?? null,
        boardAfter: link.boardAfter ?? 'unknown',
        pulseWarning: link.pulseWarning ?? null,
        ending,
        confirming,
      }
    : { ...OFF, failure, ending, confirming };
  listeners.forEach((listener) => listener());
}

/** Binds the link of the connected board (or none). Returns the function that unbinds exactly this one. */
export function bindIoModeLink(next: IoModeLink | null): () => void {
  link = next;
  failure = null;
  const off = next?.subscribe(refresh);
  refresh();
  return () => {
    off?.();
    if (link === next) {
      link = null;
      confirming = false;
      refresh();
    }
  };
}

export const getIoModeStatus = (): IoModeStatus => snapshot;

export function useIoModeStatus(): IoModeStatus {
  return useSyncExternalStore(subscribeIoMode, getIoModeStatus, getIoModeStatus);
}

const runs = (): boolean => snapshot.state === 'starting' || snapshot.state === 'running';
/** The mode starts or runs. It changes only with that, not with every exchange of the board. */
export const useIoModeRuns = (): boolean => useSyncExternalStore(subscribeIoMode, runs, runs);

/** The numbers of a pulse warning as text, in whole milliseconds; the measured time is rounded up, so the sum never reads as enough. */
export function pulseValues({ sceneMs, worstGapMs, scanMs }: PulseWarning) {
  const gap = Math.ceil(worstGapMs);
  return { sceneMs: String(sceneMs), worstGapMs: String(gap), scanMs: String(scanMs), neededMs: String(gap + scanMs) };
}

export function setIoModeEnding(next: IoModeEnding | null): void {
  ending = next;
  refresh();
}

/** Hears every change of the mode, each exchange with the board among them. */
export function subscribeIoMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Opens or closes the confirmation (LNK-008). It starts nothing. */
export function requestFeedBoard(open: boolean): void {
  confirming = open;
  if (open) {
    failure = null;
    ending = null;
  }
  refresh();
}

/** Called only after a person confirmed. A failure is kept as text and the state stays out of the rail's third state. */
export async function startIoMode(): Promise<void> {
  confirming = false;
  failure = null;
  ending = null;
  try {
    await link?.start();
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  }
  refresh();
}

export async function stopIoMode(): Promise<void> {
  await link?.stop();
  refresh();
}

/** A refusal is told; the switch goes on showing what the board does (LNK-010). */
export async function setIoModeMirroring(on: boolean): Promise<void> {
  try {
    await link?.setMirroring(on);
  } catch (error) {
    // a mode that ended meanwhile tells its own reason
    if (link?.state === 'running') {
      const { errorName, message } = error as { errorName?: string; message?: string };
      const title = t('plant.ioMode.mirrorRefused', { reason: errorName ?? message ?? String(error) });
      useNotifications.getState().report({ kind: 'feed', status: 'warning', title, details: 'output' });
    }
  }
  refresh();
}

/** A link that touches nothing, for tests and journeys against a fake session (RULE 8): it records the calls it got. */
export function createFakeIoModeLink(options: { failStart?: string } = {}) {
  const heard = new Set<() => void>();
  const calls: string[] = [];
  const fake = {
    state: 'off' as IoModeState,
    mirroring: false,
    latencyMs: null as { last: number; worst: number } | null,
    pulseWarning: null as PulseWarning | null,
    calls,
    emit: () => heard.forEach((listener) => listener()),
    measure(latency: { last: number; worst: number }) {
      fake.latencyMs = latency;
      fake.emit();
    },
    warnPulse(warning: PulseWarning | null) {
      fake.pulseWarning = warning;
      fake.emit();
    },
    async start() {
      calls.push('start');
      fake.state = 'starting';
      fake.emit();
      if (options.failStart) {
        fake.state = 'failed';
        fake.emit();
        throw new Error(options.failStart);
      }
      fake.state = 'running';
      fake.emit();
    },
    async stop() {
      calls.push('stop');
      fake.state = 'off';
      fake.mirroring = false;
      fake.pulseWarning = null;
      fake.emit();
    },
    async setMirroring(on: boolean) {
      calls.push(`mirror:${on}`);
      fake.mirroring = on;
      fake.emit();
    },
    subscribe(listener: () => void) {
      heard.add(listener);
      return () => void heard.delete(listener);
    },
  };
  return fake satisfies IoModeLink & { calls: string[] };
}
