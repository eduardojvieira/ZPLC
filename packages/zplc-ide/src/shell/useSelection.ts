/**
 * The current selection of the workbench (SHL-009, plan-u2.md C-S): the diagram element a visual editor selected and the
 * test the Tests activity selected. The Inspector, the reference commands and the test commands read it from here; the
 * editors and the activity publish into it.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { canonicalAiEndpoint } from '../ai/providerEndpoint';
import type { SourceElementId } from '../models/sourceElements';
import { presentAiProviderConfig, presentAiProviderStatus } from '../components/aiProviderPresentation';
import { useLearnUi } from '../learn/learnUi';
import { useIDEStore } from '../store/useIDEStore';
import { useShellLayout } from '../store/useShellLayout';
import { lessonSurface } from './shellRouting';

export interface SelectedElement {
  file: string;
  element: SourceElementId;
  names: readonly string[];
}

interface SelectionState {
  element: SelectedElement | null;
  test: string | null;
  setElement: (element: SelectedElement | null) => void;
  setTest: (test: string | null) => void;
  clear: () => void;
}

export const useSelection = create<SelectionState>((set) => ({
  element: null,
  test: null,
  setElement: (element) => set({ element }),
  setTest: (test) => set({ test }),
  clear: () => set({ element: null, test: null }),
}));

/**
 * What a visual editor calls with its selected element (null for none): the element of the active file is published into the store
 * and removed again when the selection changes or the editor unmounts. `names` is the list the element reads or writes (a variable).
 */
export function usePublishSelectedElement(element: SourceElementId | null, names: readonly string[]): void {
  const file = useIDEStore((state) => state.getActiveFile()?.path ?? null);
  const key = names.join('\u0000');
  useEffect(() => {
    if (file === null || element === null) return;
    useSelection.getState().setElement({ file, element, names: key === '' ? [] : key.split('\u0000') });
    return () => useSelection.getState().setElement(null);
  }, [file, element, key]);
}

/** The views of the secondary sidebar (SHL-008): one is shown at a time. */
export type SecondaryView = 'inspector' | 'lesson' | 'assistant';

interface SecondaryViewState {
  /** The person's choice, valid for the lesson it was made for (a new lesson starts on the lesson); null when nobody chose. */
  choice: { view: SecondaryView; lesson: unknown } | null;
  show: (view: SecondaryView) => void;
}

export const useSecondaryView = create<SecondaryViewState>((set) => ({
  choice: null,
  show: (view) => set({ choice: { view, lesson: useLearnUi.getState().workspace } }),
}));

/**
 * The view the secondary sidebar shows: the person's choice while it is available, else the lesson of an open lesson workspace, else the
 * Inspector.
 */
export function useShownSecondaryView(): { shown: SecondaryView; available: SecondaryView[] } {
  const view = useShellLayout((state) => state.activityView);
  const workspace = useLearnUi((state) => state.workspace);
  const session = useIDEStore((state) => state.projectSession);
  const assistant = useAssistantProvider((state) => state.available);
  const choice = useSecondaryView((state) => state.choice);
  const lesson = lessonSurface(view, workspace !== null && workspace.session === session) === 'secondary';
  const available: SecondaryView[] = [
    ...(lesson ? (['lesson'] as const) : []),
    'inspector',
    ...(assistant ? (['assistant'] as const) : []),
  ];
  const chosen = choice && choice.lesson === workspace && available.includes(choice.view) ? choice.view : null;
  return { shown: chosen ?? (lesson ? 'lesson' : 'inspector'), available };
}

/** The reading asked for last: an older one that ends after it says nothing. */
let lastReading = 0;

interface AssistantProviderState {
  available: boolean;
  /** Where the provider is, as it was read last: who a conversation is with. Another model at the same address is the same provider. */
  address: string | null;
  refresh: () => Promise<void>;
  /** Reads the address again, for a request that is about to go; null when it cannot be read. */
  readAddress: () => Promise<string | null>;
}

/** The Assistant exists only while an AI provider is configured and enabled (spec 013 section 4.3). */
export const useAssistantProvider = create<AssistantProviderState>((set) => ({
  available: false,
  address: null,
  readAddress: async () => {
    try {
      const config = presentAiProviderConfig(await window.electronAPI?.aiProvider?.getConfig());
      const address = config && (canonicalAiEndpoint(config.endpoint) ?? config.endpoint);
      set({ address });
      return address;
    } catch {
      return null;
    }
  },
  refresh: async () => {
    const reading = ++lastReading;
    const provider = window.electronAPI?.aiProvider;
    if (!provider) return set({ available: false });
    try {
      // The status opens the key storage of the system, in a call that stops the whole application while macOS asks about the
      // keychain. This runs when the window opens, so it is asked only of a person who set a provider up.
      const config = presentAiProviderConfig(await provider.getConfig());
      if (config && reading === lastReading) set({ address: canonicalAiEndpoint(config.endpoint) ?? config.endpoint });
      if (!config?.enabled) {
        if (reading === lastReading) set({ available: false });
        return;
      }
      const status = presentAiProviderStatus(await provider.getStatus());
      if (reading === lastReading) set({ available: status.kind === 'ready' && status.configured && status.enabled });
    } catch {
      if (reading === lastReading) set({ available: false });
    }
  },
}));
