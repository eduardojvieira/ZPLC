/**
 * The pane above a diagram (LNG-031, LNG-033): what the program declares, and in a chart the selected step or transition. It is
 * one component around the three editors. It opens by itself only in a program that declares nothing, where a variable is the
 * first thing a person needs; a diagram that has its variables looks as it did.
 */

import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useT } from '../../i18n';
import { declarationsOf, type VisualDocument, type VisualModel } from '../../models/declarations';
import { parseElement } from '../../models/sourceElements';
import { useSelection } from '../../shell/useSelection';
import { useIDEStore } from '../../store/useIDEStore';
import type { ProjectFileWithHandle } from '../../types';
import { Button } from '../../ui';
import { actionFor } from '../keymap';
import { getVisualSelection, visualFileKey } from '../visualSelection';
import type { VisualGesture } from '../visualHistory';
import { ChartElementPanel } from './ChartElementPanel';
import { openPane, togglePane, usePaneState, type PaneView } from './paneState';
import { VariableTable } from './VariableTable';

const KEYMAP_OF = { LD: 'ld', FBD: 'fbd', SFC: 'sfc' } as const;
const CANVAS = '.zplc-visual-editor[role="region"], .zplc-visual-editor [role="region"]';

interface DeclarePaneProps {
  file: ProjectFileWithHandle;
  document: VisualDocument;
  onChange: (model: VisualModel, gesture?: VisualGesture) => void;
  children: ReactNode;
}

export function DeclarePane({ file, document, onChange, children }: DeclarePaneProps) {
  const { t } = useT();
  const session = useIDEStore((state) => state.projectSession);
  const running = useIDEStore((state) => state.debug.mode !== 'none');
  const key = visualFileKey(session, file.id);
  const count = declarationsOf(document.model).length;
  const view = usePaneState((state) => state.views.get(key)) ?? 'closed';
  const focus = usePaneState((state) => state.focus);
  const section = useRef<HTMLElement>(null);
  const seen = useRef(focus);
  // only when the file is opened: deleting the last variable does not open what the person closed
  useEffect(() => openPane(key, count === 0 ? 'variables' : 'closed'), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (seen.current === focus) return;
    seen.current = focus;
    // on the button of the view, where the same key closes it, and Tab goes on to what it shows; not in a name, that would take the key
    const button = section.current?.querySelector<HTMLElement>('[data-declare-view][aria-expanded="true"]');
    (button ?? section.current?.parentElement?.querySelector<HTMLElement>(CANVAS))?.focus({ preventScroll: true });
  }, [focus]);

  // what is selected in this chart: one step or one transition
  const selected = useSelection((state) => (state.element?.file === file.path ? state.element.element : null));
  const parsed = document.language === 'SFC' && selected !== null ? parseElement(selected) : undefined;
  const chart = document.language === 'SFC' ? document.model : undefined;
  const step = parsed?.kind === 'step' ? chart?.steps.find((candidate) => candidate.id === parsed.id) : undefined;
  const transition = parsed?.kind === 'transition' ? chart?.transitions.find((candidate) => candidate.id === parsed.id) : undefined;
  const elementLabel = step ? t('declare.step', { name: step.name }) : transition ? t('declare.transition') : t('declare.selectElement');

  // the selection is not touched: undo gives it back with the content
  const commit = (model: VisualModel) => {
    const ids = getVisualSelection(key);
    onChange(model, { selection: { before: ids, after: ids } });
  };
  // a chart is not edited while a program runs, as on its canvas
  const readOnly = running && document.language === 'SFC';

  const button = (id: Exclude<PaneView, 'closed'>, label: string, shortcut: string) => (
    <Button
      size="sm"
      variant="ghost"
      aria-expanded={view === id}
      aria-controls={`${key}-declare`}
      aria-keyshortcuts={shortcut}
      data-declare-view={id}
      tooltip={`${label} (${shortcut})`}
      onClick={() => togglePane(key, id)}
    >
      {view === id ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
      {label}
    </Button>
  );

  return (
    <div className="group/editor flex h-full min-h-0 w-full flex-col [container:studio-editor/size]">
      <section
        ref={section}
        onKeyDown={(event) => {
          // the keys of the canvas that show and hide this pane are its own too, but where a letter is text
          if (!(event.target instanceof HTMLButtonElement)) return;
          const command = actionFor(KEYMAP_OF[document.language], event);
          if (command !== 'showVariables' && command !== 'editElement') return;
          event.preventDefault();
          togglePane(key, command === 'showVariables' ? 'variables' : 'element');
        }}
        aria-label={t('declare.pane')}
        data-declare-pane
        className={
          'flex max-h-[45%] shrink-0 flex-col border-b border-[var(--border-color)] bg-[var(--color-surface-800)] ' +
          // in a short editor with the properties of an element open, the table gives way: a rung, a row and a field stay in view
          '[@container_studio-editor_(max-height:30rem)]:group-has-[[data-ld-properties]]/editor:max-h-[35%] ' +
          'text-[var(--text-primary)]'
        }
      >
        <div className="flex h-8 shrink-0 items-center gap-1 px-2">
          {button('variables', t('declare.variables', { count }), 'D')}
          {document.language === 'SFC' && button('element', elementLabel, 'A')}
        </div>
        {view !== 'closed' && (
          <div id={`${key}-declare`} className="flex min-h-0 flex-col px-2 pb-1">
            {view === 'variables' || document.language !== 'SFC' ? (
              <VariableTable key={key} document={document} readOnly={readOnly} onChange={commit} />
            ) : (
              <ChartElementPanel model={document.model} step={step} transition={transition} readOnly={readOnly} onChange={commit} />
            )}
          </div>
        )}
      </section>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  );
}
