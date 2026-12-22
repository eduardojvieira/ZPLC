/**
 * "Feed the board from the plant" in the plant document (PLS-008): the action, its confirmation (LNK-008, UX-020), and, once the
 * mode runs, the mirroring switch (LNK-010), the stop and the warning of a pulse the link can miss (LNK-014). Only the confirmation
 * starts anything.
 */
import { useEffect, useId, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import { AlertDialog, Button, Checkbox } from '../../ui';
import { useT } from '../../i18n';
import { announce } from '../../utils/announce';
import {
  pulseValues,
  requestFeedBoard,
  setIoModeMirroring,
  startIoMode,
  stopIoMode,
  useIoModeStatus,
  type BoardAfter,
} from '../../store/ioModeStatus';

const BOARD_AFTER = {
  untouched: 'plant.ioMode.failedStaysBoard',
  stopped: 'plant.ioMode.failedStoppedBoard',
  unknown: 'plant.ioMode.failedUnknownBoard',
} as const satisfies Record<BoardAfter, string>;

/** `blocked` is why the action is shown but disabled (a board that cannot be fed, no program): the person is told (LNK-012). */
export function PlantIoMode({ boardConnected, blocked }: { boardConnected: boolean; blocked?: string }) {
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
  if (!boardConnected && !blocked && !active && !status.failure && !status.confirming) return null;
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
            checked={status.mirroring}
            disabled={status.state !== 'running'}
            onChange={(event) => void setIoModeMirroring(event.target.checked)}
          />
          <Button variant="secondary" size="sm" onClick={() => void stopIoMode()}>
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
      {status.failure && !active && (
        <div role="alert" className="text-xs">
          {t('plant.ioMode.failed', { reason: status.failure.replace(/\.$/, '') })} {t(BOARD_AFTER[status.boardAfter])}
        </div>
      )}
      <AlertDialog
        open={status.confirming}
        title={t('plant.ioMode.dialog.title')}
        description={t('plant.ioMode.dialog.description')}
        actionLabel={t('plant.ioMode.confirm')}
        cancelLabel={t('plant.ioMode.cancel')}
        onAction={() => void startIoMode()}
        onCancel={() => requestFeedBoard(false)}
      />
    </div>
  );
}
