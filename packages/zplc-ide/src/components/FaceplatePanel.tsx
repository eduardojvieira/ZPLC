/**
 * The live I/O faceplate of the running program (LRN-017, IDE-024). The rows come from the debug map of the program that
 * is loaded, not from a list of names. A value is written with the typed write of `useDeclaredInputs` (`setDeclaredInput`)
 * and the runtime applies it at the start of the next scan; the value read back says when that happened, so a change is
 * pending until the runtime holds it and applied after. A force goes through the same force operation as the Watch table,
 * so "set" and "forced" mean here what they mean there.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { DebugController } from '../hooks/useDebugController';
import { useDeclaredInputs } from '../hooks/useDeclaredInputs';
import { useT } from '../i18n';
import { refusalText } from '../runtime/refusalText';
import type { DeclaredInput } from '../runtime/declaredInputs';
import { alsoHeldBy, forcesOn, type MemoryPoint } from '../runtime/sharedByte';
import type { WatchVariable } from '../runtime/debugAdapter';
import { faceplateUnavailable, latestWins, settleInputs } from '../runtime/faceplateState';
import { listIoMap } from '../runtime/ioMap';
import { useIDEStore } from '../store/useIDEStore';
import { useRegisteredPlantTransport } from '../store/useTransport';
import { announce } from '../utils/announce';
import { faceplateVmState } from './faceplateVmState';
import { confirmForce } from './physicalActions';
import { Faceplate, type FaceplateInputRow, type FaceplateOutputRow, type InputPhase } from './Faceplate';

/** The types a force carries: the Watch table's own (up to 32 bits). */
const FORCE_TYPES = new Set<string>(['BOOL', 'BYTE', 'INT', 'WORD', 'DINT', 'DWORD', 'REAL', 'TIME']);
const REFRESH_MS = 200;
/** How long "applied" stays beside an input before the row goes quiet again. */
const APPLIED_MS = 1500;

