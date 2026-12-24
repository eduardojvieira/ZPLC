/**
 * "Feed the board from the plant" in the plant document (PLS-008): the action, its confirmation (LNK-008, UX-020), and, once the
 * mode runs, the mirroring switch (LNK-010), the stop and the warning of a pulse the link can miss (LNK-014). Only the confirmation
 * starts anything.
 */
import { useEffect, useId, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import { AlertDialog, Button, Checkbox, cx } from '../../ui';
import { useT } from '../../i18n';
import { announce } from '../../utils/announce';
import type { EntryFacts } from '../board/entryFacts';
import {
  ioModeEndingText,
  pulseValues,
  requestFeedBoard,
  setIoModeMirroring,
  startIoMode,
  stopIoMode,
  useIoModeStatus,
} from '../../store/ioModeStatus';

/** `blocked` is why the action is shown but disabled (a board that cannot be fed, no program): the person is told (LNK-012). */
export function PlantIoMode({
  boardConnected,
  blocked,
  facts = { onTerminals: [], network: false },
}: {
  boardConnected: boolean;
  blocked?: string;
  /** What of this program the plant does not take over, for the confirmation. */
  facts?: EntryFacts;
}) {
  const { t } = useT();
  const status = useIoModeStatus();
  const reasonId = useId();
  const active = status.state === 'starting' || status.state === 'running';
  const pulse = active && status.pulseWarning ? t('plantIo.warn.pulse', pulseValues(status.pulseWarning)) : undefined;
  // Said once in each run of the mode: the numbers move with every exchange and the text on screen follows them in silence.
  const told = useRef(false);
  useEffect(() => {
    if (!active) told.current = false;
    else if (pulse && !told.current) {
      told.current = true;
      announce(`${t('plantIo.warn.pulse.title')}. ${pulse}`);
    }
  }, [active, pulse, t]);
  const last = status.ending ?? (status.failure ? { exit: undefined, ...status, failure: status.failure, quiet: false } : null);
  const ending = !active && last ? { ...ioModeEndingText(last), quiet: last.quiet, stopped: last.exit === 'CLOSED' } : null;
  if (!boardConnected && !blocked && !active && !ending && !status.confirming) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {!active && boardConnected && (
        <Button variant="secondary" size="sm" data-command="plant.feedBoard" onClick={() => requestFeedBoard(true)}>
          {t('command.plant.feedBoard')}
        </Button>
      )}
      {!active && !boardConnected && blocked && (
        <>
          <Button variant="secondary" size="sm" data-command="plant.feedBoard" disabled aria-describedby={reasonId}>
            {t('command.plant.feedBoard')}
          </Button>
          <span id={reasonId} className="text-xs">
            {blocked}
          </span>
        </>
      )}
      {active && (
        <>
          <Checkbox
            label={t('plant.ioMode.mirror')}
            aria-label={t('plant.ioMode.mirror')} // the hint is its description, not part of its name
            hint={t('plant.ioMode.mirrorHint')}
            checked={status.mirroring}
            disabled={status.state !== 'running'}
            onChange={(event) => void setIoModeMirroring(event.target.checked)}
          />
          <Button variant="secondary" size="sm" data-plant-io-stop onClick={() => void stopIoMode()}>
            {t('plant.ioMode.stop')}
          </Button>
        </>
      )}
      {pulse && (
        <div role="note" className="flex basis-full gap-2 border-l-2 border-[var(--tone-warning-border)] px-2 text-xs">
          <TriangleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--tone-warning-fg)]" />
          <div className="max-w-prose">
            <p className="font-semibold">{t('plantIo.warn.pulse.title')}</p>
            <p>{pulse}</p>
            <p>{t('plantIo.warn.pulse.act')}</p>
          </div>
        </div>
      )}
      {ending && (
        <div
          {...(ending.quiet ? {} : { role: 'alert' })}
          data-plant-io-ending={ending.stopped ? 'stopped' : 'warning'}
          className={cx('flex basis-full gap-2 text-xs', !ending.stopped && 'border-l-2 border-[var(--tone-warning-border)] px-2')}
        >
          {!ending.stopped && <TriangleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--tone-warning-fg)]" />}
          <p className="max-w-prose">
            {ending.what} {ending.board}
          </p>
        </div>
      )}
      <AlertDialog
        open={status.confirming}
        title={t('plant.ioMode.dialog.title')}
        description={[
          facts.onTerminals.length > 0
            ? `${t('plantIo.confirm.bound')} ${t('plantIo.confirm.onTerminals', { names: facts.onTerminals.join(', ') })}`
            : t('plantIo.confirm.allBound'),
          t('plantIo.confirm.pins'),
          ...(facts.network ? [t('plantIo.confirm.network')] : []),
          t('plantIo.confirm.end'),
        ].map((text) => (
          <span key={text} className="mb-2 block last:mb-0">
            {text}{' '}
          </span>
        ))}
        actionLabel={t('plant.ioMode.confirm')}
        cancelLabel={t('plant.ioMode.cancel')}
        onAction={() => void startIoMode()}
        onCancel={() => requestFeedBoard(false)}
      />
    </div>
  );
}
