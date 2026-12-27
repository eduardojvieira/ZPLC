/**
 * The Assistant view of the secondary sidebar (SHL-004, SHL-008): the Agent block of the results panel moved here with its content
 * unchanged, provider settings form included until Preferences holds it (Task H2). Nothing here lets the provider act: a request
 * returns a proposal, a person reviews it, and the person's click is the only thing that writes (IDE-030). A reviewed proposal opens
 * as the review document of the editor area, with one notice (SHL-004, SHL-010): the review is held once, by its store.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { isCandidateSourcePath } from '../ai/candidatePaths';
import { cancelProjectTurn, projectTurn, shownProjectBridge } from '../ipc/shownProjectBridge';
import { useT } from '../i18n';
import { useAssistantProvider } from '../shell/useSelection';
import { useIDEStore } from '../store/useIDEStore';
import { useKept, useKeptValues } from '../store/useKept';
import { useReviewDocument } from '../store/useReviewDocument';
import { useAssistantEntry, type AttachedContext } from '../store/useAssistantEntry';
import { presentAgentResponse } from './agent/agentResponse';
import { addTurn, historyFor, type Turn } from './agent/conversation';
import { presentAiProviderStatus, type AiProviderMode, type AiProviderStatusPresentation } from './aiProviderPresentation';
import { focusFromProgram } from '../ui/logic/programFocus';
import { sha256Text } from './candidateSources';
import { AgentTab } from './console/AgentTab';
import { type AgentState, type CandidateReviewState } from './ConsoleReviewPanels';
import { reviewProposal as reviewProposedChangeSet } from './reviewFlow';

/** A new request or its cancel makes a reviewed proposal of an earlier answer stale. */
const staleReview = (): void => {
  if (useReviewDocument.getState().review.kind === 'result') useReviewDocument.setState({ review: { kind: 'stale' } });
};

const NO_TURNS: Turn[] = [];
/** The states that say how the provider is, and not how a request went. */
const isAboutProvider = (state: AgentState): boolean => state === 'idle' || state === 'loading' || state === 'unavailable';
/** One request at a time: until it ends, nothing else says how the Assistant is, and no other can be sent. */
const isUnderWay = (state: AgentState): boolean => state === 'sending' || state === 'cancelling';

/** The attached context, and the address of the provider it was attached for; null until that is read, which the view does as it opens. */
type Attached = AttachedContext & { to: string | null };
const mayGoTo = (address: string | null, chip: Attached | null): chip is Attached => chip !== null && (chip.to ?? address) === address;

/** The selection in the field of a view that has just gone with the focus in it, until the end of the same update. */
let leaving: [start: number, end: number] | null = null;