/** `plantFed`: the qualified paths of the inputs the running plant sets (PLS-007); a person sets one only after forcing it. */
export function FaceplatePanel({
  controller,
  plantFed,
}: {
  controller: DebugController | undefined;
  plantFed?: ReadonlySet<string> | undefined;
}) {
  const { t } = useT();
  const debugMap = useIDEStore((state) => state.debug.debugMap);
  const forcedValues = useIDEStore((state) => state.debug.forcedValues);
  /** The force of a point, and the forces on others that hold its bytes, as the Watch table reads them. */
  const forcesOf = (point: MemoryPoint) => forcesOn(point, forcedValues.values());
  const forceOf = (point: MemoryPoint) => forcesOf(point).own;
  const heldBy = (point: MemoryPoint): { heldBy?: string[] } => {
    const names = forcesOf(point).holders.map((entry) => entry.path);
    return names.length > 0 ? { heldBy: names } : {};
  };
  const ioMap = useMemo(() => listIoMap(debugMap), [debugMap]);
  const adapter = controller?.adapter ?? null;
  const connected = Boolean(adapter?.connected);
  const simulated = adapter !== null && adapter.type !== 'serial';
  const plant = useRegisteredPlantTransport();
  const vmState = faceplateVmState(controller?.vmState ?? 'disconnected', plant?.state);
  const supported = controller?.debugCapabilities?.features['simulation-inputs']?.status === 'supported';
  const { setDeclaredInput, readDeclaredInputs } = useDeclaredInputs(adapter);
  const [values, setValues] = useState<ReadonlyMap<string, boolean | number>>(new Map());
  const [phases, setPhases] = useState<ReadonlyMap<string, InputPhase>>(new Map());
  const [message, setMessage] = useState<string | undefined>();
  const pending = useRef(new Map<string, boolean | number>());
  const senders = useRef(new Map<string, (value: boolean | number) => Promise<void>>());
  const types = useMemo(() => new Map(ioMap.inputs.map((input) => [input.path, input.type])), [ioMap]);

  const setPhase = useCallback((path: string, phase: InputPhase) => {
    setPhases((current) => {
      const next = new Map(current);
      if (phase === 'idle') next.delete(path);
      else next.set(path, phase);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!connected || !simulated || (ioMap.inputs.length === 0 && ioMap.outputs.length === 0)) return undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      try {
        const read = await readDeclaredInputs([...ioMap.inputs, ...ioMap.outputs]);
        if (!cancelled) {
          setValues(read);
          const settled = settleInputs(pending.current, read, types);
          pending.current = settled.pending;
          for (const path of settled.applied) {
            setPhase(path, 'applied');
            const held = read.get(path);
            announce(
              t('faceplate.announceApplied', { name: path, value: typeof held === 'boolean' ? (held ? 'TRUE' : 'FALSE') : String(held) }),
            );
            setTimeout(() => {
              if (!pending.current.has(path)) setPhase(path, 'idle');
            }, APPLIED_MS);
          }
        }
      } catch {
        /* the next refresh asks again; a lost connection ends this effect */
      }
      if (!cancelled)
        timer = setTimeout(() => {
          void refresh();
        }, REFRESH_MS);
    };
    void refresh();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      // A program that is replaced or a simulation that ends leaves nothing pending.
      pending.current = new Map();
      setPhases(new Map());
    };
  }, [connected, simulated, readDeclaredInputs, ioMap, types, setPhase, t]);

  const why = faceplateUnavailable({ hasMap: Boolean(debugMap), connected, simulated, vmState, supported });
  const unavailable = why === null ? undefined : t(`faceplate.${why}` as const);

  const inputRows: FaceplateInputRow[] = ioMap.inputs.map((input) => ({
    input,
    value: connected && simulated ? (values.get(input.path) ?? null) : null,
    phase: phases.get(input.path) ?? 'idle',
    forced: forceOf(input)?.state === 'forced',
    ...heldBy(input),
    forceable: FORCE_TYPES.has(input.type),
    plantFed: plantFed?.has(input.path) === true,
  }));
  const outputRows: FaceplateOutputRow[] = ioMap.outputs.map((output) => ({
    output,
    value: connected && simulated ? (values.get(output.path) ?? null) : null,
    forced: forceOf(output)?.state === 'forced',
    ...heldBy(output),
  }));

  /** `value` null releases the force. A bit that shares its byte goes with its bit: the controller keeps the rest of the byte. */
  const forceAt = async (input: DeclaredInput, value: boolean | number | null) => {
    if (!controller) return;
    const type = input.type as WatchVariable['type'];
    await controller.toggleForceValue(input.path, input.address, value, type, value !== null, undefined, input.bitOffset);
  };

  const run = async (action: () => Promise<void>) => {
    setMessage(undefined);
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? refusalText(error, t) : t('faceplate.failed'));
    }
  };

  /** One change at a time per input, and of those that arrive meanwhile only the last (a slider dragged across its range). */
  const sendFor = (input: DeclaredInput) => {
    let send = senders.current.get(input.path);
    if (!send) {
      send = latestWins(async (value) => {
        await setDeclaredInput(input, value);
      });
      senders.current.set(input.path, send);
    }
    return send;
  };

  const set = (input: DeclaredInput, value: boolean | number) => {
    void run(async () => {
      if (!controller) return;
      if (forceOf(input)?.state === 'forced') {
        await forceAt(input, value);
        return;
      }
      if (plantFed?.has(input.path)) return;
      pending.current.set(input.path, value);
      setPhase(input.path, 'pending');
      try {
        await sendFor(input)(value);
      } catch (error) {
        pending.current.delete(input.path);
        setPhase(input.path, 'idle');
        throw error;
      }
    });
  };

  return (
    <Faceplate
      inputs={inputRows}
      outputs={outputRows}
      unavailable={unavailable}
      message={message}
      onSet={set}
      onHold={(input, down) => set(input, down)}
      onForce={(input, force) => {
        void run(async () => {
          const present = values.get(input.path);
          if (!force) await forceAt(input, null);
          else if (present !== undefined) {
            const alsoHeld = alsoHeldBy(input, debugMap, forcedValues.values());
            if (await confirmForce(input.path, present, { mode: 'simulate', alsoHeld })) await forceAt(input, present);
          }
        });
      }}
    />
  );
}
