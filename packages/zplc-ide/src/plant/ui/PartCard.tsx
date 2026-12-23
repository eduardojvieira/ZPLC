/**
 * The card of a device in the 3D view (PL-21), drawn beside it: what it is in a real plant and, for each signal, its variable, its
 * address, its direction and its value now. It reads the plant itself at the pace of the panel's text, so a scan redraws the card and
 * not the canvas. The pointer goes through it: an orbit that crosses it goes on.
 */
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useT } from '../../i18n';
import { signalTone } from '../../theme/signalTone';
import { SignalValue } from '../../ui';
import type { ScenePart } from '../contracts';
import { besideDevice, valueOf, whereOf, type Box, type Card } from './deviceCard';
import { UI_TICK_MS } from './usePlantSession';

/** With more signals than this the card leaves out what each one means, or it would hide the scene. */
const MEANINGS = 4;

export function PartCard(props: {
  part: ScenePart;
  /** The view that is marked: a part may be drawn as several. */
  shown: string;
  read: (part: ScenePart) => Card;
  /** Where the device is on the view, as fractions of it. */
  boxOf: () => Box | null;
}) {
  const { part, shown, read, boxOf } = props;
  const { t } = useT();
  const element = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState({ left: 0, top: 0 });
  const tick = useSyncExternalStore(
    (notify) => {
      const timer = setInterval(notify, UI_TICK_MS);
      return () => clearInterval(timer);
    },
    () => Math.floor(Date.now() / UI_TICK_MS),
  );
  // The view turns and the device moves while the card is open.
  useLayoutEffect(() => {
    const card = element.current;
    const view = card?.parentElement;
    const box = boxOf();
    if (!card || !view || !box) return;
    const [w, h] = [view.clientWidth, view.clientHeight];
    const next = besideDevice(
      [box[0] * w, box[1] * h, box[2] * w, box[3] * h],
      { width: card.offsetWidth, height: card.offsetHeight },
      { width: w, height: h },
    );
    setAt((was) => (was.left === next.left && was.top === next.top ? was : next));
  }, [boxOf, shown, tick]);
  const card = read(part);
  return (
    <div
      ref={element}
      data-plant-part-label={shown}
      className={
        'pointer-events-none absolute w-80 max-w-full rounded border border-[var(--border-color)] bg-[var(--color-surface-900)] p-3 ' +
        'text-sm text-[var(--text-primary)] shadow-[var(--elevation-overlay)]'
      }
      style={at}
    >
      <p>
        <strong className="font-mono">{card.name}</strong> <span className="text-[var(--text-secondary)]">{card.kind}</span>
      </p>
      {card.plant && <p className="mt-1">{card.plant}</p>}
      {card.signals.length === 0 && <p className="mt-2 text-[var(--text-secondary)]">{t('plant.card.noSignals')}</p>}
      {card.signals.map((signal) => (
        <div key={signal.name} data-plant-card-signal={signal.name} className="mt-2 border-t border-[var(--border-color)] pt-2">
          <p className="flex items-baseline justify-between gap-2">
            <span>
              <span className="font-mono">{signal.name}</span>{' '}
              <span className="text-[var(--text-secondary)]">{t(`plant.card.${signal.direction}`)}</span>
            </span>
            <SignalValue tone={signalTone({ forced: false, type: signal.type, value: signal.value })}>{valueOf(signal, t)}</SignalValue>
          </p>
          <p className="break-words font-mono text-xs text-[var(--text-secondary)]">{whereOf(signal, t)}</p>
          {card.signals.length <= MEANINGS && signal.meaning && <p className="mt-1">{signal.meaning}</p>}
        </div>
      ))}
    </div>
  );
}
