/**
 * The keyboard editing of a canvas of nodes (LNG-012), shared by the function block and the sequential function chart
 * editors: the keys of the table run the commands of the editor on the nodes and wires it holds, and what a command asks
 * (the element to insert, the name to bind, the wire to draw) is asked with the search list.
 */

import { currentLocale, t } from '../i18n';
import { useCallback, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactElement, type RefObject } from 'react';
import type { Edge, Node } from '@xyflow/react';
import { announce } from '../utils/announce';
import { isArrangeCommand } from './arrange';
import { selectOnly } from './graphNav';
import { isContextMenuKey, openContextMenuOn } from './contextMenuKey';
import { actionFor, actionsOf, chordOf, keysBelongToControl, keysText, type VisualEditor } from './keymap';
import { useBringIntoView } from './canvasView';
import EditorRefusal from './EditorRefusal';
import { freeTextOf, type PickerItem } from './picker';
import SearchList from './SearchList';
import { declarationOf } from './declare/offer';
import { focusWentAway, useKeepFocusInside } from './useKeepFocusInside';

type PromptKind = 'palette' | 'bind' | 'connect' | 'disconnect' | 'comment';

/** What a command of either editor gives back (see `fbd/keyboard.ts` and `sfc/keyboard.ts`). */
export interface CanvasOutcome {
  nodes: Node[];
  edges: Edge[];
  changed: boolean;
  say: string;
  refused?: boolean;
  /** The command did something other than what its name says: what it says is shown, not only spoken (SU-18). */
  notice?: boolean;
  prompt?: { kind: PromptKind };
  choices?: PickerItem[];
  title?: string;
  allowFreeText?: boolean;
  /** What the place that asks holds now. */
  initial?: string;
  /** The types that a name nobody declared may be declared with, as an answer to the question (LNG-032). */
  declareTypes?: readonly string[];
  /** A variable the command declares, in the same gesture. */
  declare?: { name: string; type: string };
}

/** How one editor answers the questions its commands ask, and what it asks. */
export interface CanvasCommands<Argument> {
  editor: Extract<VisualEditor, 'fbd' | 'sfc'>;
  run: (nodes: Node[], edges: Edge[], command: string, argument?: Argument) => CanvasOutcome;
  /** The elements the palette offers. */
  palette: () => PickerItem[];
  paletteTitle: string;
  palettePlaceholder: string;
  /** The commands that do not change the document, which a diagram that is not edited still takes. */
  readOnlyCommands: ReadonlySet<string>;
  /** The argument of the command that an answer to a question runs. */
  answer: {
    palette: (id: string) => Argument;
    bind: (name: string, declare?: string) => Argument;
    connect: (wire: string) => Argument;
    disconnect: (edgeId: string) => Argument;
    comment: (text: string) => Argument;
  };
  /** What the commands that need the editor itself are: the clipboard and the breakpoints. */
  editorCommands: ReadonlySet<string>;
  /** The declarations offered for a name that is not declared. */
  declareItems: (types: readonly string[], text: string) => PickerItem[];
}

interface Ask {
  kind: PromptKind | 'commands';
  title: string;
  items: PickerItem[];
  allowFreeText: boolean;
  placeholder?: string;
  declareTypes?: readonly string[];
  initial?: string;
}

export interface CanvasKeyboardOptions<Argument> {
  commands: CanvasCommands<Argument>;
  nodesRef: RefObject<Node[]>;
  edgesRef: RefObject<Edge[]>;
  readOnly: boolean;
  /** The canvas wrapper, to move the focus to the selected element. */
  wrapperRef: RefObject<HTMLDivElement | null>;
  /** The nodes and wires of a command that changed the document: committed as one gesture. */
  commit: (nodes: Node[], edges: Edge[], declare?: { name: string; type: string }) => void;
  /** The nodes and wires of a command that only moved the cursor: shown, not committed. */
  show: (nodes: Node[], edges: Edge[]) => void;
  /** Gives a node made by a command what the canvas puts on each node (its callbacks). */
  decorate: (node: Node) => Node;
  /** The commands that need what only the editor holds. */
  editorCommand: (command: string) => void;
  /** Whether a node holds a comment, to offer clearing it. */
  commentOf: (node: Node) => string | undefined;
}

