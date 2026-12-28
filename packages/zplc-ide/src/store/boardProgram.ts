/**
 * What ZPLC knows of the program a connected board holds (FLW-003): a build made here and deployed in this connection, or what the
 * board itself said of the program. Both the command bar and the force check of the Watch table read this one place, so a force by
 * name can never land on another variable because the board runs another build.
 */
import { create } from 'zustand';
import type { DebugMap } from '../compiler';
import type { IDebugAdapter } from '../runtime/debugAdapter';

/** What a board holds against the current build. `untold`: it cannot be known which program it holds. */
export type HeldProgram = 'current' | 'other' | 'none' | 'untold';

export interface BoardProgramState {
  /** Counts the successful builds: a deploy or an answer of the board is for the build of its time. */
  buildEpoch: number;
  build: { compilerRunId: number; debugMap: DebugMap } | null;
  /** The adapter of the current debug session, so a panel without the adapter reads the same knowledge. */
  session: IDebugAdapter | null;
  deployed: { adapter: IDebugAdapter; epoch: number; debugMap: DebugMap | null } | null;
  told: {
    adapter: IDebugAdapter;
    epoch: number;
    compilerRunId: number;
    debugMap: DebugMap;
    held: HeldProgram;
    /** The board answered neither its program nor a refusal: its firmware does not say which program it holds. */
    silent: boolean;
  } | null;
  /** A successful build: nothing deployed or said before it holds for the new build. */
  recordBuild: (build: { compilerRunId: number; debugMap: DebugMap }) => void;
  /** A deploy begins or fails for `adapter`: what ZPLC knew of it is no longer current. `null` clears every adapter. */
  forgetBoard: (adapter: IDebugAdapter | null) => void;
  /** Starts a deploy for the build of now; only a matching finish may record it. */
  beginDeploy: (adapter: IDebugAdapter) => { token: number; epoch: number };
  finishDeploy: (deploy: { token: number; epoch: number }, adapter: IDebugAdapter, debugMap: DebugMap | null) => void;
  /** What the board answered when asked which program it holds, for `adapter`. */
  recordHeld: (adapter: IDebugAdapter, compilerRunId: number, debugMap: DebugMap, held: HeldProgram, silent?: boolean) => void;
  setSession: (adapter: IDebugAdapter | null) => void;
}

let deploySeq = 0;

export const useBoardProgram = create<BoardProgramState>((set) => ({
  buildEpoch: 0,
  build: null,
  session: null,
  deployed: null,
  told: null,
  recordBuild: (build) =>
    set((state) => ({
      buildEpoch: state.buildEpoch + 1,
      build,
      deployed: null,
      told: null,
    })),
  forgetBoard: (adapter) =>
    set((state) => ({
      deployed: adapter === null || state.deployed?.adapter === adapter ? null : state.deployed,
      told: adapter === null || state.told?.adapter === adapter ? null : state.told,
    })),
  beginDeploy: (adapter) => {
    deploySeq += 1;
    const token = deploySeq;
    let epoch = 0;
    set((state) => {
      epoch = state.buildEpoch;
      return {
        deployed: state.deployed?.adapter === adapter ? null : state.deployed,
        told: state.told?.adapter === adapter ? null : state.told,
      };
    });
    return { token, epoch };
  },
  finishDeploy: (deploy, adapter, debugMap) =>
    set((state) => {
      if (deploy.token !== deploySeq || deploy.epoch !== state.buildEpoch) return state;
      return { deployed: { adapter, epoch: state.buildEpoch, debugMap } };
    }),
  recordHeld: (adapter, compilerRunId, debugMap, held, silent = false) =>
    set((state) => ({
      told: { adapter, epoch: state.buildEpoch, compilerRunId, debugMap, held, silent },
      deployed:
        (held === 'other' || held === 'none') && state.deployed?.adapter === adapter ? null : state.deployed,
    })),
  setSession: (adapter) => set((state) => (state.session === adapter ? state : { session: adapter })),
}));

/** Whether two debug maps describe the same build: the same object, or the same build id when the compiler wrote one. */
function sameDebugMap(left: DebugMap | null, right: DebugMap | null): boolean {
  if (left === right) return true;
  return Boolean(left?.buildId && left.buildId === right?.buildId);
}

/**
 * Whether a board is known to hold the build that `debugMap` belongs to (S2): it was deployed in this connection and nothing was
 * built or deployed since, or the board said that its program is that one. `untold` is not known, and is refused too.
 */
export function boardMapHeld(state: BoardProgramState, adapter: IDebugAdapter | null, debugMap: DebugMap | null): boolean {
  if (!adapter || adapter.type !== 'serial' || debugMap === null) return false;
  const deployed = state.deployed;
  if (deployed?.adapter === adapter && deployed.epoch === state.buildEpoch && sameDebugMap(deployed.debugMap, debugMap)) return true;
  const told = state.told;
  return (
    told?.adapter === adapter &&
    told.epoch === state.buildEpoch &&
    told.held === 'current' &&
    sameDebugMap(told.debugMap, debugMap)
  );
}

export type BoardMapProblem = 'other' | 'unknown' | 'silent';

/** Why a board cannot be known to hold the build of `debugMap`: another program, no answer yet, or firmware that never says. */
export function boardMapProblem(
  state: BoardProgramState,
  adapter: IDebugAdapter | null,
  debugMap: DebugMap | null,
): BoardMapProblem | null {
  if (!adapter || adapter.type !== 'serial' || debugMap === null) return 'unknown';
  if (boardMapHeld(state, adapter, debugMap)) return null;
  const told = state.told;
  if (
    told?.adapter === adapter &&
    told.epoch === state.buildEpoch &&
    sameDebugMap(told.debugMap, debugMap)
  ) {
    if (told.held === 'other' || told.held === 'none') return 'other';
    if (told.held === 'untold') return told.silent ? 'silent' : 'unknown';
  }
  return 'unknown';
}

export interface BoardProgramView {
  held: HeldProgram;
  deployedHere: boolean;
  /** The board holds the current build, or was deployed with it in this connection. */
  programLoaded: boolean;
  mapHeld: boolean;
  buildCurrent: boolean;
}

/** What the command bar and the force check read of the board and the current build. */
export function boardProgramView(
  state: BoardProgramState,
  adapter: IDebugAdapter | null,
  snapshot: { compilerRunId: number; debugMap: DebugMap | null },
): BoardProgramView {
  const isBoard = adapter?.type === 'serial';
  const buildCurrent = state.build !== null && state.build.compilerRunId === snapshot.compilerRunId;
  const deployedHere =
    isBoard === true &&
    state.deployed?.adapter === adapter &&
    state.deployed.epoch === state.buildEpoch;
  const told = state.told;
  const held: HeldProgram =
    isBoard === true &&
    buildCurrent &&
    told?.adapter === adapter &&
    told.epoch === state.buildEpoch &&
    told.compilerRunId === snapshot.compilerRunId
      ? told.held
      : 'untold';
  return {
    held,
    deployedHere,
    programLoaded: deployedHere || held === 'current',
    mapHeld: isBoard === true ? boardMapHeld(state, adapter, snapshot.debugMap) : true,
    buildCurrent,
  };
}