export function AssistantView() {
  const { t, locale } = useT();
  const aiProvider = window.electronAPI?.aiProvider;
  const candidateChangeSet = window.electronAPI?.candidateChangeSet;
  const workspaceTests = shownProjectBridge(window.electronAPI?.workspaceTests);
  const isProjectOpen = useIDEStore((state) => state.isProjectOpen);
  const projectSession = useIDEStore((state) => state.projectSession);
  const compilerRunId = useIDEStore((state) => state.compilerRunId);
  const link = useIDEStore((state) => state.workspaceScenarioLink);
  const activeFile = useIDEStore((state) => (state.activeFileId ? state.loadedFiles.get(state.activeFileId) : undefined));
  const nativeTrace = useIDEStore((state) => state.debug.nativeTrace);
  const stDiagnostics = useIDEStore((state) => state.stBufferDiagnostics);
  const refreshAvailability = useAssistantProvider((state) => state.refresh);
  // Kept for the project that is open (AI-18): the view is made anew in the other sidebar when the window crosses the width of the small
  // one, and an answer on its way lands here all the same, where the view that is shown then can cancel it.
  const [mode, setMode] = useKept<AiProviderMode>('assistant.mode', 'ask');
  const [prompt, setPrompt] = useKept('assistant.prompt', '');
  const [agentState, setAgentState] = useKept<AgentState>('assistant.state', 'idle');
  const [chip, setChip] = useKept<Attached | null>('assistant.chip', null);
  const [turns, setTurns] = useKept<Turn[]>('assistant.turns', NO_TURNS);
  const [status, setStatus] = useState<AiProviderStatusPresentation>({ kind: 'invalid' });
  const review = useReviewDocument((state) => state.review) as CandidateReviewState;
  const reviewBusy = useReviewDocument((state) => state.busy);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  const pending = useAssistantEntry((state) => state.pending);
  const address = useAssistantProvider((state) => state.address);
  const chipGoes = mayGoTo(address, chip);
  const said = historyFor(turns, address);
  const providerChanged = address !== null && ((chip !== null && !chipGoes) || said.length < turns.length);

  // The other sidebar takes the view in one update (UX-023): the keyboard goes with the field, at the same place of the text (UX-025).
  useLayoutEffect(() => {
    const field = promptRef.current;
    if (field && leaving) {
      focusFromProgram(field);
      field.setSelectionRange(...leaving);
    }
    leaving = null;
    return () => {
      if (!field || document.activeElement !== field) return;
      leaving = [field.selectionStart, field.selectionEnd];
      queueMicrotask(() => {
        leaving = null;
      });
    };
  }, []);

  // A place that asked for the Assistant (AIX-003) sets its mode, prefills the request and attaches its context once, before it is drawn.
  useLayoutEffect(() => {
    if (!pending) return;
    setMode(pending.mode);
    setPrompt(pending.prompt ?? '');
    setChip({ ...pending.context, to: useAssistantProvider.getState().address });
    setAgentState((now) => (isUnderWay(now) ? now : 'idle'));
    useAssistantEntry.getState().take();
    promptRef.current?.focus();
  }, [pending, setMode, setPrompt, setChip, setAgentState]);
  useEffect(() => {
    if (address !== null) setChip((now) => (now?.to === null ? { ...now, to: address } : now));
  }, [address, chip, setChip]);

  /** Reads the provider's status. The view that opens reads it too, and leaves a request on its way, and its answer, as they are. */
  const readStatus = useCallback(
    async (opening: boolean) => {
      const show = (next: AgentState) => setAgentState((now) => (isUnderWay(now) || (opening && !isAboutProvider(now)) ? now : next));
      await Promise.resolve();
      if (!aiProvider) {
        show('unavailable');
        setStatus({ kind: 'invalid' });
        return;
      }
      show('loading');
      try {
        const statusValue = await aiProvider.getStatus();
        const next = presentAiProviderStatus(statusValue);
        setStatus(next);
        show(next.kind === 'invalid' ? 'unavailable' : 'idle');
        void refreshAvailability();
      } catch {
        show('unavailable');
      }
    },
    [aiProvider, refreshAvailability, setAgentState],
  );
  useEffect(() => {
    const timer = window.setTimeout(() => void readStatus(true), 0);
    return () => window.clearTimeout(timer);
  }, [readStatus]);

  const hasLink = link?.projectSession === projectSession;
  // the open program, in any of the five languages, goes with a request in every mode; an edit also needs it saved and unmodified
  const contextFile = activeFile && isCandidateSourcePath(activeFile.path) && activeFile.handle ? activeFile : undefined;
  const editFile = contextFile && !contextFile.isModified ? contextFile : undefined;
  const busy = isUnderWay(agentState);
  const proposalCurrent =
    typeof agentState === 'object' &&
    agentState.kind === 'response' &&
    agentState.expectedEdit !== undefined &&
    agentState.expectedEdit.projectSession === projectSession &&
    agentState.expectedEdit.compilerRunId === compilerRunId &&
    agentState.expectedEdit.workspaceId === link?.workspaceId &&
    agentState.expectedEdit.fileId === activeFile?.id &&
    agentState.expectedEdit.path === activeFile?.path &&
    agentState.expectedEdit.content === activeFile?.content &&
    agentState.expectedEdit.handle === activeFile?.handle &&
    !activeFile?.isModified;
  const canSend = Boolean(
    aiProvider &&
    !busy &&
    status.kind === 'ready' &&
    status.configured &&
    status.enabled &&
    hasLink &&
    isProjectOpen &&
    prompt.trim().length > 0 &&
    prompt.length <= 4_000 &&
    (mode !== 'edit' || editFile),
  );
  const liveDiagnostics =
    stDiagnostics &&
    stDiagnostics.projectSession === projectSession &&
    stDiagnostics.compilerRunId === compilerRunId &&
    stDiagnostics.fileId === useIDEStore.getState().activeFileId &&
    stDiagnostics.file === activeFile?.path
      ? stDiagnostics.diagnostics
      : [];
  const diagnostics = liveDiagnostics.slice(0, 32).map(({ code, line, column }) => ({
    code,
    ...(activeFile?.path ? { path: activeFile.path } : {}),
    ...(line === undefined ? {} : { line }),
    ...(column === undefined ? {} : { column }),
  }));
  const trace = nativeTrace.slice(-32).map((sample) => ({ atMs: sample.uptimeMs, signal: 'runtime.cycles', value: sample.cycles }));

  const send = async () => {
    const current = useIDEStore.getState();
    const currentLink = current.workspaceScenarioLink;
    const file = current.activeFileId ? current.loadedFiles.get(current.activeFileId) : undefined;
    if (
      !aiProvider ||
      !currentLink ||
      currentLink.projectSession !== current.projectSession ||
      !current.isProjectOpen ||
      !canSend ||
      (mode === 'edit' && (!file || file !== editFile))
    )
      return;
    staleReview();
    setAgentState('sending');
    try {
      const sentFile = mode === 'edit' ? file : file && isCandidateSourcePath(file.path) && file.handle ? file : undefined;
      const request: Omit<Parameters<typeof aiProvider.request>[0], 'preparedFor'> = {
        workspaceId: currentLink.workspaceId,
        mode,
        prompt: prompt.trim(),
        locale,
        ...(sentFile ? { activeFile: { fileId: sentFile.id, path: sentFile.path } } : {}),
        ...(mode === 'debug' ? { diagnostics, trace } : {}),
      };
      // The request is for the provider that this window knew when the person pressed Send. It can change while the request waits for a
      // run or a build: then nothing goes, and the person decides whether the text is for the new one (AI-18).
      const { address: known, readAddress } = useAssistantProvider.getState();
      const to = known ?? (await readAddress());
      const response = await projectTurn('assistant', async () => {
        const now = await readAddress();
        // a Cancel until here, from either sidebar, found no request in the main process to stop
        if (useKeptValues.getState().values['assistant.state'] === 'cancelling') return { ok: false, code: 'AI_CANCELLED' };
        if (to === null || now === null) throw new Error('The address of the provider cannot be read');
        if (now !== to) return { ok: false, code: 'AI_CONTEXT_REJECTED', detail: 'provider-changed' };
        const history = historyFor(turns, to);
        return aiProvider.request({
          ...request,
          preparedFor: to, // the main process refuses it when another address is stored by then
          // what the place that opened the Assistant attached (AIX-003): the fields of this same request, never a second context
          ...(mayGoTo(to, chip) ? chip.fields : {}),
          ...(history.length > 0 ? { history } : {}),
        });
      });
      const latest = useIDEStore.getState();
      const latestFile = latest.activeFileId ? latest.loadedFiles.get(latest.activeFileId) : undefined;
      if (
        latest.projectSession !== current.projectSession ||
        latest.compilerRunId !== current.compilerRunId ||
        latest.workspaceScenarioLink?.workspaceId !== currentLink.workspaceId ||
        (mode === 'edit' && (!latestFile || latestFile.id !== file?.id || latestFile.content !== file?.content || latestFile.isModified))
      ) {
        setAgentState('error');
        return;
      }
      const baselineSha256 = mode === 'edit' && file ? await sha256Text(file.content) : undefined;
      const expectedEdit =
        mode === 'edit' && file && baselineSha256
          ? {
              projectSession: current.projectSession,
              compilerRunId: current.compilerRunId,
              workspaceId: currentLink.workspaceId,
              fileId: file.id,
              path: file.path,
              content: file.content,
              handle: file.handle!,
              baselineSha256,
            }
          : undefined;
      const sent = sentFile
        ? {
            workspaceId: currentLink.workspaceId,
            fileId: sentFile.id,
            path: sentFile.path,
            ...(baselineSha256 ? { baselineSha256 } : {}),
          }
        : undefined;
      const presentation = presentAgentResponse(response, sent);
      if (presentation.kind === 'answer' && to !== null) setTurns((previous) => addTurn(previous, prompt.trim(), presentation.answer, to));
      setAgentState({ kind: 'response', presentation, ...(expectedEdit ? { expectedEdit } : {}) });
    } catch {
      setAgentState('error');
    }
  };

  const reviewProposal = async () => {
    const current = useIDEStore.getState();
    const currentLink = current.workspaceScenarioLink;
    const response = typeof agentState === 'object' && agentState.kind === 'response' ? agentState : undefined;
    const expectedEdit = response?.expectedEdit;
    const changes = response?.presentation.kind === 'answer' ? response.presentation.changes : undefined;
    if (
      !candidateChangeSet ||
      !workspaceTests ||
      reviewBusy ||
      !changes ||
      !expectedEdit ||
      !currentLink ||
      currentLink.projectSession !== current.projectSession ||
      expectedEdit.projectSession !== current.projectSession ||
      expectedEdit.compilerRunId !== current.compilerRunId ||
      expectedEdit.workspaceId !== currentLink.workspaceId
    )
      return;
    await reviewProposedChangeSet(changes, currentLink.workspaceId, candidateChangeSet);
  };

  const cancel = async () => {
    if (!aiProvider || agentState !== 'sending') return;
    setAgentState('cancelling');
    staleReview();
    try {
      await cancelProjectTurn('assistant', () => aiProvider.cancel());
    } catch {
      /* the provider request remains authoritative */
    }
  };

  return (
    <div aria-label={t('assistant.region')} role="region">
      <AgentTab
        agentMode={mode}
        setAgentMode={setMode}
        agentPrompt={prompt}
        setAgentPrompt={setPrompt}
        agentState={agentState}
        setAgentState={setAgentState}
        agentStatus={status}
        agentBusy={busy}
        agentCanSend={canSend}
        agentProposalCurrent={proposalCurrent}
        agentEditFile={editFile}
        agentContextFile={contextFile}
        agentDiagnosticCount={diagnostics.length}
        agentTraceCount={trace.length}
        hasCurrentWorkspaceLink={hasLink}
        workspaceTestBusy={reviewBusy}
        chip={chip}
        removeChip={() => setChip(null)}
        chipGoes={chipGoes}
        turnCount={said.length / 2}
        providerChanged={providerChanged}
        newConversation={() => {
          setTurns([]);
          if (!chipGoes) setChip(null);
          setAgentState('idle');
        }}
        promptRef={promptRef}
        refreshAiProvider={() => readStatus(false)}
        sendAgentRequest={send}
        cancelAgentRequest={cancel}
        reviewAgentProposal={reviewProposal}
      />
      <div role="status" aria-live="polite" className="px-3 text-sm">
        {review.kind === 'running' && <p>{t('console.reviewingTheChangeIn')}</p>}
        {review.kind === 'saving' && <p>{t('console.savingReviewedChange')}</p>}
        {review.kind === 'stale' && <p>{t('console.theChangeIsNo')}</p>}
        {review.kind === 'error' && <p>{t('console.theReviewCouldNot')}</p>}
        {review.kind === 'saved' && <p>{t('console.reviewedChangeSavedReview')}</p>}
        {review.kind === 'no-change' && <p>{t('console.proposalNoChange')}</p>}
        {review.kind === 'unsaved' && <p>{t('console.proposalUnsaved', { path: review.path })}</p>}
      </div>
    </div>
  );
}
