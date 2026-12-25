/**
 * What was refused in the declarations pane, in view under what scrolls. It takes height from the part that scrolls, so the field
 * the person is in is brought back into view beside it.
 */

import { useEffect } from 'react';

export function Refusal({ text }: { text: string | undefined }) {
  useEffect(() => {
    if (text !== undefined) document.activeElement?.scrollIntoView({ block: 'nearest' });
  }, [text]);
  if (text === undefined) return null;
  return (
    <p role="alert" className="min-w-0 flex-1 px-1.5 text-xs text-[var(--color-accent-red)]">
      {text}
    </p>
  );
}
