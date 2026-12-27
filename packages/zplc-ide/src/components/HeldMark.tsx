import { useT } from '../i18n';
import { heldHintText } from '../runtime/forceText';
import { Tooltip } from '../ui';

/** Beside a value that the force on another variable of its byte holds: it does not follow the program nor its input meanwhile. */
export function HeldMark({ names }: { names: readonly string[] | undefined }) {
  const { t } = useT();
  if (!names?.length) return null;
  return (
    <Tooltip content={heldHintText(names)}>
      <span tabIndex={0} data-held="true" className="ml-2 whitespace-nowrap font-sans text-[11px] text-[var(--color-accent-yellow)]">
        {t('forceByte.held')}
      </span>
    </Tooltip>
  );
}
