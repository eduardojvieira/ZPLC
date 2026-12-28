/**
 * Toolbar Component - Unified Control Bar
 *
 * Single toolbar that handles:
 * - File operations (Save, Export)
 * - Build operations (Compile, Download, View ASM)
 * - Execution mode (Simulate vs Hardware)
 * - Execution controls (Run/Pause/Stop/Step/Reset)
 * - Connection status and settings
 *
 * Uses useDebugController as the single source of truth for all
 * simulation and hardware connection state.
 */

import { useState, useRef, useEffect, useEffectEvent, useSyncExternalStore } from 'react';
import { Settings, Save } from 'lucide-react';
import { useIDEStore } from '../store/useIDEStore';
import { useActiveFileInfo, useToolbarState } from '../store/regionSubscriptions';
import { currentLocale, useT } from '../i18n';
import { compilerMessageText } from '../langsvc/compilerMessageText';
import { bindCommands, publishCommandState, runCommand } from '../commands/bus';
import { withShortcut } from '../commands/shortcutLabels';
import { useDebugController } from '../hooks/useDebugController';
import type { DebugMap } from '../compiler';
import { GeneratedCodeDialog } from './GeneratedCodeDialog';
import {
  isCompileResultCurrent,
  type LastCompileResult,
  nextProgramLoadStateAfterCompile,
  nextProgramLoadStateAfterConnect,
  PROGRAM_LOAD_STATE,
} from './debugSessionState';
import { EXECUTION_MODE, selectRuntimeArtifact, type ExecutionMode } from './runtimeArtifactSelection';
import { OperationalStatusBar } from './OperationalStatusBar';
import { useLearnLayout } from '../store/useLearnLayout';
import { getStatusDisplay } from './programState';
import { CommandBarCenter } from '../shell/CommandBarCenter';
import { generateStructuredText } from './visualToStructuredText';
import { openProjectFiles } from '../editors/useProjectBlocks';
import { downloadBlob } from '../utils/downloadBlob';
import { isWorkspaceTestRunCurrent, presentWorkspaceCompileResult, resolveWorkspaceCompileRoute } from './workspaceTestPresentation';
import { shownProjectBridge } from '../ipc/shownProjectBridge';
import { recordRefusal, refusalWords, useWaitingOperations } from '../ipc/workspaceTurn';
import { useNotifications } from '../store/notifications';
import { subscribeVmInfo, vmInfoNow } from '../store/vmInfo';
import { faultText, locateFault, ProgramFaultError } from '../runtime/programFault';
import { LinkLostError } from '../hooks/boardCommand';
import { StopInterruptedError } from '../runtime/stopErrors';
import { refusalText } from '../runtime/refusalText';
import { activeTransport, useRegisteredPlantTransport } from '../store/useTransport';
import { ExternalNotices } from './ExternalChangePrompt';
import { Notifications } from './Notifications';
import { useDropdownMenu } from './useDropdownMenu';
import { canLinkProjectWorkspace, linkProjectWorkspace, linkRefusal } from '../utils/workspaceTestLink';
import { performHardwareDeploy } from './deployFlow';
import { compareHeldProgram, type HeldProgram } from './heldProgram';
import { boardProgramView, useBoardProgram } from '../store/boardProgram';
import { connectionManager } from '../runtime/connectionManager';
import { boardLeft, confirmDisconnect } from './leaveBoard';
import { confirmReset, confirmStop, needsPhysicalConfirmation, proceedAfterConfirmation } from './physicalActions';
import { RunControls } from './ToolbarRunControls';
import { BuildMenu } from './ToolbarBuildMenu';
import { dismissOffers, focusIfStillOnBar, TOOLBAR_COMMANDS, type ToolbarCommandId } from './toolbarCommands';
import { Button, MenuButton } from '../ui';
import { TargetSelector } from './TargetSelector';
import { runSequence, type RunActions } from './runSequence';
import { planRun, type RunOffer, type RunSituation } from '../runtime/runPlan';
import { saveActiveConfiguration, saveAllDocuments } from '../store/saveAll';
import { saveEditedScenes, sceneToSave } from '../plant/editSession';
import { usePlantChoice } from '../plant/ui/usePlantChoice';
import { useAppSettings } from '../store/useAppSettings';
import { confirmAction } from '../store/actionConfirm';
import { reveal } from '../shell/reveal';
import { useIoModeRuns } from '../store/ioModeStatus';
import { usePlantDocument } from '../store/usePlantDocument';

// =============================================================================
// Types
// =============================================================================

/** How long the notice of a fault waits for the cause; one request to a board waits 1.2 s for its answer. */
const FAULT_CAUSE_WAIT_MS = 3_000;

/** What a build reports to Run's sequence: whether it built, and the located message of the first problem when it did not. */
type BuildOutcome = { ok: true } | { ok: false; message?: string };

/** The saved-first notice (FLW-006) is said once per window: saving before a build writes to disk without an explicit Save. */
let savedFirstNoticeShown = false;

interface ToolbarProps {
  /** Debug controller instance from App */
  debugController: ReturnType<typeof useDebugController>;
}

// =============================================================================
// Main Component
// =============================================================================

