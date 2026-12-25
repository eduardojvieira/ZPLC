/** Why a visual editor did not do what it was asked, on the screen and for a screen reader (LNG-013, SU-18). */

import { t } from '../i18n';
import { Button } from '../ui';

interface EditorRefusalProps {
  reason: string;
  lead?: string;
  /** Not a refusal: it was done, and there is something to know about it. The status region says it to a screen reader. */
  notice?: boolean;
  onDismiss: () => void;
}

export default function EditorRefusal({ reason, lead, notice = false, onDismiss }: EditorRefusalProps) {
  return (
    <div
      role={notice ? undefined : 'alert'}
      data-editor-refused={notice ? undefined : true}
      data-editor-notice={notice ? true : undefined}
      className={
        'max-w-xl rounded border bg-[var(--color-surface-800)] px-3 py-2 text-xs ' +
        'text-[var(--color-surface-100)] ' +
        (notice ? 'border-[var(--color-accent-yellow)]' : 'border-[var(--color-accent-red)]')
      }
    >
      {lead ? <span className="font-semibold">{lead} </span> : null}
      {reason}
      <Button variant="bare" type="button" className="ml-2 underline" onClick={onDismiss}>
        {t('editors.fbd.dismiss')}
      </Button>
    </div>
  );
}
