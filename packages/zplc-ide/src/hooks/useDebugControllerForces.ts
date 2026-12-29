/**
 * Value writes and forces of the debug controller, and the refresh of the forces a device reports (IDE-014: split out of
 * useDebugController.ts).
 */

import { useEffect, useCallback, useRef, type RefObject } from 'react';
import { useIDEStore } from '../store/useIDEStore';
import type { IDebugAdapter, VMState, WatchVariable, WatchForceEntry, WatchForceState } from '../runtime/debugAdapter';
import { WATCH_FORCE_STATE, bytesToHex, getTypeSize, valueToBytes } from '../runtime/debugAdapter';
import {
  WriteNotSentError,
  byteWithBit,
  changeByte,
  forcesOfListed,
  refuseHeld,
  refuseOverlap,
  samePoint,
  withBit,
} from '../runtime/sharedByte';
import { stillHeldText } from '../runtime/forceText';
import { isBoardForceTag, useNotifications } from '../store/notifications';
import { t } from '../i18n';
import type { DebugMap } from '../compiler';
import { confirmedByBoard } from './boardCommand';
import { isCurrentSerialAdapter, shouldMarkForceCommandFailureUnconfirmed } from './forceReconciliation';
import { BoardProgramMismatchError, refuseForceUnlessBoardHolds } from './boardForceGuard';
import { useBoardProgram, type BoardProgramState } from '../store/boardProgram';

const forceEntries = (): WatchForceEntry[] => [...useIDEStore.getState().debug.forcedValues.values()];

/** A variable forced again is no longer one of the released forces in either notice of the board. */
function removeReleasedName(path: string): void {
  const notices = useNotifications
    .getState()
    .items.filter((item) => item.kind === 'force' && isBoardForceTag(item.tag) && item.names?.includes(path));
  for (const notice of notices) {
    const tag = notice.tag;
    if (tag !== 'board-release' && tag !== 'board-not-held') continue;
    const names = (notice.names ?? []).filter((name) => name !== path);
    if (names.length === 0) {
      useNotifications.getState().dismiss(notice.id);
      continue;
    }
    const [titleKey, detailKey] =
      tag === 'board-not-held'
        ? (['forceBoard.notHeldTitle', 'forceBoard.notHeldDetail'] as const)
        : (['forceBoard.releasedTitle', 'forceBoard.releasedDetail'] as const);
    useNotifications.getState().report({
      kind: 'force',
      status: 'warning',
      title: t(titleKey),
      detail: t(detailKey, { names: names.join(', ') }),
      details: notice.details,
      tag,
      names,
    });
  }
}

