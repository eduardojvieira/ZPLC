/**
 * Plant I/O mode, the M6 link behind the shell's `IoModeLink` (PLS-008, LNK-007, LNK-008, LNK-010, LNK-014).
 *
 * The adapter builds no controller until a person confirmed the dialog (`start`): the ports of the real board are read at that
 * moment and never earlier. From the entry on, `boardFeed.ts` keeps it: the component that offered it may go and come back.
 * Nothing here opens a port by itself (rule 8).
 *
 * Mapping of the controller's phase: `entering` is `starting`; `active` and `leaving` are `running`; `idle` and a `left` with
 * the reason CLOSED are `off`; `unsupported` and any other `left` are `failed`, with the located reason as `failure`.
 */
import { useEffect, useReducer, useRef } from 'react';
import { currentLocale, t } from '../../i18n';
import { publishCommandState, useCommandState } from '../../commands/bus';
import type { PlantMapV2 } from '../../plants/plantMap';
import { connectionManager } from '../../runtime/connectionManager';
import type { FirmwareProtocol } from '../../runtime/link/firmwareProtocol';
import type { IoMap } from '../../runtime/ioMap';
import { boardMapProblem, useBoardProgram, type BoardMapProblem } from '../../store/boardProgram';
import { BoardProgramMismatchError, refuseForceUnlessBoardHolds } from '../../hooks/boardForceGuard';
import { LinkError } from '../../runtime/link/deviceLink';
import { plantIoSupport } from '../board/support';
import { bindIoModeLink, type BoardAfter, type IoModeLink, type IoModeState } from '../../store/ioModeStatus';
import { useIDEStore } from '../../store/useIDEStore';
import { createPlantIoController, type PlantIoController, type PlantIoPorts } from '../board/boardPlantLink';
import type { PlantBoardPort } from '../board/portTypes';
import { steadyPace } from '../board/steadyPace';
import type { PlantCore } from '../contracts';
import type { TaskDefinition } from '../../types';
import { feedEnded, feeds, takeOverFeed, useIsFeeding, type PlantIoEnd } from './boardFeed';
import type { HeldPlant } from './heldPlant';

/** What Studio asks for (plan-m6.md question 3, the rehearsal of the docs): a frame every 20 ms, a 10 ms scan, a 500 ms timeout. */
export const PLANT_IO_DEFAULTS = { scanMs: 10, frameMs: 20, timeoutMs: 500 } as const;

/** What the board says of a task it runs (`zplc status`); its id is the place of the task in the project it was built from. */
type BoardTask = { id: number; interval_us: number };

const boardTasksOf = (status: unknown): BoardTask[] => {
  const tasks = (status as { tasks?: unknown } | null)?.tasks;
  return Array.isArray(tasks)
    ? tasks.filter((task: Partial<BoardTask> | null) => Number.isInteger(task?.id) && Number(task?.interval_us) > 0)
    : [];
};

/**
 * The scan of the pulse rule (R-M6-8): the program samples the plant at the interval of its task. The tasks that run a program the
 * plant map binds a sensor of; when a file name does not say which, the slowest cyclic task, which warns early rather than late.
 * The interval is the one the board reports, because the project may have been edited since it was sent; with no report, the project's.
 */
export function plantScanMs(map: PlantMapV2, tasks: readonly TaskDefinition[] | undefined, status?: unknown): number {
  const units = new Set(Object.values(map.signals).flatMap((s) => (s.direction === 'sensor' ? [s.point.split('.')[0]!] : [])));
  const cyclic = (tasks ?? []).map((task, id) => ({ task, id })).filter(({ task }) => task.trigger === 'cyclic');
  const reading = cyclic.filter(({ task }) => task.programs.some((file) => units.has(file.split('/').at(-1)!.split('.')[0]!)));
  const used = reading.length > 0 ? reading : cyclic;
  const onBoard = boardTasksOf(status);
  if (onBoard.length > 0) {
    const same = onBoard.length === tasks?.length ? onBoard.filter((task) => used.some(({ id }) => id === task.id)) : [];
    return Math.max(...(same.length > 0 ? same : onBoard).map((task) => task.interval_us / 1000));
  }
  const intervals = used.map(({ task }) => task.interval_ms ?? task.interval ?? PLANT_IO_DEFAULTS.scanMs);
  return intervals.length > 0 ? Math.max(...intervals) : PLANT_IO_DEFAULTS.scanMs;
}