export function Toolbar({ debugController }: ToolbarProps) {
  const { t, tn } = useT();
  // A reading page owns the run controls (GDE-006, LRN-041): the bar shows none of its own and no status rail.
  const reading = useLearnLayout((state) => state.reading);
  // While a board is fed the rail stays: its mark and its stop are never off the screen (LNK-008).
  const feeding = useIoModeRuns();
  const {
    addConsoleEntry,
    addCompilerMessage,
    clearCompilerMessages,
    markCompilerMessagesChecked,
    toggleSettings,
    saveFile,
    getActiveFile,
    activeFileId,
    projectSession,
    workspaceScenarioLink,
    hasUnsavedChanges,
  } = useToolbarState();
  const isProjectOpen = useIDEStore((s) => s.isProjectOpen);
  const recordCanonicalWorkspaceBuildEvidence = useIDEStore((s) => s.recordCanonicalWorkspaceBuildEvidence);

  const toggleMpeek = useIDEStore((s) => s.toggleMpeek);
  const boardName = useIDEStore((s) => s.projectConfig?.target?.board);
  // Save all differs from Save when a document other than the active one, or the project configuration, is modified (FLW-005).
  const othersModified = useIDEStore(
    (s) => s.projectConfigDirty || [...s.loadedFiles].some(([id, file]) => file.isModified && id !== s.activeFileId),
  );

  // Destructure debug controller
  const { adapter, vmState, startSimulation, connectHardware, disconnect, loadProgram, getHardwareSystemInfo } = debugController;
  // One transport (PLS-003): the plant session when a plant document registered one, else the program alone.
  // The hook repaints the bar when a plant binds or unbinds and when the plant changes state or slowdown.
  useRegisteredPlantTransport();
  const transport = activeTransport(debugController);

  // Local UI state
  const [executionMode, setExecutionMode] = useState<ExecutionMode>(EXECUTION_MODE.SIMULATE);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isModeTransitioning, setIsModeTransitioning] = useState(false);
  // Run's sequence is in flight: its controls wait, and a second press does nothing (FLW-001).
  const [isRunPreparing, setIsRunPreparing] = useState(false);
  const runInFlightRef = useRef(false);
  // The controller of the latest render: the steps of a sequence outlive the render that started them.
  const controllerRef = useRef(debugController);
  useEffect(() => {
    controllerRef.current = debugController;
  });
  const lastCompileRef = useRef<LastCompileResult | null>(null);
  const [programLoadState, setProgramLoadState] = useState<(typeof PROGRAM_LOAD_STATE)[keyof typeof PROGRAM_LOAD_STATE]>(
    PROGRAM_LOAD_STATE.EMPTY,
  );
  const compileRevisionRef = useRef(0);

  const connectionButtonRef = useRef<HTMLButtonElement>(null);
  const pendingConnectionFocusRef = useRef<boolean | null>(null);
  const executionButtonRef = useRef<HTMLButtonElement>(null);
  const pendingExecutionFocusRef = useRef<'running' | 'paused' | 'stopped' | null>(null);
  // Where the focus was when the action that asked for a focus move started (focusIfStillOnBar).
  const focusOriginRef = useRef<Element | null>(null);
  const uploadInFlightRef = useRef(false);

  const buildMenu = useDropdownMenu();

  // State for generated code dialog
  const [showGeneratedCode, setShowGeneratedCode] = useState(false);
  const [generatedCode, setGeneratedCode] = useState('');
  const [generatedCodeType, setGeneratedCodeType] = useState<'FBD' | 'LD' | 'SFC' | 'ASM'>('ASM');

  // State for last successful compilation result
  const [lastCompileResult, setLastCompileResult] = useState<LastCompileResult | null>(null);

  // What the toolbar shows of the active file: its name and language, not its content (IDE-013)
  const activeFile = useActiveFileInfo();
  const isVisualLanguage = activeFile?.language === 'FBD' || activeFile?.language === 'LD' || activeFile?.language === 'SFC';

  // Derived state from adapter
  const isConnected = adapter?.connected ?? false;
  // With a plant bound the plant session's state decides: it runs in lock-step and leaves the debug controller paused (PLS-003, D-26).
  const plantBound = transport.kind === 'plant';
  const isRunning = plantBound ? transport.state === 'running' : vmState === 'running';
  const isPaused = plantBound ? transport.state === 'paused' || transport.state === 'held' : vmState === 'paused';
  // A simulation that has not started its session is stopped too: Run starts it (FLW-008).
  const isStopped = plantBound
    ? transport.state === 'stopped' || transport.state === 'faulted'
    : vmState === 'idle' || vmState === 'disconnected' || (vmState === 'error' && executionMode === EXECUTION_MODE.SIMULATE);
  const controlsBusy = isConnecting || isUploading || isModeTransitioning || isRunPreparing;
  const hasCurrentCompileResult = useIDEStore((s) => isCompileResultCurrent(lastCompileResult?.compilerRunId ?? null, s.compilerRunId));
  const compilerRunIdNow = useIDEStore((s) => s.compilerRunId);
  const debugMapNow = useIDEStore((s) => s.debug.debugMap);
  // A connection has an adapter of its own. A deploy counts for the connection that confirmed it, and so does what a board said it holds.
  const boardState = useBoardProgram();
  const board = boardProgramView(boardState, adapter, { compilerRunId: compilerRunIdNow, debugMap: debugMapNow });
  const { deployedHere, held } = board;
  const programLoaded =
    executionMode === EXECUTION_MODE.SIMULATE ? programLoadState === PROGRAM_LOAD_STATE.LOADED : board.programLoaded;
  // Read from a ref: a step of Run's sequence runs after the build that made the result, in the same closure.
  const currentCompileResult = () => {
    const result = lastCompileRef.current;
    return result && isCompileResultCurrent(result.compilerRunId, useIDEStore.getState().compilerRunId) ? result : null;
  };
  const storeCompileResult = (result: LastCompileResult) => {
    lastCompileRef.current = result;
    setLastCompileResult(result);
    useBoardProgram.getState().recordBuild({ compilerRunId: result.compilerRunId, debugMap: result.debugMap });
    if (result.debugMap) useIDEStore.setState({ builtProgram: { debugMap: result.debugMap, compilerRunId: result.compilerRunId } });
  };
  useEffect(() => {
    if (isConnecting || pendingConnectionFocusRef.current !== isConnected) return;
    pendingConnectionFocusRef.current = null;
    requestAnimationFrame(() => focusIfStillOnBar(connectionButtonRef.current, focusOriginRef.current));
  }, [isConnected, isConnecting]);

  useEffect(() => {
    const pendingTarget = pendingExecutionFocusRef.current;
    if (!pendingTarget || !{ running: isRunning, paused: isPaused, stopped: isStopped }[pendingTarget]) return;
    // The button is disabled while Run's sequence or a connection is in flight: keep the request until the controls are free.
    if (controlsBusy) return;
    pendingExecutionFocusRef.current = null;
    requestAnimationFrame(() => focusIfStillOnBar(executionButtonRef.current, focusOriginRef.current));
  }, [isPaused, isRunning, isStopped, controlsBusy]);

  // The folder is the main process's: link the project to its workspace as it opens, so that Tests finds it ready (IDE-001).
  useEffect(() => {
    if (isProjectOpen) void linkProjectWorkspace();
  }, [isProjectOpen, projectSession]);

  // The simulator session ends with the project (FLW-008): the bar goes when the project closes, and the session with it.
  const executionModeRef = useRef(executionMode);
  useEffect(() => {
    executionModeRef.current = executionMode;
  });
  // What an offer's button acts on is the state of now, not the render that offered it: a button outlives its render.
  const latestRef = useRef({ handleConnect: async () => {}, handleUpload: async () => {}, handleCompile: async () => {} });
  const offerStateRef = useRef({ executionMode, isConnected, hasCurrentCompileResult, projectSession });
  useEffect(() => {
    offerStateRef.current = { executionMode, isConnected, hasCurrentCompileResult, projectSession };
  });
  // An offer is for the target, the session and the build it was made for; when one changes, the offer is gone.
  useEffect(() => {
    const { items, dismiss } = useNotifications.getState();
    for (const item of items) if (item.kind === 'run' && item.status === 'warning') dismiss(item.id);
  }, [executionMode, isConnected, hasCurrentCompileResult, projectSession]);
  // It is gone too with another connection, and once the step it offers is done: the program is on the board, or runs.
  useEffect(dismissOffers, [adapter]);
  useEffect(() => {
    if (programLoaded || isRunning) dismissOffers();
  }, [programLoaded, isRunning]);
  useEffect(
    () => () => {
      const controller = controllerRef.current;
      if (!useIDEStore.getState().isProjectOpen && executionModeRef.current === EXECUTION_MODE.SIMULATE && controller.adapter) {
        void controller.disconnect();
      }
    },
    [],
  );

  // A program that stopped with a fault says so once, with the cause, the place and the way out (R4-08). A fault of the first scan
  // comes while Run still ends its sequence: it is told after it, so that the notice that stays is not "Running".
  // A board says its state first and the cause when it is asked: the notice waits for it up to a limit, and a later answer completes it.
  const faultNotice = useRef<string | null>(null);
  const faultCauseTold = useRef(false);
  const causeKnown = useSyncExternalStore(subscribeVmInfo, () => vmInfoNow()?.fault !== undefined);
  const [causeLate, setCauseLate] = useState(false);
  useEffect(() => {
    if (vmState !== 'error' || causeKnown) return;
    const limit = setTimeout(() => setCauseLate(true), FAULT_CAUSE_WAIT_MS);
    return () => {
      clearTimeout(limit);
      setCauseLate(false);
    };
  }, [vmState, causeKnown]);
  useEffect(() => {
    const notices = useNotifications.getState();
    const dismissNotice = () => {
      if (faultNotice.current === null) return;
      for (const item of notices.items) if (item.status === 'error' && item.detail === faultNotice.current) notices.dismiss(item.id);
      faultNotice.current = null;
    };
    if (vmState !== 'error') return dismissNotice();
    if (isRunPreparing || !(causeKnown || causeLate)) return;
    if (faultNotice.current !== null && (!causeKnown || faultCauseTold.current)) return;
    dismissNotice();
    faultCauseTold.current = causeKnown;
    const info = (causeKnown ? vmInfoNow() : null) ?? { pc: 0, error: 0, fault: 'unknown' };
    const fault = faultText(locateFault(info, useIDEStore.getState().debug.debugMap), t);
    const reset = t('toolbar.reset.label');
    // While the Terminal has the link nobody asks the board, and a board can also not answer: neither says that there is no cause.
    const why = t(connectionManager.passthroughMode ? 'fault.cause.terminal' : 'fault.cause.noAnswer');
    const detail =
      controllerRef.current.adapter?.type !== 'serial'
        ? t('fault.notice.simulation', { fault })
        : causeKnown
          ? t('fault.notice.board', { fault, reset })
          : t('fault.notice.boardNoCause', { why, reset });
    faultNotice.current = detail;
    notices.report({ kind: 'run', status: 'error', title: t('fault.notice.title'), detail, details: 'output' });
    addConsoleEntry({ type: 'error', message: `${t('fault.notice.title')}. ${detail}`, source: 'runtime' });
  }, [vmState, isRunPreparing, causeKnown, causeLate, addConsoleEntry, t]);

  // ==========================================================================
  // File Operations
  // ==========================================================================

  // The handlers below report their own failure in the console, so buttons and shortcuts start them with `void` and do not wait.
  const handleSaveFile = async () => {
    // With the plant document or the plant map active, Save is the save of its scene (FLW-005); with any other document, that document's.
    const plantScene = sceneToSave(usePlantChoice.getState().shown?.key);
    if (plantScene) {
      const { names, failed } = await saveEditedScenes(plantScene);
      const name = names[0] ?? plantScene;
      useNotifications.getState().report(
        failed.length === 0 && names.length > 0
          ? { kind: 'save', status: 'success', title: t('toolbarMsg.saved', { name }), details: 'output' }
          : {
              kind: 'save',
              status: 'error',
              title: t('toolbarMsg.couldNotSave', { name }),
              detail: failed.length > 0 ? failed.join('; ') : t('toolbarMsg.theFileStaysModified'),
              details: 'output',
              recover: { label: t('toolbarMsg.trySavingAgain'), run: () => void handleSaveFile() },
            },
      );
      return;
    }
    // With a configuration editor active, Save is the save of that configuration (zplc.json, or the plant map's own writer).
    const configuration = await saveActiveConfiguration(usePlantChoice.getState().shown?.key ?? 'project');
    if (configuration === 'nothing') {
      useNotifications.getState().report({ kind: 'save', status: 'success', title: t('studio.flow.saveAll.nothing'), details: 'output' });
      return;
    }
    if (configuration) {
      const { name, saved } = configuration;
      useNotifications.getState().report(
        saved
          ? { kind: 'save', status: 'success', title: t('toolbarMsg.saved', { name }), details: 'output' }
          : {
              kind: 'save',
              status: 'error',
              title: t('toolbarMsg.couldNotSave', { name }),
              detail: t('toolbarMsg.theFileStaysModified'),
              details: 'output',
              recover: { label: t('toolbarMsg.trySavingAgain'), run: () => void handleSaveFile() },
            },
      );
      return;
    }
    if (!activeFile || !activeFileId) {
      addConsoleEntry({ type: 'error', message: t('toolbarMsg.noFileSelectedTo'), source: 'system' });
      return;
    }

    const saved = await saveFile(activeFileId);
    useNotifications.getState().report(
      saved
        ? { kind: 'save', status: 'success', title: t('toolbarMsg.saved', { name: activeFile.name }), details: 'output' }
        : {
            kind: 'save',
            status: 'error',
            title: t('toolbarMsg.couldNotSave', { name: activeFile.name }),
            detail: t('toolbarMsg.theFileStaysModified'),
            details: 'output',
            recover: {
              label: t('toolbarMsg.trySavingAgain'),
              run: () => {
                void handleSaveFile();
              },
            },
          },
    );
  };

  /** Saves every modified document and the configuration; says once per window that a build or a run saved by itself (FLW-006). */
  const saveModified = async (): Promise<void> => {
    const result = await saveAllDocuments();
    if (result.failed.length > 0) throw new Error(t('studio.flow.saveAll.failed', { files: result.failed.join(', ') }));
    if (result.saved > 0 && !savedFirstNoticeShown) {
      savedFirstNoticeShown = true;
      useNotifications.getState().report({
        kind: 'save',
        status: 'info',
        title: t('studio.flow.savedFirst'),
        details: 'output',
        recover: {
          label: t('studio.flow.savedFirst.action'),
          run: () => {
            if (!useIDEStore.getState().showSettings) toggleSettings();
          },
        },
      });
    }
  };

  /** Asks before saving when the preference says Ask (FLW-006); the answer to "Save" saves. */
  const askToSave = async (): Promise<'saved' | 'cancelled'> => {
    const yes = await confirmAction({
      title: t('studio.flow.ask.title'),
      description: t('studio.flow.ask.description'),
      actionLabel: t('studio.flow.ask.action'),
      cancelLabel: t('common.cancel'),
    });
    if (!yes) return 'cancelled';
    await saveModified();
    return 'saved';
  };

  const handleSaveAll = async () => {
    const { saved, failed } = await saveAllDocuments();
    useNotifications.getState().report(
      failed.length > 0
        ? { kind: 'save', status: 'error', title: t('studio.flow.saveAll.failed', { files: failed.join(', ') }), details: 'output' }
        : {
            kind: 'save',
            status: 'success',
            title: saved > 0 ? t('studio.flow.saveAll.saved', { count: saved }) : t('studio.flow.saveAll.nothing'),
            details: 'output',
          },
    );
  };

  // ==========================================================================
  // Transpiler (Visual -> ST)
  // ==========================================================================

  const handleGenerateST = () => {
    const file = getActiveFile();
    if (!file) return;
    addConsoleEntry({
      type: 'info',
      step: true,
      message: t('toolbarMsg.transpilingToStructuredText', { language: file.language }),
      source: 'transpiler',
    });

    const source = generateStructuredText(file, addConsoleEntry, openProjectFiles());
    if (source !== null) {
      addConsoleEntry({
        type: 'success',
        message: t('toolbarMsg.generatedLinesOfStructured', { length: source.split('\n').length }),
        source: 'transpiler',
      });
      setGeneratedCode(source);
      setGeneratedCodeType(file.language as 'FBD' | 'LD' | 'SFC');
      setShowGeneratedCode(true);
    }
  };

  // ==========================================================================
  // Compilation
  // ==========================================================================

  const revealCompileProblems = () => {
    const current = useIDEStore.getState();
    if (current.isConsoleCollapsed) current.toggleConsole();
    current.setActiveConsoleTab('problems');
  };

  /**
   * Builds the saved project. With `quiet` (Run's sequence, FLW-001) the build opens no notice of its own: the one notice of
   * the run names the step, and a failure comes back as a located message instead of a second notice.
   */
  const compileProject = async (quiet: boolean, onWait?: (waits: boolean) => void): Promise<BuildOutcome> => {
    clearCompilerMessages();
    const compilerRunId = useIDEStore.getState().compilerRunId;
    const isCurrentRun = () => useIDEStore.getState().compilerRunId === compilerRunId;
    buildMenu.setOpen(false);

    const workspaceTests = shownProjectBridge(window.electronAPI?.workspaceTests);
    const currentWorkspaceLink = workspaceScenarioLink?.projectSession === projectSession ? workspaceScenarioLink : null;
    const workspaceCompileRoute = resolveWorkspaceCompileRoute({
      isElectronHost: window.electronAPI !== undefined || navigator.userAgent.includes('Electron/'),
      canonicalCompileAvailable: typeof workspaceTests?.compile === 'function',
      isProjectOpen: useIDEStore.getState().isProjectOpen,
      hasCurrentLink: currentWorkspaceLink !== null,
      canLinkProject: canLinkProjectWorkspace(),
      hasUnsavedChanges: hasUnsavedChanges(),
    });

    if (
      workspaceCompileRoute === 'canonical-unavailable' ||
      workspaceCompileRoute === 'link-required' ||
      workspaceCompileRoute === 'save-required'
    ) {
      const current = useIDEStore.getState();
      if (current.isConsoleCollapsed) current.toggleConsole();
      current.setActiveConsoleTab('tests');
      const message =
        workspaceCompileRoute === 'canonical-unavailable'
          ? t('toolbarMsg.savedWorkspaceCompilerIs')
          : workspaceCompileRoute === 'link-required'
            ? t('toolbarMsg.openTestsAndChoose')
            : t('toolbarMsg.saveChangesBeforeBuilding');
      addConsoleEntry({ type: 'error', message, source: 'compiler' });
      addCompilerMessage({ type: 'error', message });
      if (!quiet)
        useNotifications
          .getState()
          .report({ kind: 'build', status: 'error', title: t('toolbarMsg.buildDidNotStart'), detail: message, details: 'tests' });
      return { ok: false, message };
    }

    if (workspaceCompileRoute === 'canonical' && workspaceTests) {
      // The notice opens before the project is linked: the build may wait there for another operation of the project to end.
      const mine = {};
      let cancelRequested = false;
      const cancelling = Promise.withResolvers<null>();
      const notices = useNotifications.getState();
      const operation = quiet
        ? null
        : notices.begin({
            kind: 'build',
            title: t('toolbarMsg.buildingProject'),
            details: 'output',
            cancel: () => {
              cancelRequested = true;
              cancelling.resolve(null);
              void workspaceTests.cancel('compile', mine).catch(() => undefined);
            },
          });
      const finishNotice = (result: Parameters<typeof notices.finish>[1]) => {
        if (operation !== null) notices.finish(operation, result);
      };
      const dismissNotice = () => {
        if (operation !== null) notices.dismiss(operation);
      };
      const cancelledBuild = (): BuildOutcome => {
        addConsoleEntry({ type: 'warning', message: t('toolbarMsg.buildCancelled'), source: 'compiler' });
        finishNotice({
          kind: 'build',
          status: 'cancelled',
          title: t('toolbarMsg.buildCancelled'),
          detail: t('toolbarMsg.noArtifactWasKept'),
          details: 'output',
        });
        return { ok: false };
      };
      const stopWatching = useWaitingOperations.subscribe(({ waiting }) => {
        const waits = waiting.includes('register') || waiting.includes('compile');
        if (operation !== null) notices.advance(operation, t(waits ? 'u2Tests.waiting' : 'toolbarMsg.buildingProject'));
        onWait?.(waits);
      });
      // Build the folder the main process owns, registered afresh for this build: the user never chooses a zplc.json (IDE-001).
      const link = await Promise.race([canLinkProjectWorkspace() ? linkProjectWorkspace() : currentWorkspaceLink, cancelling.promise]);
      if (cancelRequested || !isCurrentRun() || !link) stopWatching();
      if (cancelRequested) return cancelledBuild();
      if (!isCurrentRun()) {
        dismissNotice();
        return { ok: false };
      }
      if (!link) {
        revealCompileProblems();
        const code = canLinkProjectWorkspace() ? linkRefusal() : undefined;
        const message = t(code === undefined || code === 'not-linked' ? 'toolbarMsg.savedWorkspaceCouldNot' : refusalWords(code));
        addConsoleEntry({ type: 'error', message, source: 'compiler' });
        addCompilerMessage({ type: 'error', message });
        markCompilerMessagesChecked();
        finishNotice({ kind: 'build', status: 'error', title: t('toolbarMsg.buildDidNotStart'), detail: message, details: 'problems' });
        return { ok: false, message };
      }
      const workspaceId = link.workspaceId;
      const expected = { projectSession, compilerRunId, workspaceId };
      addConsoleEntry({ type: 'info', message: t('toolbarMsg.buildingSavedWorkspaceLocally'), step: true, source: 'compiler' });
      try {
        const response = await workspaceTests.compile({ workspaceId }, mine);
        const latest = useIDEStore.getState();
        if (!isWorkspaceTestRunCurrent(latest, expected)) {
          dismissNotice();
          return { ok: false };
        }
        const canonical = presentWorkspaceCompileResult(response);
        // each in Problems, and in Output that there are some: a build with warnings alone is a build that passed
        const sayWarnings = () => {
          const { warnings = [] } = canonical;
          for (const { code, message, path, line, column, element } of warnings) {
            // one about a whole file is at its beginning; zplc.json is no file of the editor
            const place =
              path === undefined ? {} : path === 'zplc.json' ? { file: path } : { file: path, line: line ?? 1, column: column ?? 1 };
            addCompilerMessage({ type: 'warning', code, message, ...place, ...(element ? { element } : {}) });
          }
          if (warnings.length > 0)
            addConsoleEntry({ type: 'warning', message: tn('toolbarMsg.buildWarnings', warnings.length), source: 'compiler' });
        };
        if (!canonical.ok) {
          const first = canonical.diagnostics[0];
          // the notice is short: what is wrong; Problems has the rest
          const [words, more] = first ? compilerMessageText(first.message, currentLocale(), first.code).split('\n') : [];
          const located = first
            ? `${
                first.path ? `${first.path}${first.line ? `:${first.line}` : ''}: ` : ''
              }${words}${more ? `. ${t('toolbarMsg.buildFailed.more')}` : ''}`
            : undefined;
          const place = first?.path && first.line ? { path: first.path, line: first.line, column: first.column ?? 1 } : null;
          finishNotice({
            kind: 'build',
            status: 'error',
            title: t('toolbarMsg.buildFailed'),
            details: 'problems',
            detail: located,
            ...(place
              ? {
                  recover: {
                    label: t('toolbarMsg.buildFailed.action'),
                    run: () => void useIDEStore.getState().navigateToCompilerDiagnostic(place.path, place.line, place.column),
                  },
                }
              : {}),
          });
          revealCompileProblems();
          addConsoleEntry({ type: 'error', message: t('toolbarMsg.canonicalWorkspaceBuildFailed'), source: 'compiler' });
          if (canonical.diagnostics.length === 0) {
            addCompilerMessage({ type: 'error', message: t('toolbarMsg.canonicalWorkspaceBuildFailed') });
          }
          for (const diagnostic of canonical.diagnostics) {
            addCompilerMessage({
              type: 'error',
              message: diagnostic.message,
              code: diagnostic.code,
              ...(diagnostic.path ? { file: diagnostic.path } : {}),
              ...(diagnostic.line ? { line: diagnostic.line } : {}),
              ...(diagnostic.column ? { column: diagnostic.column } : {}),
              ...(diagnostic.element ? { element: diagnostic.element } : {}),
            });
          }
          sayWarnings();
          markCompilerMessagesChecked();
          return located === undefined ? { ok: false } : { ok: false, message: located };
        }

        storeCompileResult({
          bytecode: canonical.artifact.bytecode,
          zplcFile: canonical.artifact.zplcFile,
          assembly: canonical.artifact.assembly,
          fileName: `${canonical.summary.name}.zplc`,
          codeSize: canonical.summary.codeSize,
          hasTaskSegment: true,
          taskCount: canonical.summary.taskCount,
          debugMap: canonical.artifact.debugMap as unknown as DebugMap,
          revision: ++compileRevisionRef.current,
          compilerRunId,
        });
        recordCanonicalWorkspaceBuildEvidence({
          projectSession,
          compilerRunId,
          workspaceId,
          zplc: canonical.zplcEvidence,
        });
        setProgramLoadState(nextProgramLoadStateAfterCompile());
        addConsoleEntry({
          type: 'success',
          message: t('toolbarMsg.builtSavedWorkspaceLocally', {
            length: canonical.artifact.zplcFile.length,
            codeSize: canonical.summary.codeSize,
            tasks: tn('toolbarMsg.tasks', canonical.summary.taskCount),
          }),
          source: 'compiler',
        });
        sayWarnings();
        markCompilerMessagesChecked();
        finishNotice({
          kind: 'build',
          status: 'success',
          title: t('toolbarMsg.buildSucceeded'),
          detail: t('toolbarMsg.bytes', {
            name: canonical.summary.name,
            length: canonical.artifact.zplcFile.length,
            value: tn('toolbarMsg.tasks', canonical.summary.taskCount),
          }),
          details: 'output',
        });
        return { ok: true };
      } catch (error) {
        const code = recordRefusal('compile', error);
        const latest = useIDEStore.getState();
        if (!isWorkspaceTestRunCurrent(latest, expected)) {
          dismissNotice();
          return { ok: false };
        }
        if (cancelRequested) return cancelledBuild();
        const message = t(refusalWords(code));
        revealCompileProblems();
        addConsoleEntry({ type: 'error', message: t('toolbarMsg.canonicalWorkspaceBuildFailed'), source: 'compiler' });
        addCompilerMessage({ type: 'error', message });
        markCompilerMessagesChecked();
        finishNotice({ kind: 'build', status: 'error', title: t('toolbarMsg.buildFailed'), detail: message, details: 'problems' });
        return { ok: false, message };
      } finally {
        stopWatching();
      }
    }

    if (!isCurrentRun()) return { ok: false };
    const current = useIDEStore.getState();
    if (current.isConsoleCollapsed) current.toggleConsole();
    current.setActiveConsoleTab('tests');
    const message = t('toolbarMsg.buildRequiresASaved');
    addConsoleEntry({ type: 'error', message, source: 'compiler' });
    addCompilerMessage({ type: 'error', message });
    return { ok: false, message };
  };

  /** Build from the menu, the palette or a shortcut: it follows the save preference and no longer refuses (FLW-006). */
  const handleCompile = async () => {
    buildMenu.setOpen(false);
    if (hasUnsavedChanges()) {
      try {
        if (useAppSettings.getState().settings.saveBeforeRun === 'ask') {
          if ((await askToSave()) === 'cancelled') return;
        } else {
          await saveModified();
        }
      } catch (e) {
        useNotifications.getState().report({
          kind: 'build',
          status: 'error',
          title: t('toolbarMsg.buildDidNotStart'),
          detail: e instanceof Error ? e.message : String(e),
          details: 'output',
        });
        return;
      }
    }
    await sharedBuild(false);
  };
  // The build in flight, Build's or Run's, and the edit it builds: the main process admits one workspace operation at a
  // time, so a second build would be refused (JRN-008).
  const buildInFlightRef = useRef<{ build: Promise<BuildOutcome>; compilerRunId: number } | null>(null);
  /**
   * Builds once for Build and Run together: a build in flight is awaited instead of starting a second one. When an edit
   * came after it started, its outcome is out of date, and the edited program is built once it has ended.
   */
  const sharedBuild = async (quiet: boolean, onWait?: (waits: boolean) => void): Promise<BuildOutcome> => {
    for (let running = buildInFlightRef.current; running; running = buildInFlightRef.current) {
      const outcome = await running.build;
      if (running.compilerRunId === useIDEStore.getState().compilerRunId) return outcome;
      if (buildInFlightRef.current === running) buildInFlightRef.current = null;
    }
    const build = compileProject(quiet, onWait);
    const entry = { build, compilerRunId: useIDEStore.getState().compilerRunId };
    buildInFlightRef.current = entry;
    try {
      return await build;
    } finally {
      if (buildInFlightRef.current === entry) buildInFlightRef.current = null;
    }
  };

  const handleDownloadBytecode = () => {
    const result = currentCompileResult();
    if (!result) {
      addConsoleEntry({ type: 'error', message: t('toolbarMsg.noCurrentCompiledBytecode'), source: 'system' });
      return;
    }
    buildMenu.setOpen(false);

    try {
      downloadBlob(new Blob([new Uint8Array(result.zplcFile).buffer], { type: 'application/octet-stream' }), result.fileName);
      addConsoleEntry({ type: 'success', message: t('toolbarMsg.downloaded', { fileName: result.fileName }), source: 'system' });
    } catch (e) {
      addConsoleEntry({
        type: 'error',
        message: t('toolbarMsg.failedToDownload', { value: e instanceof Error ? e.message : String(e) }),
        source: 'system',
      });
    }
  };

  const handleViewAssembly = () => {
    const result = currentCompileResult();
    if (!result) {
      addConsoleEntry({ type: 'error', message: t('toolbarMsg.noCurrentCompiledCode'), source: 'system' });
      return;
    }
    buildMenu.setOpen(false);
    setGeneratedCode(result.assembly);
    setGeneratedCodeType('ASM');
    setShowGeneratedCode(true);
  };

  // ==========================================================================
  // Connection & Execution
  // ==========================================================================

  /** Live values are on while a simulation runs and off on a board until the person turns them on (FLW-010). */
  const setLiveValues = (on: boolean) => {
    if (useIDEStore.getState().debug.mpeekEnabled !== on) toggleMpeek();
  };

  /** The session is with a board. A simulation ends with its session, so nothing of it is left behind. */
  const onBoard = adapter?.type === 'serial';

  /** A confirmed Stop makes the notice of the one before false, whatever had stopped it from answering. */
  const dismissStopFailure = () => {
    const { items, dismiss } = useNotifications.getState();
    for (const item of items) if (item.title === t('refusal.title.stop')) dismiss(item.id);
  };
  /** A command that the simulation or the board refused, in Output and where a person looks when Output is closed (WE-07). */
  const reportRefusal = (command: 'run' | 'pause' | 'resume' | 'stop' | 'step' | 'reset' | 'modeChange', error: unknown) => {
    // The command did run: what failed is the program, and the notice of its fault says that (R4-08).
    if (error instanceof ProgramFaultError) return;
    if (error instanceof LinkLostError) return; // the notice that the board did not confirm it is there already
    // Another Stop replaced this one: it did not fail, and the Stop that replaced it answers.
    if (command === 'stop' && error instanceof StopInterruptedError) return;
    const detail = refusalText(error, t);
    addConsoleEntry({ type: 'error', message: t(`toolbarMsg.${command}Failed`, { value: detail }), source: 'runtime' });
    useNotifications.getState().report({ kind: 'run', status: 'error', title: t(`refusal.title.${command}`), detail, details: 'output' });
  };

  const handleConnect = async () => {
    if (controlsBusy) return;
    if (isConnected && onBoard && !(await confirmDisconnect(vmState))) return;

    pendingConnectionFocusRef.current = !isConnected;
    focusOriginRef.current = document.activeElement;
    setIsConnecting(true);
    const notices = useNotifications.getState();
    const operation = notices.begin({
      kind: 'connection',
      title: isConnected
        ? t('toolbarMsg.disconnecting')
        : executionMode === 'simulate'
          ? t('toolbarMsg.startingTheSimulator')
          : t('toolbarMsg.connectingToTheDevice'),
      details: 'output',
    });
    try {
      if (isConnected) {
        await disconnect();
        useBoardProgram.getState().forgetBoard(null);
        setProgramLoadState(nextProgramLoadStateAfterConnect());
        notices.finish(operation, { kind: 'connection', status: 'success', title: t('toolbarMsg.disconnected'), details: 'output' });
        return;
      }
      if (executionMode === 'simulate') {
        await startSimulation();
        useBoardProgram.getState().forgetBoard(null);
        setProgramLoadState(nextProgramLoadStateAfterConnect());
        setLiveValues(true);
        addConsoleEntry({ type: 'success', message: t('toolbarMsg.simulatorReady'), source: 'runtime' });
        notices.finish(operation, { kind: 'connection', status: 'success', title: t('toolbarMsg.simulatorReady'), details: 'output' });
      } else {
        await connectHardware();
        useBoardProgram.getState().forgetBoard(null);
        setProgramLoadState(nextProgramLoadStateAfterConnect());
        setLiveValues(false);
        addConsoleEntry({ type: 'success', message: t('toolbarMsg.hardwareConnected'), source: 'runtime' });
        notices.finish(operation, { kind: 'connection', status: 'success', title: t('toolbarMsg.deviceConnected'), details: 'output' });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!msg.toLowerCase().includes('cancelled') && !msg.toLowerCase().includes('canceled') && msg !== 'No serial port selected') {
        addConsoleEntry({ type: 'error', message: t('toolbarMsg.connectionFailed', { msg }), source: 'runtime' });
        notices.finish(operation, {
          kind: 'connection',
          status: 'error',
          title: t('toolbarMsg.connectionFailed2'),
          detail: msg,
          details: 'output',
        });
      } else {
        notices.finish(operation, {
          kind: 'connection',
          status: 'cancelled',
          title: t('toolbarMsg.connectionCancelled'),
          details: 'output',
        });
      }
    } finally {
      setIsConnecting(false);
    }
  };

  /** Changes where Run goes. A running program is asked about first (FLW-007, UX-020): the session ends with the change. */
  const handleExecutionModeChange = async (nextMode: ExecutionMode) => {
    if (nextMode === executionMode || controlsBusy) return;
    const left = onBoard ? boardLeft(vmState) : null;
    if (isRunning || isPaused || left !== null) {
      const yes = await confirmAction({
        title: t('studio.flow.target.change.title'),
        description: left ?? t('studio.flow.target.change.description'),
        actionLabel: t('studio.flow.target.change.action'),
        cancelLabel: t('common.cancel'),
        destructive: true,
      });
      if (!yes) return;
    }

    setIsModeTransitioning(true);
    useBoardProgram.getState().forgetBoard(null);
    setProgramLoadState(nextProgramLoadStateAfterConnect());
    try {
      if (isConnected) {
        await disconnect();
      }
      setExecutionMode(nextMode);
    } catch (e) {
      reportRefusal('modeChange', e);
    } finally {
      setIsModeTransitioning(false);
    }
  };

  const handleUpload = async () => {
    if (executionMode !== EXECUTION_MODE.HARDWARE || controlsBusy || uploadInFlightRef.current) return;
    if (!isConnected) {
      return offerStep('connect');
    }
    const result = currentCompileResult();
    if (!result) return offerStep('build');
    uploadInFlightRef.current = true;
    setIsUploading(true);
    try {
      let deploy: { token: number; epoch: number } | null = null;
      await performHardwareDeploy({
        result,
        running: isRunning || isPaused,
        project: () => {
          const state = useIDEStore.getState();
          return { session: state.projectSession, board: state.projectConfig?.target?.board, name: state.projectConfig?.name ?? null };
        },
        currentResult: currentCompileResult,
        compilerRunId: () => useIDEStore.getState().compilerRunId,
        compileRevision: () => compileRevisionRef.current,
        systemInfo: getHardwareSystemInfo,
        heldProgram: async () => (await adapter?.heldProgram?.()) ?? null,
        loadProgram: (...program) => {
          // neither the program of before nor the new one is certain yet
          if (adapter) deploy = useBoardProgram.getState().beginDeploy(adapter);
          return loadProgram(...program);
        },
        setProgramLoadState: (state) => {
          setProgramLoadState(state);
          if (state === PROGRAM_LOAD_STATE.LOADED && adapter && deploy !== null)
            useBoardProgram.getState().finishDeploy(deploy, adapter, result.debugMap);
        },
        log: addConsoleEntry,
      });
    } finally {
      uploadInFlightRef.current = false;
      setIsUploading(false);
    }
  };

  // ==========================================================================
  // Run (spec 013 FLW-001 to FLW-004, FLW-014): the plan is a pure function of where the project stands; these are its steps.
  // On a board a plan is never more than `run`: a missing step is an offer, and Connect and Deploy stay a person's actions.
  // ==========================================================================

  /** Asks the board which program it holds: one that is the current build is as good as deployed, whoever sent it (FLW-003). */
  const askHeldProgram = async (): Promise<HeldProgram> => {
    const result = currentCompileResult();
    if (!result || !isConnected || !adapter) return 'untold';
    const told = (await adapter.heldProgram?.()) ?? null;
    const held = compareHeldProgram(told, selectRuntimeArtifact(result));
    if (currentCompileResult() !== result) return 'other'; // it was built again meanwhile
    useBoardProgram.getState().recordHeld(adapter, result.compilerRunId, result.debugMap, held, told === null);
    if (held === 'current') {
      const { debug, setDebugMap } = useIDEStore.getState();
      if (debug.debugMap !== result.debugMap) setDebugMap(result.debugMap);
    }
    return held;
  };

  /** The same before Run, Resume or Step: whether the program may go on, or null when the board could not be asked, which is said. */
  const heldForRun = async (command: 'run' | 'resume' | 'step'): Promise<{ held: HeldProgram; loaded: boolean } | null> => {
    // The person can disconnect while the board is asked: that ends the command, and there is nothing to offer.
    const stillConnected = () => !isConnected || controllerRef.current.adapter === adapter;
    runInFlightRef.current = true;
    try {
      const held = await askHeldProgram();
      if (!stillConnected()) return null;
      // what the board said before is worth nothing when it does not say it now: only a deploy that it confirmed in this connection is
      return { held, loaded: held === 'current' || (held === 'untold' && deployedHere) };
    } catch (e) {
      if (stillConnected()) reportRefusal(command, e);
      return null;
    } finally {
      runInFlightRef.current = false;
    }
  };

  // The rail does not say "deploy needed" of a board that holds the current build already: after a new connection, or a build.
  const recogniseHeldProgram = useEffectEvent(async (): Promise<boolean> => {
    if (!isConnected || !adapter) return true;
    // The text shell cannot be asked inside the Terminal; the pass runs again after it closes.
    if (connectionManager.passthroughMode && connectionManager.linkInfo.firmware?.protocol.kind !== 'framed') return false;
    try {
      await askHeldProgram();
      return true;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (executionMode !== EXECUTION_MODE.HARDWARE || !isConnected || !hasCurrentCompileResult || controlsBusy) return;
    if (programLoaded) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pass = async () => {
      if (cancelled) return;
      const answered = await recogniseHeldProgram();
      if (cancelled || answered) return;
      timer = setTimeout(() => void pass(), 150);
    };
    timer = setTimeout(() => void pass(), 0);
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [executionMode, isConnected, adapter, hasCurrentCompileResult, lastCompileResult, controlsBusy, programLoaded]);

  const runSituation = (): RunSituation => ({
    target: executionMode === EXECUTION_MODE.HARDWARE ? 'board' : 'simulation',
    modified: hasUnsavedChanges(),
    saveBeforeRun: useAppSettings.getState().settings.saveBeforeRun,
    buildIsCurrent: currentCompileResult() !== null,
    sessionOpen: isConnected,
    programLoaded,
    state: transport.state,
    plantBound: transport.kind === 'plant',
  });

  /** A refusal is an offer: the notice names the step that is missing and has it as its button (FLW-004). */
  const offerStep = (offer: RunOffer, held: HeldProgram = 'untold') => {
    const offered = { ...offerStateRef.current };
    // The button acts only while what it was offered for still holds, and then through the latest handlers.
    const holds = () => {
      const now = offerStateRef.current;
      return (
        now.executionMode === EXECUTION_MODE.HARDWARE &&
        now.projectSession === offered.projectSession &&
        now.isConnected === offered.isConnected &&
        now.hasCurrentCompileResult === offered.hasCurrentCompileResult
      );
    };
    const actions: Record<RunOffer, () => void> = {
      connect: () => void latestRef.current.handleConnect(),
      build: () => void latestRef.current.handleCompile(),
      deploy: () => void latestRef.current.handleUpload(),
    };
    useNotifications.getState().report({
      kind: 'run',
      status: 'warning',
      title: offer === 'deploy' ? t(`studio.flow.offer.deploy.${held === 'current' ? 'untold' : held}`) : t(`studio.flow.offer.${offer}`),
      details: 'output',
      recover: {
        label: t(`studio.flow.offer.${offer}.action`),
        run: () => {
          if (holds()) actions[offer]();
        },
      },
    });
  };

  /** The controller of the render after a session opened: a sequence that starts the simulator must not load through the old one. */
  const settledController = async () => {
    for (let attempt = 0; attempt < 50 && !controllerRef.current.adapter; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    return controllerRef.current;
  };

  /**
   * With the plant document open, the panel binds its session once the simulator has a session and the program is loaded, and binds
   * it again when either changes. Run waits for that transport to be registered and to stay the same for four ticks (100 ms) (at most 3 s),
   * so
   * that it does not drive the program alone and then race the re-bind (PLS-003).
   */
  const settlePlantTransport = async () => {
    if (!usePlantDocument.getState().open) return;
    let last: unknown;
    let stable = 0;
    for (let waited = 0; waited < 3000 && stable < 4; waited += 25) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      const now = activeTransport(controllerRef.current);
      const same = now.kind === 'plant' && now === last;
      stable = same ? stable + 1 : 0;
      last = now;
    }
  };

  useEffect(() => {
    latestRef.current = { handleConnect, handleUpload, handleCompile };
  });

  /** The simulation target runs on the simulator only: a session that is a board is refused, whatever the interface shows. */
  const onSimulator = () => executionModeRef.current === EXECUTION_MODE.SIMULATE && controllerRef.current.adapter?.type !== 'serial';
  const requireSimulator = (startedIn: number) => {
    const state = useIDEStore.getState();
    if (!state.isProjectOpen || state.projectSession !== startedIn) throw new Error(t('studio.flow.projectChanged'));
    if (!onSimulator()) throw new Error(t('studio.flow.notSimulator'));
  };
  const startedInRef = useRef(0);

  const runActions: RunActions = {
    save: async () => {
      await saveModified();
      return true;
    },
    askToSave,
    build: async (onWait) => {
      const outcome = await sharedBuild(true, onWait);
      if (outcome.ok) return true;
      reveal('buildFailed');
      if (outcome.message !== undefined) throw new Error(outcome.message);
      return false;
    },
    startSimulator: async () => {
      requireSimulator(startedInRef.current);
      await startSimulation();
      requireSimulator(startedInRef.current);
      setProgramLoadState(nextProgramLoadStateAfterConnect());
      setLiveValues(true);
      addConsoleEntry({ type: 'success', message: t('toolbarMsg.simulatorReady'), source: 'runtime' });
    },
    load: async () => {
      requireSimulator(startedInRef.current);
      const result = currentCompileResult();
      if (!result) throw new Error(t('toolbarMsg.noCompiledBytecodeCompile'));
      const controller = await settledController();
      requireSimulator(startedInRef.current);
      try {
        await controller.loadProgram(selectRuntimeArtifact({ bytecode: result.bytecode, zplcFile: result.zplcFile }), result.debugMap);
      } catch (e) {
        const message = refusalText(e, t);
        addConsoleEntry({ type: 'error', message: t('toolbarMsg.failedToLoad', { value: message }), source: 'runtime' });
        throw e;
      }
      if (!isCompileResultCurrent(result.compilerRunId, useIDEStore.getState().compilerRunId)) {
        setProgramLoadState(PROGRAM_LOAD_STATE.EMPTY);
        addConsoleEntry({ type: 'warning', message: t('toolbarMsg.simulatorReceivedAnEarlier'), source: 'runtime' });
        throw new Error(t('toolbarMsg.simulatorReceivedAnEarlier'));
      }
      setProgramLoadState(PROGRAM_LOAD_STATE.LOADED);
    },
    run: async () => {
      requireSimulator(startedInRef.current);
      await settlePlantTransport();
      requireSimulator(startedInRef.current);
      await activeTransport(controllerRef.current).run();
      addConsoleEntry({ type: 'info', message: t('toolbarMsg.executionStarted'), step: true, source: 'runtime' });
    },
    // The session is ready and nothing has scanned: the next Step runs the first scan.
    holdBeforeFirstScan: async () => undefined,
  };

  /** Runs the steps of a simulation plan under one notice. */
  const executeSteps = async (plan: Extract<ReturnType<typeof planRun>, { kind: 'steps' }>, keyboardInitiated: boolean) => {
    runInFlightRef.current = true;
    startedInRef.current = useIDEStore.getState().projectSession;
    setIsRunPreparing(true);
    pendingExecutionFocusRef.current = keyboardInitiated ? 'running' : null;
    focusOriginRef.current = document.activeElement;
    const notices = useNotifications.getState();
    try {
      const outcome = await runSequence(
        plan,
        runActions,
        {
          begin: (title, onCancel) => notices.begin({ kind: 'run', title, details: 'output', cancel: onCancel }),
          advance: (id, step) => notices.advance(id, step),
          finish: (id, result) => notices.finish(id, result),
        },
        { plantBound: transport.kind === 'plant' },
      );
      if (outcome !== 'done') pendingExecutionFocusRef.current = null;
    } finally {
      runInFlightRef.current = false;
      setIsRunPreparing(false);
    }
  };

  const handleStart = async (keyboardInitiated = false) => {
    if (controlsBusy || runInFlightRef.current) return;
    const board = executionMode === EXECUTION_MODE.HARDWARE ? await heldForRun('run') : undefined;
    if (board === null) return;
    const plan = planRun(board ? { ...runSituation(), programLoaded: board.loaded } : runSituation(), 'run');
    if (plan.kind === 'offer') return offerStep(plan.offer, board?.held);
    if (plan.kind === 'nothing') return;
    if (executionMode === EXECUTION_MODE.SIMULATE) return executeSteps(plan, keyboardInitiated);

    // A board: the plan is `run` alone, and the program is on the board already.
    pendingExecutionFocusRef.current = keyboardInitiated ? 'running' : null;
    focusOriginRef.current = document.activeElement;
    try {
      await transport.run();
      addConsoleEntry({ type: 'info', message: t('toolbarMsg.executionStarted'), step: true, source: 'runtime' });
    } catch (e) {
      pendingExecutionFocusRef.current = null;
      reportRefusal('run', e);
    }
  };

  /** "Rebuild and restart" (FLW-012): in simulation the program stops, is saved, built, loaded and run again; a board gets it. */
  const handleRebuildAndRestart = async () => {
    if (controlsBusy || runInFlightRef.current) return;
    const plan = planRun(runSituation(), 'rebuildAndRestart');
    if (plan.kind === 'offer') return offerStep(plan.offer);
    if (plan.kind !== 'steps') return;
    if (isRunning || isPaused) {
      await transport.stop();
      dismissStopFailure();
    }
    await executeSteps(plan, false);
  };

  /** "Restart the simulator" (FLW-008): a new session; the program is loaded again by the next Run. */
  const handleRestartSimulator = async () => {
    if (executionMode !== EXECUTION_MODE.SIMULATE || controlsBusy) return;
    setIsConnecting(true);
    try {
      await startSimulation();
      useBoardProgram.getState().forgetBoard(null);
      setProgramLoadState(nextProgramLoadStateAfterConnect());
      setLiveValues(true);
      useNotifications
        .getState()
        .report({ kind: 'connection', status: 'success', title: t('studio.flow.simulatorRestarted'), details: 'output' });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      addConsoleEntry({ type: 'error', message: t('toolbarMsg.connectionFailed', { msg }), source: 'runtime' });
    } finally {
      setIsConnecting(false);
    }
  };

  const handlePause = async (keyboardInitiated = false) => {
    if (controlsBusy) return;
    pendingExecutionFocusRef.current = keyboardInitiated ? 'paused' : null;
    focusOriginRef.current = document.activeElement;
    try {
      await transport.pause();
      addConsoleEntry({
        type: 'info',
        message: t('toolbarMsg.pausedAtCycle', { value: vmInfoNow()?.cycles || 0 }),
        step: true,
        source: 'runtime',
      });
    } catch (e) {
      pendingExecutionFocusRef.current = null;
      reportRefusal('pause', e);
    }
  };

  // A paused simulation resumes whatever the state of the build; a board only runs the current build, once it holds it (UX-020, P7).
  const refusesToGoOn = async (command: 'resume' | 'step') => {
    if (executionMode === EXECUTION_MODE.SIMULATE) return false;
    const board = await heldForRun(command);
    if (!board) return true;
    if (currentCompileResult() && board.loaded) return false;
    offerStep(currentCompileResult() ? 'deploy' : 'build', board.held);
    return true;
  };

  const handleResume = async (keyboardInitiated = false) => {
    if (controlsBusy || runInFlightRef.current) return;
    if (await refusesToGoOn('resume')) return;
    pendingExecutionFocusRef.current = keyboardInitiated ? 'running' : null;
    focusOriginRef.current = document.activeElement;
    try {
      await transport.run();
      addConsoleEntry({ type: 'info', message: t('toolbarMsg.resumed'), step: true, source: 'runtime' });
    } catch (e) {
      pendingExecutionFocusRef.current = null;
      reportRefusal('resume', e);
    }
  };

  const handleStop = async () => {
    const origin = document.activeElement;
    if (controlsBusy || !(await proceedAfterConfirmation(executionMode, confirmStop))) return;
    // The Stop button leaves the bar with the run: a focus that was on the bar goes to Run. One in the editor stays there.
    pendingExecutionFocusRef.current = origin?.closest('[role="toolbar"]') ? 'stopped' : null;
    focusOriginRef.current = origin;
    await stopTransport(transport);
  };

  // The simulation belongs to the project that started it (JRN-008): every change of the open project (open, a lesson's
  // copy, new) moves projectSession, and the simulation the old project left running stops as Stop stops it. The store
  // calls this before React repaints, so the transport is still the old project's, a plant session included. A close
  // unmounts the bar, whose cleanup above ends the whole session (FLW-008): a stop racing that disconnect would only fail.
  const stopTransportRef = useRef<(target: typeof transport) => Promise<void>>(async () => undefined);
  useEffect(
    () =>
      useIDEStore.subscribe((state, previous) => {
        if (state.projectSession === previous.projectSession || !state.isProjectOpen) return;
        if (!onSimulator()) return; // a board, whatever the bar's target says, is never stopped here
        const running = activeTransport(controllerRef.current);
        if (running.state === 'running' || running.state === 'paused' || running.state === 'held') void stopTransportRef.current(running);
      }),
    [],
  );

  const stopTransport = async (target: typeof transport) => {
    try {
      await target.stop();
      dismissStopFailure();
      addConsoleEntry({ type: 'info', message: t('toolbarMsg.stopped'), step: true, source: 'runtime' });
    } catch (e) {
      pendingExecutionFocusRef.current = null;
      reportRefusal('stop', e);
    }
  };
  useEffect(() => {
    stopTransportRef.current = stopTransport;
  });

  const stepOnce = async () => {
    try {
      await transport.step();
    } catch (e) {
      reportRefusal('step', e);
    }
  };

  /**
   * Step. From paused it is the transport's. From stopped in simulation it prepares the session as Run does and holds before
   * the first scan (FLW-002); when nothing is left to prepare it runs that scan. On a board it needs the program deployed.
   */
  const handleStep = async () => {
    if (controlsBusy || runInFlightRef.current) return;
    if (isPaused) {
      if (await refusesToGoOn('step')) return;
      return stepOnce();
    }
    const board = executionMode === EXECUTION_MODE.HARDWARE ? await heldForRun('step') : undefined;
    if (board === null) return;
    const plan = planRun(board ? { ...runSituation(), programLoaded: board.loaded } : runSituation(), 'step');
    if (plan.kind === 'offer') return offerStep(plan.offer, board?.held);
    if (plan.kind !== 'steps') return;
    if (executionMode === EXECUTION_MODE.HARDWARE || (plan.steps.length === 1 && plan.steps[0] === 'holdBeforeFirstScan'))
      return stepOnce();
    return executeSteps(plan, false);
  };

  const handleReset = async () => {
    if (controlsBusy || !(await proceedAfterConfirmation(executionMode, confirmReset))) return;
    try {
      await transport.reset();
      addConsoleEntry({
        type: 'info',
        message: t(needsPhysicalConfirmation(executionMode) ? 'toolbarMsg.reset' : 'toolbarMsg.resetSimulation'),
        step: true,
        source: 'runtime',
      });
    } catch (e) {
      reportRefusal('reset', e);
    }
  };

  // ==========================================================================
  // Commands (UX-015): the registry binds the keyboard, the application menu and the palette to the handlers above.
  // Industrial-critical: operators need fast reactions. Each command keeps the guard its keyboard shortcut always had;
  // physical ones (connect, deploy, run, pause, stop, step, reset) are the same actions as the buttons, with the same
  // confirmation, and the menu or palette adds no way around them.
  // ==========================================================================

  const runToolbarCommand = useEffectEvent((id: ToolbarCommandId) => {
    const handlers: Record<ToolbarCommandId, () => void | Promise<void>> = {
      'file.save': handleSaveFile,
      'file.saveAll': handleSaveAll,
      'build.compile': handleCompile,
      'build.generateSt': () => {
        if (isVisualLanguage) handleGenerateST();
      },
      'build.downloadProgram': handleDownloadBytecode,
      'build.viewAssembly': handleViewAssembly,
      'online.simulation': () => handleExecutionModeChange(EXECUTION_MODE.SIMULATE),
      'online.hardware': () => handleExecutionModeChange(EXECUTION_MODE.HARDWARE),
      // Connect and Disconnect belong to a board: the simulator session is Studio's concern (FLW-008).
      'online.connect': () => {
        if (executionMode === EXECUTION_MODE.HARDWARE && !isConnected) return handleConnect();
      },
      'online.disconnect': () => {
        if (executionMode === EXECUTION_MODE.HARDWARE && isConnected) return handleConnect();
      },
      'online.deploy': handleUpload,
      'online.restartSimulator': handleRestartSimulator,
      'debug.rebuildAndRestart': handleRebuildAndRestart,
      // Already running: nothing to do. Paused: resume. Otherwise start.
      'debug.run': () => {
        if (isRunning) return;
        if (isPaused) return handleResume(true);
        return handleStart(true);
      },
      'debug.pause': () => {
        if (isRunning) return handlePause(true);
      },
      'debug.stop': () => {
        if (isRunning || isPaused) return handleStop();
      },
      'debug.step': () => {
        if (isPaused || isStopped) return handleStep();
      },
      'debug.reset': () => {
        if (isConnected) return handleReset();
      },
      'debug.liveValues': () => {
        if (isConnected) toggleMpeek();
      },
    };
    return handlers[id]();
  });

  useEffect(() => bindCommands(Object.fromEntries(TOOLBAR_COMMANDS.map((id) => [id, () => runToolbarCommand(id)]))), []);

  // What the registry's rules need to know about the toolbar: the menu and the palette offer a command only when it can work.
  useEffect(() => {
    publishCommandState({
      hasActiveFile: activeFile !== null,
      visualFile: isVisualLanguage,
      mode: executionMode,
      connected: isConnected,
      vmState,
      compiled: hasCurrentCompileResult,
      busy: controlsBusy,
    });
  }, [activeFile, isVisualLanguage, executionMode, isConnected, vmState, hasCurrentCompileResult, controlsBusy]);
  useEffect(
    () => () =>
      publishCommandState({ hasActiveFile: false, visualFile: false, connected: false, vmState: 'idle', compiled: false, busy: false }),
    [],
  );

  // ==========================================================================
  // Render Helpers
  // ==========================================================================

  const status = getStatusDisplay(
    {
      isConnected,
      vmState,
      executionMode,
      programLoaded,
      otherProgram: held === 'other',
      currentBuild: hasCurrentCompileResult,
      anyBuild: lastCompileResult !== null,
    },
    t,
  );

  // Check if running in Electron on macOS
  const isElectronMac = typeof window !== 'undefined' && window.electronAPI?.isElectron && window.electronAPI?.platform === 'darwin';

  // ==========================================================================
  // Render
  // ==========================================================================

  // Every notice of the window stands in the status rail, or in a row of its own over a reading page, which has no rail (ST-09).
  const notices = (
    <>
      <Notifications />
      <ExternalNotices />
    </>
  );

  return (
    <>
      <div
        role="toolbar"
        data-command-bar
        aria-label={t('toolbar.label')}
        className={
          `h-12 bg-[var(--color-surface-800)] border-b border-[var(--color-surface-600)] flex items-center px-3 ` +
          `gap-1.5 ${isElectronMac ? 'pl-20' : ''}`
        }
      >
        {/* Logo */}
        <div className="flex items-center gap-2 mr-2">
          <div
            className={
              'w-7 h-7 bg-[var(--color-accent-blue)] rounded flex items-center justify-center font-bold ' +
              'text-[var(--color-on-accent)] text-xs'
            }
          >
            {t('toolbar.brandInitial')}
          </div>
          <span className="font-semibold text-[var(--color-surface-100)] text-sm hidden sm:inline">{t('toolbar.brand')}</span>
        </div>

        {/* Separator */}
        <div className="w-px h-6 bg-[var(--color-surface-600)]" />

        {/* Save: one control; Save all joins it when it would save more than the active file (FLW-005) */}
        {othersModified ? (
          <MenuButton
            label={withShortcut(t('toolbar.save.label'), 'file.save')}
            data-command-exempt="opens the Save menu: file.save, file.saveAll"
            variant="bare"
            size="sm"
            className="focus-ring p-2 rounded hover:bg-[var(--color-surface-700)] text-[var(--color-surface-200)]"
            items={[
              {
                id: 'save',
                label: t('toolbar.save.label'),
                command: 'file.save',
                disabled: !activeFile,
                onSelect: () => void handleSaveFile(),
              },
              { id: 'saveAll', label: t('studio.flow.saveAll.label'), command: 'file.saveAll', onSelect: () => void handleSaveAll() },
            ]}
          >
            <Save size={18} aria-hidden="true" />
          </MenuButton>
        ) : (
          <Button
            variant="bare"
            type="button"
            onClick={() => {
              void handleSaveFile();
            }}
            disabled={!activeFile}
            className={
              'focus-ring p-2 rounded hover:bg-[var(--color-surface-700)] text-[var(--color-surface-200)] disabled:opacity-40 ' +
              'disabled:cursor-not-allowed transition-colors'
            }
            aria-label={withShortcut(t('toolbar.save.label'), 'file.save')}
            tooltip={withShortcut(t('toolbar.save.title'), 'file.save')}
            data-command="file.save"
          >
            <Save size={18} />
          </Button>
        )}

        {/* Separator */}
        <div className="w-px h-6 bg-[var(--color-surface-600)]" />

        <BuildMenu
          menu={buildMenu}
          onCompile={() => {
            void handleCompile();
          }}
          onGenerateSt={isVisualLanguage ? handleGenerateST : undefined}
          onDownloadBytecode={handleDownloadBytecode}
          onViewAssembly={handleViewAssembly}
          hasCurrentCompileResult={hasCurrentCompileResult}
        />

        <TargetSelector
          mode={executionMode}
          boardName={boardName}
          degraded={adapter?.type === 'wasm'}
          onChange={(mode) => {
            void handleExecutionModeChange(mode);
          }}
          onChangeBoard={() => {
            runCommand('project.target');
          }}
        />

        {/* Separator */}
        <div className="w-px h-6 bg-[var(--color-surface-600)]" />

        {!reading && (
          <RunControls
            executionMode={executionMode}
            isConnected={isConnected}
            isConnecting={isConnecting}
            isUploading={isUploading}
            controlsBusy={controlsBusy}
            hasCurrentCompileResult={hasCurrentCompileResult}
            isRunning={isRunning}
            isPaused={isPaused}
            isStopped={isStopped}
            connectionButtonRef={connectionButtonRef}
            executionButtonRef={executionButtonRef}
            onConnect={handleConnect}
            onUpload={handleUpload}
            onStart={handleStart}
            onPause={handlePause}
            onResume={handleResume}
            onStep={handleStep}
            onStop={handleStop}
            onReset={handleReset}
          />
        )}

        <CommandBarCenter />

        {/* Preferences; Project settings opens from the root of the navigator (SHL-011) */}
        <Button
          variant="bare"
          type="button"
          onClick={() => runCommand('file.preferences')}
          className={
            'focus-ring p-1.5 rounded hover:bg-[var(--color-surface-700)] text-[var(--color-surface-200)] transition-colors ' +
            'max-[1100px]:hidden'
          }
          aria-label={t('preferences.title')}
          tooltip={t('preferences.title')}
          data-command="file.preferences"
        >
          <Settings size={16} />
        </Button>

        {/* Generated Code Dialog */}
        <GeneratedCodeDialog
          isOpen={showGeneratedCode}
          onClose={() => setShowGeneratedCode(false)}
          sourceLanguage={generatedCodeType}
          generatedCode={generatedCode}
        />
      </div>
      {reading && !feeding ? (
        <div className="bg-[var(--color-surface-900)] px-3 py-1.5 empty:hidden">{notices}</div>
      ) : (
        <OperationalStatusBar
          mode={executionMode}
          adapterType={adapter?.type ?? null}
          connected={isConnected}
          status={status}
          connecting={isConnecting}
          faulted={vmState === 'error'}
          notices={notices}
        />
      )}
    </>
  );
}

export default Toolbar;
