/**
 * A field of the declarations pane (LNG-031): what is typed is applied by Enter or by leaving the field, and Escape gives the
 * old value back. A value the build refuses stays in the field, marked invalid, and the document is not changed.
 *
 * `data-applied` says that the field holds what the document holds: Undo and Redo are then those of the diagram, not of the text.
 */

import { useEffect, useRef, useState, type ChangeEvent, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { TextField, Textarea } from '../../ui';

export interface CommitFieldProps {
  value: string;
  /** Applies the text, and gives the text the document now holds; undefined when it is refused. */
  onCommit: (text: string) => string | undefined;
  /** Escape gave the old value back, or the old value was typed again: what was said of the refused one is over. */
  onRevert?: () => void;
  /** The label over the field, or the accessible name of a field in a table. */
  label?: ReactNode;
  'aria-label'?: string;
  'aria-describedby'?: string;
  hint?: ReactNode;
  area?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  list?: string;
  className?: string;
  /** What the field holds is taken, and something is said of it. */
  warned?: boolean;
  /** Marks the field for the focus: a new row, a new action. */
  field?: string;
}

export function CommitField({
  value,
  onCommit,
  area = false,
  readOnly = false,
  warned = false,
  field,
  onRevert,
  ...rest
}: CommitFieldProps) {
  const [draft, setDraft] = useState(value);
  const [refused, setRefused] = useState(false);
  const shown = useRef(value);
  // the document changed under the field (an undo, a rename): the field shows it
  useEffect(() => {
    if (shown.current === value) return;
    shown.current = value;
    setDraft(value);
    setRefused(false);
  }, [value]);

  const apply = (text: string) => {
    if (text === value) {
      if (refused) onRevert?.();
      setRefused(false);
      return;
    }
    const taken = onCommit(text);
    setRefused(taken === undefined);
    if (taken === undefined) return;
    shown.current = taken;
    setDraft(taken);
  };
  const props = {
    ...rest,
    value: draft,
    readOnly,
    spellCheck: false,
    autoComplete: 'off',
    'data-declare-field': field,
    'data-warned': warned ? '' : undefined,
    'data-applied': draft === value && !refused ? '' : undefined,
    'aria-invalid': refused || undefined,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      // the browser keeps one undo list for the page, and reaches this field from anywhere: what the document took is undone by the
      // history of the document, so the field goes on showing it
      const { inputType = '' } = event.nativeEvent as InputEvent;
      if (inputType.startsWith('history') && draft === value && !refused) return;
      setDraft(event.target.value);
    },
    onBlur: (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => !readOnly && apply(event.currentTarget.value),
    onKeyDown: (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (event.key === 'Escape' && (draft !== value || refused)) {
        event.preventDefault();
        event.stopPropagation();
        setDraft(value);
        if (refused) onRevert?.();
        setRefused(false);
      } else if (event.key === 'Enter' && !area && !readOnly) {
        event.preventDefault();
        apply(event.currentTarget.value);
      }
    },
  };
  return area ? <Textarea rows={5} {...props} /> : <TextField type="text" {...props} />;
}
