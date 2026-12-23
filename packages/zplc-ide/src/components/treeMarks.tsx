/** The badge that marks a library folder and a file no build reads in the project tree (IDE-023, CMP-046). */
import { useContext } from 'react';
import { useT } from '../i18n';
import { TreeMarksContext } from './treeMarksContext';

/** The badge after the name of a folder or file that has a mark; nothing for one that has none. */
export function TreeMarkBadge({ path }: { path: string }) {
  const { t } = useT();
  const mark = useContext(TreeMarksContext).get(path);
  if (!mark) return null;
  return (
    <span
      data-tree-mark={mark}
      className={`ml-1 shrink-0 rounded border px-1 text-[11px] leading-4 ${
        mark === 'library'
          ? 'border-[var(--color-accent-blue)] ' + 'text-[var(--color-accent-blue)]'
          : 'border-[var(--color-accent-yellow)] text-[var(--color-accent-yellow)]'
      }`}
    >
      {t(mark === 'library' ? 'explorer.mark.library' : 'explorer.mark.notCompiled')}
      <span className="ui-visually-hidden">
        : {t(mark === 'library' ? 'explorer.mark.library.why' : 'explorer.mark.notCompiled.why')}
      </span>
    </span>
  );
}