export function useDebugControllerForces({
  adapter,
  adapterRef,
  vmState,
  forcesUnconfirmed,
  watchVariables,
  debugMap,
  forcesEpoch,
  lastCommandForcesEpochRef,
  commandActiveForcesRef,
}: {
  adapter: IDebugAdapter | null;
  adapterRef: RefObject<IDebugAdapter | null>;
  vmState: VMState;
  forcesUnconfirmed: boolean;
  watchVariables: string[];
  debugMap: DebugMap | null;
  /** Counts the `onForcesMayHaveChanged` of the adapter: after each the list is read again. */
  forcesEpoch: number;
  /** The event epoch of a Stop, Reset or deploy of the controller: its empty list is not a release by the board. */
  lastCommandForcesEpochRef?: RefObject<number> | undefined;
  /** How many Stop, Reset or deploy commands are in flight in the controller. */
  commandActiveForcesRef?: RefObject<number> | undefined;
}) {
  const setForcedValue = useIDEStore((state) => state.setForcedValue);
  const clearForcedValue = useIDEStore((state) => state.clearForcedValue);
  const clearForcedValues = useIDEStore((state) => state.clearForcedValues);
  const markForcedValuesUnconfirmed = useIDEStore((state) => state.markForcedValuesUnconfirmed);
  const setSession = useBoardProgram((state: BoardProgramState) => state.setSession);
  useEffect(() => {
    setSession(adapter);
  }, [adapter, setSession]);

  const setValue = useCallback(
    async (address: number, value: number | boolean | string, type: WatchVariable['type'], maxLength?: number, bitOffset?: number) => {
      const currentAdapter = adapterRef.current;
      if (!currentAdapter) return;
      if (currentAdapter.type === 'serial') {
        throw new Error('Direct value edits are simulation-only. Use Force for a board.');
      }
      if (forcesUnconfirmed) {
        throw new Error('Force state unconfirmed. Reconnect and verify before operating.');
      }
      refuseHeld({ address, size: getTypeSize(type, maxLength), bitOffset }, forceEntries());
      if (bitOffset === undefined) {
        const bytes = valueToBytes(value, type, maxLength);
        await currentAdapter.setValue(address, bytes);
      } else {
        await changeByte(
          currentAdapter,
          address,
          (byte) => Uint8Array.of(withBit(byte, bitOffset, Boolean(value))),
          (bytes) => currentAdapter.setValue(address, bytes),
        );
      }
    },
    [adapterRef, forcesUnconfirmed],
  );

  /** One change of the forces at a time: two bits of a byte that are forced together must each see what the other sent. */
  const line = useRef<{ adapter: IDebugAdapter | null; last: Promise<void> }>({ adapter: null, last: Promise.resolve() });
  /** Addresses whose release the person asked for: the list of the board no longer holding them is no news. */
  const releasesRequested = useRef(new Set<number>());
  /** A release seen while a command is in flight and the program runs: told when the command did not stop it. */
  const pendingRelease = useRef<WatchForceEntry[]>([]);
  /** The rows that were held before this connection: if this board lacks them, it did not release them. */
  const beforeConnection = useRef(new Set<string>());
  const vmStateRef = useRef(vmState);
  useEffect(() => {
    vmStateRef.current = vmState;
  }, [vmState]);
  useEffect(() => {
    pendingRelease.current = [];
    beforeConnection.current = new Set(forceEntries().map((entry) => entry.path));
  }, [adapter]);
  const inTurn = useCallback(async (currentAdapter: IDebugAdapter, change: () => Promise<void>): Promise<void> => {
    const before = line.current.adapter === currentAdapter ? line.current.last : Promise.resolve();
    const mine = before.then(change);
    line.current = { adapter: currentAdapter, last: mine.catch(() => undefined) };
    return mine;
  }, []);

  const buildForceEntry = useCallback(
    (
      path: string,
      address: number,
      type: WatchVariable['type'],
      bytes: Uint8Array,
      maxLength: number | undefined,
      state: WatchForceState,
      bitOffset: number | undefined,
    ): WatchForceEntry => ({
      path,
      address,
      size: bytes.length,
      type,
      bytesHex: bytesToHex(bytes),
      maxLength,
      ...(bitOffset === undefined ? {} : { bitOffset }),
      state,
    }),
    [],
  );

  const toggleForceValue = useCallback(
    async (
      path: string,
      address: number,
      value: number | boolean | string | null,
      type: WatchVariable['type'],
      force: boolean,
      maxLength?: number,
      bitOffset?: number,
    ) => {
      if (forcesUnconfirmed) {
        throw new Error('Force state unconfirmed. Reconnect and verify before operating.');
      }
      const currentAdapter = adapterRef.current;
      if (!currentAdapter) return;
      if (force && value === null) {
        throw new Error('A value that has not been read cannot be forced.');
      }
      if (force) refuseForceUnlessBoardHolds(currentAdapter);

      await inTurn(currentAdapter, async () => {
        const point = { address, size: getTypeSize(type, maxLength), bitOffset };
        // What it said of the forces before this change; a release by the board stays until the person closes it.
        {
          const { items, dismiss } = useNotifications.getState();
          for (const item of items) if (item.kind === 'force' && !isBoardForceTag(item.tag)) dismiss(item.id);
        }
        try {
          if (force) {
            refuseOverlap(point, forceEntries());
            let bytes: Uint8Array;
            if (bitOffset === undefined) bytes = valueToBytes(value as number | boolean | string, type, maxLength);
            else {
              // The byte that is forced already is the one that was sent, not the one a board publishes a scan later.
              const sent = forceEntries().find((entry) => entry.address === address);
              const memory = sent ? { peek: async () => Uint8Array.of(Number.parseInt(sent.bytesHex, 16)) } : currentAdapter;
              bytes = await byteWithBit(memory, { address, bitOffset }, Boolean(value));
              if (adapterRef.current !== currentAdapter) throw new WriteNotSentError('unreadable');
            }
            // The person may have taken a minute in the question, and a build or a deploy may have come in between.
            refuseForceUnlessBoardHolds(currentAdapter);
            await currentAdapter.forceValue(address, bytes);
            releasesRequested.current.delete(address);
            beforeConnection.current.delete(path);
            setForcedValue(buildForceEntry(path, address, type, bytes, maxLength, WATCH_FORCE_STATE.FORCED, bitOffset));
            removeReleasedName(path);
            return;
          }

          // Another bit of the byte is forced too: releasing the byte would let go of it, so this bit is held with it from now on.
          const others = forceEntries().filter((entry) => entry.address === address && !samePoint(entry, point));
          if (others.length === 0) {
            releasesRequested.current.add(address);
            try {
              await confirmedByBoard('release', currentAdapter, () => currentAdapter.clearForcedValue(address));
            } catch (error) {
              releasesRequested.current.delete(address);
              throw error;
            }
          } else {
            const detail = stillHeldText(
              path,
              others.map((entry) => entry.path),
            );
            const title = t('forceByte.releasedTitle', { name: path });
            useNotifications.getState().report({ kind: 'force', status: 'warning', title, detail, details: 'watch' });
          }
          clearForcedValue(path);
          // A release lifts every spelling of the path that names this variable.
          for (const entry of forceEntries()) if (samePoint(entry, point)) clearForcedValue(entry.path);
        } catch (error) {
          if (
            !(error instanceof WriteNotSentError) &&
            !(error instanceof BoardProgramMismatchError) &&
            shouldMarkForceCommandFailureUnconfirmed(adapterRef.current, currentAdapter)
          ) {
            markForcedValuesUnconfirmed();
          }
          throw error;
        }
      });
    },
    [adapterRef, buildForceEntry, clearForcedValue, forcesUnconfirmed, inTurn, markForcedValuesUnconfirmed, setForcedValue],
  );

  const clearAllForcedValues = useCallback(async () => {
    const currentAdapter = adapterRef.current;
    if (!currentAdapter) return;
    const isHardware = currentAdapter.type === 'serial';
    const addresses = forceEntries().map((entry) => entry.address);
    for (const address of addresses) releasesRequested.current.add(address);
    try {
      await confirmedByBoard('release', currentAdapter, () => inTurn(currentAdapter, () => currentAdapter.clearAllForcedValues()));
      if (isHardware && isCurrentSerialAdapter(adapterRef.current, currentAdapter) && currentAdapter.connected) {
        clearForcedValues();
      } else if (!useIDEStore.getState().debug.forcesUnconfirmed) {
        clearForcedValues();
      }
    } catch (error) {
      for (const address of addresses) releasesRequested.current.delete(address);
      if (isHardware && !(error instanceof WriteNotSentError) && isCurrentSerialAdapter(adapterRef.current, currentAdapter)) {
        markForcedValuesUnconfirmed();
      }
      throw error;
    }
  }, [adapterRef, clearForcedValues, inTurn, markForcedValuesUnconfirmed]);

  const anyForce = useIDEStore((state) => state.debug.forcedValues.size > 0);
  useEffect(() => {
    if (anyForce) return;
    // The notice of a force the board released stays until the person closes it or a new change of the forces starts.
    const { items, dismiss } = useNotifications.getState();
    for (const item of items) if (item.kind === 'force' && !isBoardForceTag(item.tag)) dismiss(item.id);
  }, [anyForce]);

  // Stop, Reset, a load and a fault empty the force table of the runtime (R4-11). A fault shows as a change of state; a request does not
  // always (Reset of a stopped program), so `forcesEpoch` counts those that the adapter made, whoever asked for them.
  useEffect(() => {
    const currentAdapter = adapterRef.current;
    if (!currentAdapter?.connected || currentAdapter.type === 'serial') return;
    void currentAdapter
      .listForcedValues()
      .then((held) => {
        if (adapterRef.current !== currentAdapter) return;
        for (const { path, address } of useIDEStore.getState().debug.forcedValues.values())
          if (!held.some((entry) => entry.address === address)) clearForcedValue(path);
      })
      .catch((error) => console.warn('[DebugController] failed to refresh forced values:', error));
  }, [adapter, adapterRef, clearForcedValue, forcesEpoch, vmState]);

  useEffect(() => {
    const currentAdapter = adapterRef.current;
    if (!currentAdapter || currentAdapter.type !== 'serial') {
      return;
    }
    let cancelled = false;
    const pageHidden = () => typeof document !== 'undefined' && document.hidden;
    const read = () =>
      void currentAdapter
        .listForcedValues()
        .then((entries) => {
          if (cancelled || !isCurrentSerialAdapter(adapterRef.current, currentAdapter) || !currentAdapter.connected) {
            return;
          }
          const known = forceEntries().filter(
            (entry) => entry.state === WATCH_FORCE_STATE.FORCED || entry.state === WATCH_FORCE_STATE.UNCONFIRMED,
          );
          const knownStates: string[] = [currentAdapter.state, vmStateRef.current].filter(Boolean);
          const active = knownStates.length > 0 && knownStates.every((each) => each === 'running' || each === 'paused');
          const fromCommand = (lastCommandForcesEpochRef?.current ?? -1) >= forcesEpoch;
          const commandRunning = (commandActiveForcesRef?.current ?? 0) > 0;
          for (const listed of entries)
            for (const old of known) if (old.address === listed.address) beforeConnection.current.delete(old.path);
          const missing = known.filter((entry) => {
            if (entries.some((listed) => listed.address === entry.address)) {
              releasesRequested.current.delete(entry.address);
              return false;
            }
            if (releasesRequested.current.has(entry.address)) {
              releasesRequested.current.delete(entry.address);
              return false;
            }
            return active;
          });
          if (!active) {
            pendingRelease.current = [];
          } else if (fromCommand && commandRunning) {
            if (missing.length > 0) pendingRelease.current = [...pendingRelease.current, ...missing];
          } else {
            const still = pendingRelease.current.filter((pending) => !entries.some((listed) => listed.address === pending.address));
            pendingRelease.current = [];
            const told = [...still, ...missing];
            if (told.length > 0) {
              const before = told.filter((entry) => beforeConnection.current.has(entry.path));
              const released = told.filter((entry) => !beforeConnection.current.has(entry.path));
              for (const entry of told) beforeConnection.current.delete(entry.path);
              for (const [group, tag, titleKey, detailKey] of [
                [before, 'board-not-held', 'forceBoard.notHeldTitle', 'forceBoard.notHeldDetail'],
                [released, 'board-release', 'forceBoard.releasedTitle', 'forceBoard.releasedDetail'],
              ] as const) {
                if (group.length === 0) continue;
                const previous = useNotifications.getState().items.find((item) => item.kind === 'force' && item.tag === tag);
                const names = [...new Set([...(previous?.names ?? []), ...group.map((entry) => entry.path)])];
                useNotifications.getState().report({
                  kind: 'force',
                  status: 'warning',
                  title: t(titleKey),
                  detail: t(detailKey, { names: names.join(', ') }),
                  details: 'watch',
                  tag,
                  names,
                });
              }
            }
          }
          clearForcedValues();
          for (const entry of entries)
            for (const force of forcesOfListed(entry, known, debugMap, watchVariables))
              setForcedValue({ ...force, state: WATCH_FORCE_STATE.FORCED });
        })
        .catch((err) => {
          if (cancelled || !isCurrentSerialAdapter(adapterRef.current, currentAdapter)) {
            return;
          }
          console.warn('[DebugController] failed to refresh forced values:', err);
          markForcedValuesUnconfirmed();
        });
    if (typeof document !== 'undefined' && pageHidden()) {
      const onVisible = () => {
        if (pageHidden()) return;
        document.removeEventListener('visibilitychange', onVisible);
        read();
      };
      document.addEventListener('visibilitychange', onVisible);
      return () => {
        cancelled = true;
        document.removeEventListener('visibilitychange', onVisible);
      };
    }
    read();
    return () => {
      cancelled = true;
    };
  }, [
    adapter,
    adapterRef,
    clearForcedValues,
    commandActiveForcesRef,
    debugMap,
    forcesEpoch,
    lastCommandForcesEpochRef,
    markForcedValuesUnconfirmed,
    setForcedValue,
    vmState,
    watchVariables,
  ]);

  return { setValue, toggleForceValue, clearAllForcedValues };
}
