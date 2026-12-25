/**
 * What the ladder editor asks while it is edited from the keyboard (LNG-012): the element to insert, the variable to
 * bind, the command to run. Each is the search list of the visual editors, filled from the document.
 */

import { t, useT } from '../../i18n';
import { useMemo } from 'react';
import type { LDElement, LDModel } from '../../models/ld';
import type { ProjectBlock } from '../../models/projectBlocks';
import { declarationOf, declareItems } from '../declare/offer';
import { openProjectFiles, useProjectGlobals } from '../useProjectBlocks';
import { actionsOf, keysText } from '../keymap';
import SearchList from '../SearchList';
import { freeTextOf, type PickerItem } from '../picker';
import { bindingChoices, type LDInsert } from './keyboard';
import { functionSlots, slotValue } from './ldFunctions';
import { paletteItems } from './palette';

export type LDAsk = { kind: 'palette' } | { kind: 'bind'; elementId: string; slot?: number } | { kind: 'commands' };

interface LDPromptsProps {
  ask: LDAsk;
  model: LDModel;
  /** The element under the cursor, for a binding. */
  element: LDElement | null;
  projectBlocks: readonly ProjectBlock[];
  onInsert: (item: LDInsert) => void;
  /** `declare` is the type the name is declared with first, when nothing declares it (LNG-032). */
  onBind: (name: string, declare?: string) => void;
  onCommand: (id: string) => void;
  /** A pin of a function box keeps what it holds: the next one is asked. */
  onNextSlot: (slot: number) => void;
  onClose: () => void;
}

export default function LDPrompts(props: LDPromptsProps) {
  const { ask, model, element, projectBlocks, onInsert, onBind, onCommand, onNextSlot, onClose } = props;
  const { locale } = useT();
  const globals = useProjectGlobals();
  const palette = useMemo(() => paletteItems(projectBlocks), [projectBlocks]);
  const commands = useMemo<PickerItem[]>(
    () => actionsOf('ld').map((action) => ({ id: action.id, label: action.description[locale], detail: keysText(action) })),
    [locale],
  );

  if (ask.kind === 'palette') {
    return (
      <SearchList
        key="palette"
        title={t('editors.ld.insertElement')}
        items={palette}
        placeholder={t('editors.ld.searchElements')}
        onChoose={(item) => onInsert(palette.find((candidate) => candidate.id === item.id)!.insert)}
        onCancel={onClose}
      />
    );
  }
  if (ask.kind === 'commands') {
    return (
      <SearchList
        key="commands"
        title={t('editors.ld.commands')}
        items={commands}
        placeholder={t('editors.ld.searchCommands')}
        onChoose={(item) => onCommand(item.id)}
        onCancel={onClose}
      />
    );
  }
  if (!element) return null;
  const choices = bindingChoices(model, element, projectBlocks, ask.slot, globals);
  const slot = ask.slot ?? 0;
  const slots = element.type === 'function' ? functionSlots(element).length : 1;
  const held =
    element.type === 'function' ? slotValue(element, slot) : element.type === 'function_block' ? element.instance : element.variable;
  return (
    // one list for each question: what was typed to answer the last one is not the start of the next (a palette, then an operand)
    <SearchList
      key={`bind-${ask.elementId}-${ask.slot ?? 0}`}
      title={choices.title}
      items={choices.items}
      allowFreeText={choices.free}
      freeTextLabel={(text) => t('editors.ld.useUndeclared', { text })}
      placeholder={t('editors.ld.searchSymbols')}
      emptyText={choices.free ? t('editors.ld.noSymbol') : t('editors.ld.noVariable')}
      declare={(text) => declareItems({ language: 'LD', model }, globals, choices.declare, text, openProjectFiles())}
      onChoose={(item) => {
        const declared = declarationOf(item);
        if (declared) onBind(declared.name, declared.type);
        else onBind(freeTextOf(item) ?? item.id);
      }}
      initial={held}
      // a box is asked pin after pin: what one keeps, the next one follows
      onKeep={() => (slot + 1 < slots ? onNextSlot(slot + 1) : onClose())}
      onCancel={onClose}
    />
  );
}
