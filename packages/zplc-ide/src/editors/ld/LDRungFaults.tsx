/** What of a rung would be read wrong in its drawing, over it: a rung of a file of before is never shown as if it were right (R4-03). */

import { useMemo } from 'react';
import { rungFaults, type LDRung } from '../../models/ld';
import { useT } from '../../i18n';
import { Button } from '../../ui';

interface Props {
  rung: LDRung;
  /** Puts the paths of the rung in order, so that no wire crosses another. Absent when the diagram is not edited. */
  onArrange?: () => void;
}

export function LDRungFaults({ rung, onArrange }: Props) {
  const { t } = useT();
  const faults = useMemo(() => rungFaults(rung), [rung]);
  if (faults.length === 0) return null;
  const cells = (kind: 'off' | 'short') =>
    faults.flatMap((fault) => (fault.kind === kind ? [t('ld.fault.cell', { row: fault.row + 1, col: fault.col + 1 })] : [])).join('; ');
  const [off, short] = [cells('off'), cells('short')];
  return (
    <div
      role="note"
      data-ld-rung-faults={[...new Set(faults.map(({ kind }) => kind))].join(' ')}
      className={
        'mb-1 space-y-1 rounded border bg-[var(--color-surface-800)] px-3 py-2 text-xs text-[var(--color-surface-100)] ' +
        (off ? 'border-[var(--color-accent-red)]' : 'border-[var(--color-accent-yellow)]')
      }
    >
      {off && <p>{t('ld.fault.off', { rung: rung.number, cells: off })}</p>}
      {short && <p>{t('ld.fault.short', { rung: rung.number, cells: short })}</p>}
      {faults.some(({ kind }) => kind === 'crossed') && (
        <p>
          {t('ld.fault.crossed', { rung: rung.number })}
          {onArrange && (
            <Button variant="bare" type="button" className="ml-2 underline" onClick={onArrange}>
              {t('ld.fault.arrange')}
            </Button>
          )}
        </p>
      )}
    </div>
  );
}