export interface PlantIoAdapter extends IoModeLink {
  /** Stops the mode if it runs and releases the controller. Safe when off, and safe to call more than once. */
  dispose(): Promise<void>;
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The reason a start failed, said through the catalog in the active language (the controller's own texts are English). */
function located(error: unknown): string {
  if (error instanceof LinkError) return t('plant.ioMode.refused', { code: error.errorName });
  const text = messageOf(error);
  if (text.startsWith('plant: no signal')) return t('plant.ioMode.noSignal');
  if (text.startsWith('plant: the board granted')) return t('plant.ioMode.grantMismatch');
  return text;
}

/** `ports` is called only by `start`, so no controller exists before a person confirmed. */
export function createPlantIoAdapter(
  ports: () => PlantIoPorts,
  create: typeof createPlantIoController = createPlantIoController,
  /** `onAsk` just before the entry is sent; `onEnd` once for it, when nothing of that start is left running. */
  life: { onAsk?: () => void; onEnd?: (end: PlantIoEnd) => void } = {},
): PlantIoAdapter {
  const listeners = new Set<() => void>();
  let controller: PlantIoController | null = null;
  let unlisten: (() => void) | null = null;
  let failure: string | null = null;
  let boardAfter: BoardAfter = 'untouched';
  /** The entry was sent, so the board may have started the mode. */
  let asked = false;
  /** A start whose end was not told yet, and what the board or the link said when it ended. */
  let pending = false;
  let exit: PlantIoEnd['exit'];
  /** ZPLC asked the board to leave; a fault then means that it did not confirm. */
  let stopping = false;
  const ended = (ran: boolean) => {
    if (!pending) return;
    pending = false;
    life.onEnd?.({ ran, exit, failure, boardAfter });
  };
  let disposed = false;
  /** A person pressed Stop while the entry was pending: the board exits as soon as the entry is answered. */
  let stopAsked = false;
  const emit = () => listeners.forEach((listener) => listener());

  const release = () => {
    unlisten?.();
    unlisten = null;
    controller = null;
  };
  /** What the controller says, as the located reason the shell shows. */
  const sync = () => {
    const snap = controller?.snapshot();
    if (snap?.phase === 'entering') asked = true;
    if (snap?.phase === 'unsupported') {
      const reason = snap.unsupported ?? { en: '', es: '' };
      failure = currentLocale() === 'es' ? reason.es : reason.en;
    } else if (snap?.phase === 'left') {
      exit = stopping && snap.reason === 'FAULT' ? 'unconfirmed' : (snap.reason ?? 'FAULT');
      if (exit !== 'CLOSED') failure = t(`plantIo.exit.${exit}`);
      boardAfter = exit === 'RUN_CONTROL' ? 'paused' : 'stopped';
    }
    emit();
    if (snap?.phase === 'left') ended(true);
  };
  const stopQuietly = async (target: PlantIoController | null = controller) => {
    stopping = true;
    try {
      await target?.stop();
    } catch (error) {
      failure = messageOf(error);
    }
  };

  const adapter: PlantIoAdapter = {
    get state(): IoModeState {
      const phase = controller?.snapshot().phase;
      if (phase === 'entering') return 'starting';
      if (phase === 'active' || phase === 'leaving') return 'running';
      return failure !== null ? 'failed' : 'off';
    },
    get mirroring() {
      return controller?.snapshot().mirror ?? false;
    },
    get latencyMs() {
      const snap = controller?.snapshot();
      return snap && snap.frames > 0 ? { last: snap.rttMs.last, worst: snap.rttMs.max } : null;
    },
    get failure() {
      return failure;
    },
    get boardAfter() {
      return boardAfter;
    },
    get pulseWarning() {
      return controller?.snapshot().pulseWarning ?? null;
    },
    async start() {
      if (disposed) return;
      release();
      failure = null;
      stopAsked = false;
      asked = false;
      stopping = false;
      exit = undefined;
      boardAfter = 'untouched';
      try {
        controller = create(ports());
      } catch (error) {
        failure = located(error);
        emit();
        throw new Error(failure);
      }
      const started = controller;
      unlisten = started.subscribe(sync);
      pending = true;
      life.onAsk?.();
      try {
        await started.start();
      } catch (error) {
        failure = located(error);
        // a refusal is an answer; a grant that does not match was granted, and the exit that follows stops the program
        if (asked && !(error instanceof LinkError))
          boardAfter = messageOf(error).startsWith('plant: the board granted') ? 'stopped' : 'unknown';
        release();
        emit();
        ended(false);
        throw new Error(failure);
      }
      sync();
      if (failure !== null) {
        // an unsupported firmware: the entry was never sent
        release();
        emit();
        ended(false);
        throw new Error(failure);
      }
      // a person pressed Stop, or the window closed or the board went away, while the entry was pending: leave now, through
      // this start's own controller (a dispose already dropped the shared reference)
      if (disposed || stopAsked) {
        await stopQuietly(started);
        exit ??= started.snapshot().reason === 'CLOSED' ? 'CLOSED' : 'unconfirmed';
        if ((boardAfter as BoardAfter) !== 'paused') boardAfter = 'stopped';
        ended(true);
      }
      emit();
    },
    async stop() {
      if (controller?.snapshot().phase === 'entering') stopAsked = true;
      else await stopQuietly();
      emit();
    },
    async setMirroring(on) {
      await controller?.setMirror(on);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async dispose() {
      disposed = true;
      await stopQuietly();
      release();
      emit();
    },
  };
  return adapter;
}

const PLANT_BOARD_KEY = {
  other: 'plant.ioMode.boardOther',
  unknown: 'plant.ioMode.boardUnknown',
  silent: 'plant.ioMode.boardSilent',
} as const satisfies Record<BoardMapProblem, string>;

export interface BoardPlantIoDeps {
  /** The plant link port of the connected board, or none; read when a person confirms and when the offer is decided. */
  port(): PlantBoardPort | null;
  firmware(): FirmwareProtocol | null;
  /** Calls the listener when the link information changes; returns the unsubscribe function. */
  subscribe(listener: () => void): () => void;
  create?: typeof createPlantIoController;
  /** The wait between two frames; a test leaves the one of the link. */
  pace?: (ms: number) => Promise<void>;
}

const connected: BoardPlantIoDeps = {
  port: () => connectionManager.plantBoardPort(),
  firmware: () => connectionManager.linkInfo.firmware?.protocol ?? null,
  subscribe: (listener) => connectionManager.onLinkInfoUpdate(listener),
  pace: steadyPace,
};

export interface BoardPlantIoInput {
  /** The plant core and the plant map the session built, when a plant is loaded. */
  core?: PlantCore | undefined;
  map?: PlantMapV2 | undefined;
  ioMap: IoMap;
  /** No simulation session drives the core. */
  idle: boolean;
  /** The plant's tab is the one on screen. */
  visible: boolean;
  shortestPulseMs?: number | undefined;
  /** The plant as the panel loaded it, which the mode holds while it runs. */
  plant?: HeldPlant | undefined;
}

/**
 * Binds the adapter of the connected board to the shell while the offer exists, and says whether the action is offered. A mode that
 * runs is not the offer's any more (`boardFeed.ts`): this component may be built again while it runs.
 */
export function useBoardPlantIo(input: BoardPlantIoInput, deps: BoardPlantIoDeps = connected): { available: boolean; blocked?: string } {
  const { mode, connected: isConnected } = useCommandState();
  const session = useIDEStore((state) => state.projectSession);
  const feeding = useIsFeeding();
  const [, repaint] = useReducer((count: number) => count + 1, 0);
  useEffect(() => deps.subscribe(repaint), [deps]);
  const { core, map, ioMap, shortestPulseMs } = input;
  const boardState = useBoardProgram();
  const debugMap = useIDEStore((state) => state.debug.debugMap);
  const boardProblem = boardMapProblem(boardState, boardState.session, debugMap);
  const supported = deps.port()?.supported() ?? false;
  const loaded = mode === 'hardware' && isConnected && core !== undefined && map !== undefined;
  const ready = loaded && supported;
  const empty = ioMap.inputs.length + ioMap.outputs.length === 0;
  const available = ready && !empty && boardProblem === null && input.idle && input.visible && !feeding;
  /** Why the action is shown but disabled (LNK-012: the person is told). */
  let blocked: string | undefined;
  if (loaded && input.idle && input.visible) {
    if (!supported) {
      const support = plantIoSupport(deps.firmware());
      const reason = support.supported ? '' : currentLocale() === 'es' ? support.reason.es : support.reason.en;
      blocked = t('plant.ioMode.unsupported', { reason });
    } else if (boardProblem !== null) blocked = t(PLANT_BOARD_KEY[boardProblem]);
    else if (empty) blocked = t('plant.ioMode.noProgram');
  }

  useEffect(() => {
    publishCommandState({ plantFeedable: available });
    return () => publishCommandState({ plantFeedable: false });
  }, [available]);

  const { plant } = input;
  const held = useRef(plant);
  useEffect(() => {
    held.current = plant;
  });
  useEffect(() => {
    if (feeding || !ready || !core || !map) return;
    const ports = () => {
      const link = deps.port();
      if (!link) throw new Error(t('plant.ioMode.noPort'));
      const board = useBoardProgram.getState().session;
      if (!board || board.type !== 'serial') throw new BoardProgramMismatchError('unknown');
      refuseForceUnlessBoardHolds(board);
      return {
        link,
        core,
        map,
        ioMap,
        ...PLANT_IO_DEFAULTS,
        scanMs: plantScanMs(map, useIDEStore.getState().projectConfig?.tasks, useIDEStore.getState().controllerStatus),
        ...(shortestPulseMs === undefined ? {} : { shortestPulseMs }),
        firmware: deps.firmware,
        ...(deps.pace ? { pace: deps.pace } : {}),
      };
    };
    const adapter: PlantIoAdapter = createPlantIoAdapter(ports, deps.create, {
      onAsk: () => takeOverFeed(adapter, held.current),
      onEnd: (end) => feedEnded(adapter, end),
    });
    const unbind = bindIoModeLink(adapter);
    return () => {
      if (feeds(adapter)) return;
      unbind();
      void adapter.dispose();
    };
  }, [feeding, ready, core, map, ioMap, shortestPulseMs, session, deps]);

  return blocked === undefined ? { available } : { available, blocked };
}