export function useCanvasKeyboard<Argument>(options: CanvasKeyboardOptions<Argument>): {
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
  /** Runs a key of the table that React Flow would also read (the arrows move the focused node) before the node sees it. */
  onKeyDownCapture: (event: ReactKeyboardEvent<HTMLElement>) => void;
  run: (command: string, argument?: Argument) => void;
  /**
   * To call when the canvas was rebuilt from the document, with whether that changed what is selected, as an undo does: the focus follows
   * it then, and after a paste. Any other change, such as one made in a panel, leaves the focus where the person took it.
   */
  rebuilt: (reselected: boolean) => void;
  overlay: ReactElement | null;
  status: ReactElement;
} {
  const { commands, nodesRef, edgesRef, readOnly, wrapperRef, commit, show, decorate, editorCommand, commentOf } = options;
  useKeepFocusInside(wrapperRef);
  const bringIntoView = useBringIntoView();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [status, setStatus] = useState('');
  // what a command refused, or did otherwise than asked, is on the screen until the next command or until it is dismissed
  const [shown, setShown] = useState<{ text: string; refused: boolean } | null>(null);

  // Gives a node the focus. The list that was just answered is still being removed in the first frame, and the canvas draws a new node
  // hidden until it has measured it: a node that is hidden cannot take the focus, so the focus is asked for until it holds. The last node
  // that was asked for is the one that gets it: an earlier one, still waiting, would take it back. None gets it once the person left.
  const seating = useRef(0);
  const seat = useCallback(
    (id: string): void => {
      const turn = ++seating.current;
      const before = document.activeElement;
      const focus = (attempt: number) =>
        requestAnimationFrame(() => {
          if (turn !== seating.current) return;
          if (document.querySelector('[data-keyboard-picker]')) {
            if (attempt < 30) focus(attempt + 1);
            return;
          }
          const wrapper = wrapperRef.current;
          if (focusWentAway(wrapper, before)) return;
          const target = [...(wrapper?.querySelectorAll<HTMLElement>('.react-flow__node') ?? [])].find(
            (element) => element.getAttribute('data-id') === id,
          );
          // the browser would scroll the canvas to it, and React Flow undoes that scroll: the canvas is moved instead
          target?.focus({ preventScroll: true });
          if (target && document.activeElement === target) return bringIntoView(id);
          // until the node can take it, the canvas holds the focus, so that the next key is still a key of the editor
          if (!wrapper?.contains(document.activeElement)) wrapper?.focus();
          if (target && attempt < 30) focus(attempt + 1);
        });
      focus(0);
    },
    [bringIntoView, wrapperRef],
  );

  /**
   * The focus goes to what is selected, after a change that was not a key on it: a paste, an undo, a redo. The arrows that nudge a node and
   * a screen reader follow the focus. The canvas takes it at once, also from a node of before when nothing is selected now, and a single
   * node in the next frame.
   */
  const followSelection = useCallback(() => {
    const wrapper = wrapperRef.current;
    const held = document.activeElement;
    if (!wrapper || (held && held !== document.body && (!wrapper.contains(held) || keysBelongToControl(held)))) return;
    const nodes = (nodesRef.current ?? []).filter((node) => node.selected);
    const holder = held?.closest('.react-flow__node')?.getAttribute('data-id');
    if (nodes.some((node) => node.id === holder)) return;
    if (!holder && nodes.length === 0 && !(edgesRef.current ?? []).some((edge) => edge.selected)) return;
    wrapper.focus({ preventScroll: true });
    if (nodes.length === 1) seat(nodes[0]!.id);
  }, [edgesRef, nodesRef, seat, wrapperRef]);

  const pasted = useRef(false);
  const rebuilt = useCallback(
    (reselected: boolean) => {
      if (reselected || pasted.current) followSelection();
      pasted.current = false;
    },
    [followSelection],
  );

  const apply = useCallback(
    (outcome: CanvasOutcome, announced = false) => {
      const nodes = outcome.nodes.map(decorate);
      if (outcome.changed) commit(nodes, outcome.edges, outcome.declare);
      else show(nodes, outcome.edges);
      // an alignment is said once, by the shared announcer; the status region says the rest (UX-033)
      if (announced && !outcome.refused) announce(outcome.say, 'polite');
      else setStatus(outcome.refused ? '' : outcome.say); // the alert on the screen says a refusal
      setShown(outcome.refused || outcome.notice ? { text: outcome.say, refused: outcome.refused === true } : null);
      const prompt = outcome.prompt;
      // a node that is replaced while the canvas is rebuilt takes the focus with it: the canvas itself holds it meanwhile
      if (outcome.changed && !prompt && !wrapperRef.current?.contains(document.activeElement)) wrapperRef.current?.focus();
      if (prompt?.kind === 'palette') {
        setAsk({
          kind: 'palette',
          title: commands.paletteTitle,
          items: commands.palette(),
          allowFreeText: false,
          placeholder: commands.palettePlaceholder,
        });
      } else if (prompt?.kind === 'comment') {
        const selected = nodes.find((node) => node.selected);
        const has = selected !== undefined && commentOf(selected) !== undefined;
        setAsk({
          kind: 'comment',
          title: t('editors.canvas.comment'),
          items: has ? [{ id: '__clear', label: t('editors.canvas.clearComment') }] : [],
          allowFreeText: true,
          initial: outcome.initial,
          placeholder: t('editors.canvas.typeComment'),
        });
      } else if (prompt) {
        setAsk({
          kind: prompt.kind,
          title: outcome.title ?? t('editors.canvas.choose'),
          items: outcome.choices ?? [],
          allowFreeText: outcome.allowFreeText === true,
          declareTypes: outcome.declareTypes,
          initial: outcome.initial,
        });
      }
      // the focus goes to the element of the cursor, so that a screen reader says it, and the canvas pans to it
      const selected = nodes.filter((node) => node.selected);
      if (selected.length === 1 && !prompt) {
        const id = selected[0]!.id;
        // A node that loses the cursor can blur to the body while the canvas is rebuilt, before a frame gives the focus to the new
        // one, and a key typed in that gap is lost: the canvas takes the focus now, in the handler of the key (nightly 47592425973)
        const holder = document.activeElement?.closest('.react-flow__node');
        if (holder && holder.getAttribute('data-id') !== id && wrapperRef.current?.contains(holder)) wrapperRef.current.focus();
        seat(id);
      }
    },
    [commands, commentOf, commit, decorate, seat, show, wrapperRef],
  );

  const run = useCallback(
    (command: string, argument?: Argument) => {
      if (commands.editorCommands.has(command)) {
        const before = nodesRef.current;
        editorCommand(command);
        pasted.current = command === 'pasteSelection' && nodesRef.current !== before;
        return;
      }
      if (command === 'showCommands') {
        setAsk({
          kind: 'commands',
          title: t(commands.editor === 'fbd' ? 'editors.fbd.commands' : 'editors.sfc.commands'),
          items: actionsOf(commands.editor).map((action) => ({
            id: action.id,
            label: action.description[currentLocale()],
            detail: keysText(action),
          })),
          allowFreeText: false,
          placeholder: t('editors.ld.searchCommands'),
        });
        return;
      }
      apply(commands.run(nodesRef.current ?? [], edgesRef.current ?? [], command, argument), isArrangeCommand(command));
    },
    [apply, commands, edgesRef, editorCommand, nodesRef],
  );

  /** The node that has the focus, which Tab gives without selecting it. */
  const focusedNode = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>): Node | undefined => {
      const id = (event.target as Element).closest('.react-flow__node')?.getAttribute('data-id');
      return (nodesRef.current ?? []).find((node) => node.id === id);
    },
    [nodesRef],
  );
  const selectNode = useCallback(
    (id: string) => {
      const next = selectOnly(nodesRef.current ?? [], edgesRef.current ?? [], id);
      show(next.nodes, next.edges);
    },
    [edgesRef, nodesRef, show],
  );

  const onKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => {
      if (keysBelongToControl(event.target)) return;
      // the menu of the element that has the focus, or of the canvas when the focus is on the canvas itself (UX-033)
      if (isContextMenuKey(event)) {
        const target = event.target as Element;
        const element =
          target.closest('.react-flow__node, .react-flow__edge') ?? wrapperRef.current?.querySelector('.react-flow__pane') ?? target;
        event.preventDefault();
        openContextMenuOn(element);
        return;
      }
      const command = actionFor(commands.editor, event);
      if (!command) return;
      if (readOnly && !commands.readOnlyCommands.has(command)) return;
      if (command === 'toggleBreakpoint' && !(nodesRef.current ?? []).some((node) => node.selected)) return;
      event.preventDefault();
      // A command acts on what is shown as selected, and on nothing when nothing is. When nothing is, the element that Tab reached is where
      // the arrows start and what a new element goes beside: neither changes it.
      const focused = focusedNode(event);
      const beside = /^(focus|extend|insert|openPalette)/.test(command);
      if (focused && beside && !(nodesRef.current ?? []).some((node) => node.selected)) selectNode(focused.id);
      run(command);
    },
    [commands, focusedNode, nodesRef, readOnly, run, selectNode, wrapperRef],
  );

  // React Flow reads some keys on the node that has the focus: those of the table run here, first, and stop there. It moves the node with
  // the arrows, whatever the modifiers. Enter and Space select the node that has the focus and is not selected, and do nothing more.
  const onKeyDownCapture = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => {
      if (keysBelongToControl(event.target)) return;
      const focused = focusedNode(event);
      if (chordOf(event) === 'Enter' || chordOf(event) === 'Space') {
        if (!focused || focused.selected) return;
        event.preventDefault();
        selectNode(focused.id);
      } else if (event.key.startsWith('Arrow') && actionFor(commands.editor, event)) onKeyDown(event);
      else return;
      event.stopPropagation();
    },
    [commands.editor, focusedNode, onKeyDown, selectNode],
  );

  const overlay = useMemo(() => {
    if (!ask || (readOnly && ask.kind !== 'commands')) return null;
    const choose = (item: PickerItem) => {
      setAsk(null);
      const typed = freeTextOf(item);
      const declared = declarationOf(item);
      switch (ask.kind) {
        case 'palette':
          run('insertElement', commands.answer.palette(item.id));
          break;
        case 'bind':
          run('bindVariable', declared ? commands.answer.bind(declared.name, declared.type) : commands.answer.bind(typed ?? item.id));
          break;
        case 'connect':
          run('connect', commands.answer.connect(item.id));
          break;
        case 'disconnect':
          run('disconnect', commands.answer.disconnect(item.id));
          break;
        case 'comment':
          run('editComment', commands.answer.comment(item.id === '__clear' ? '' : (typed ?? item.label)));
          break;
        case 'commands':
          run(item.id);
          break;
      }
    };
    const { declareTypes } = ask;
    return (
      <SearchList
        title={ask.title}
        items={ask.items}
        initial={ask.initial}
        allowFreeText={ask.allowFreeText}
        declare={declareTypes ? (text) => commands.declareItems(declareTypes, text) : undefined}
        freeTextLabel={
          ask.kind === 'comment'
            ? (text) => t('editors.canvas.setComment', { text })
            : ask.kind === 'bind'
              ? (text) => t('editors.canvas.use', { text })
              : undefined
        }
        placeholder={ask.placeholder ?? (ask.kind === 'bind' ? t('editors.canvas.searchOrType') : t('editors.search.placeholder'))}
        emptyText={ask.kind === 'connect' ? t('editors.canvas.noWire') : undefined}
        onChoose={choose}
        onCancel={() => setAsk(null)}
        onLeave={followSelection}
      />
    );
  }, [ask, commands, followSelection, readOnly, run]);

  const statusRegion = (
    <>
      <div role="status" aria-live="polite" data-visual-status className="sr-only">
        {status}
      </div>
      {shown && (
        <div className="absolute inset-x-2 top-2 z-20 flex justify-center">
          <EditorRefusal reason={shown.text} notice={!shown.refused} onDismiss={() => setShown(null)} />
        </div>
      )}
    </>
  );
  return { onKeyDown, onKeyDownCapture, run, rebuilt, overlay, status: statusRegion };
}
