/** Why a visual editor did not do what it was asked, on the screen and for a screen reader (LNG-013, SU-18). */

import { t } from '../i18n';
import { Button } from '../ui';

export default function EditorRefusal({ reason, lead, onDismiss }: { reason: string; lead?: string; onDismiss: () => void }) {
  return (
    <div
      role="alert"
      data-editor-refused
      className={
        'max-w-xl rounded border border-[var(--color-accent-red)] bg-[var(--color-surface-800)] px-3 py-2 text-xs ' +
        'text-[var(--color-surface-100)]'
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
