/**
 * The context menu of a rung (UX-033): right click, the context-menu key or Shift+F10 on the rung opens it. The rung is selected first,
 * with the element the menu was asked on (SU-38), so the menu acts on what it was opened on, and each item runs the command of the key
 * table.
 */

import type { ReactNode } from 'react';
import { ContextMenu } from '../../ui';
import { t } from '../../i18n';
import { rungMenuItems } from '../contextMenus';

interface Props {
  rungId: string;
  index: number;
  count: number;
  readOnly: boolean;
  /** Something has been copied. */
  canPaste: boolean;
  /** An element of the rung is selected, and the rung has parallel branches. */
  element: boolean;
  branches: boolean;
  /** Selects the rung, or the element of it that the menu was asked on, before the menu opens. */
  onOpen: (rungId: string, elementId?: string) => void;
  /** Runs a command of the key table on the rung. */
  onCommand: (command: string, rungId: string) => void;
  children: ReactNode;
}

export function LDRungMenu({ rungId, onOpen, onCommand, children, ...context }: Props) {
  const items = rungMenuItems({ ...context, run: (command) => onCommand(command, rungId) });
  const elementOf = (target: EventTarget) =>
    (target as Element).closest('[data-ld-element-id]')?.getAttribute('data-ld-element-id') ?? undefined;
  return (
    <ContextMenu label={t('editor.menu.rung')} className="contents" items={items}>
      <div onContextMenuCapture={(event) => onOpen(rungId, elementOf(event.target))}>{children}</div>
    </ContextMenu>
  );
}
