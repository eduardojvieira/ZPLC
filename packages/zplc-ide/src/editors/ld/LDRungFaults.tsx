/** What of a rung would be read wrong in its drawing, over it: a rung of a file of before is never shown as if it were right (R4-03). */

import { useMemo } from 'react';
import { rungFaults, type LDRung, type LDVariables } from '../../models/ld';
import { useT } from '../../i18n';
import { Button } from '../../ui';
import { orderPaths } from './pathOrder';

interface Props {
  rung: LDRung;
  /** The variables of the diagram: two of one address are one for the order of the paths. */
  variables: LDVariables;
  /** Takes the rung with its paths in order, where no wire crosses another. Absent when the diagram is not edited. */
  onArrange?: (ordered: LDRung) => void;
}

export function LDRungFaults({ rung, variables, onArrange }: Props) {
  const { t } = useT();
  const faults = useMemo(() => rungFaults(rung), [rung]);
  if (faults.length === 0) return null;
  const at = ({ row, col }: { row: number; col: number }) => t('ld.fault.cell', { row: row + 1, col: col + 1 });
  const cells = (kind: 'off' | 'start' | 'short') => faults.flatMap((fault) => (fault.kind === kind ? [at(fault)] : [])).join('; ');
  const [off, start, short] = [cells('off'), cells('start'), cells('short')];
  // 2.0.1 built a rung with such an element only when a branch lists its row
  const ranBefore = faults.some((fault) => fault.kind === 'off' && rung.branches?.some((branch) => branch.rows.includes(fault.row)));
  const crossed = faults.some(({ kind }) => kind === 'crossed');
  const order = crossed && onArrange ? orderPaths(rung, variables) : undefined;
  const names = order?.kept?.names;
  return (
    <div
      role="note"
      data-ld-rung-faults={[...new Set(faults.map(({ kind }) => kind))].join(' ')}
      className={
        'mb-1 space-y-1 rounded border bg-[var(--color-surface-800)] px-3 py-2 text-xs text-[var(--color-surface-100)] ' +
        (off || start ? 'border-[var(--color-accent-red)]' : 'border-[var(--color-accent-yellow)]')
      }
    >
      {off && (
        <p>
          {t('ld.fault.off', { rung: rung.number, cells: off })}
          {ranBefore && ` ${t('ld.fault.offBefore')}`}
        </p>
      )}
      {start && <p>{t('ld.fault.start', { rung: rung.number, cells: start })}</p>}
      {short && <p>{t('ld.fault.short', { rung: rung.number, cells: short })}</p>}
      {crossed && (
        <p>
          {t('ld.fault.crossed', { rung: rung.number })}
          {order && !order.kept && (
            <Button variant="bare" type="button" className="ml-2 underline" onClick={() => onArrange?.(order.rung)}>
              {t('ld.fault.arrange')}
            </Button>
          )}
        </p>
      )}
      {order?.kept && (
        <p>
          {t('ld.fault.kept', { first: at(order.kept.first), second: at(order.kept.second) })}{' '}
          {names === undefined
            ? t('ld.fault.keptBlock')
            : names[0] === names[1]
              ? t('ld.fault.keptName', { name: names[0] })
              : t('ld.fault.keptAddress', { written: names[0], used: names[1] })}
        </p>
      )}
    </div>
  );
}
