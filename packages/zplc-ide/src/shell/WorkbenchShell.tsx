/**
 * The regions of the workbench under the command bar (UX-011): the activity rail, the primary sidebar, the editor area
 * over the results panel, and the secondary sidebar, with a separator between each pair (UX-017). The sidebars collapse
 * rather than unmount their panels, so a layout saved with one hidden comes back the same.
 */
import { useEffect, useRef, type ComponentType } from 'react';
import { Group, Panel, useGroupCallbackRef, usePanelCallbackRef, type PanelSize } from 'react-resizable-panels';
import { useCollapsible } from './useCollapsible';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { LearnHome } from '../components/LearnHome';
import { LearnReadingView } from '../components/LearnReadingView';
import { PanelSeparator } from '../components/PanelSeparator';
import { useT } from '../i18n';
import type { DebugController } from '../hooks/useDebugController';
import { openLearnHome, useLearnUi } from '../learn/learnUi';
import { useIDEStore } from '../store/useIDEStore';
import { useLearnLayout } from '../store/useLearnLayout';
import { usePlantDocument } from '../store/usePlantDocument';
import { lessonSurface, startShellRouting } from './shellRouting';
import { toggleMaximise, useShellLayout } from '../store/useShellLayout';
import { bindCommands } from '../commands/bus';
import { onLayoutSizesReset, useShellLayoutSizes, useWorkspaceLayout } from '../utils/layoutStorage';
import { workspaceLayoutFrom } from '../utils/sessionState';
import { ActivityRail } from './ActivityRail';
import { PrimarySidebar, SecondarySidebar } from './Sidebars';
import { claimLostFocus } from './claimLostFocus';
import { COMPACT_MAX_WIDTH, useShellDensity } from './shellDensity';
import { useSecondaryView } from './useSelection';

interface WorkbenchShellProps {
  EditorArea: ComponentType<{ debugController?: DebugController }>;
  Console: ComponentType<{ debugController: DebugController }>;
  debugController: DebugController;
}

/** An open dialog, menu or list takes Escape first (SHL-007); the shell leaves maximise only when none is open. */
const OPEN_OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [aria-modal="true"]';

export function WorkbenchShell({ EditorArea, Console, debugController }: WorkbenchShellProps) {
  const { t } = useT();
  const density = useShellDensity();
  const { activityView, primaryVisible, secondaryVisible, showActivity, setPrimaryVisible, setSecondaryVisible } = useShellLayout();
  const isConsoleCollapsed = useIDEStore((s) => s.isConsoleCollapsed);
  const learnHomeOpen = useLearnUi((s) => s.homeOpen);
  const lessonWorkspace = useLearnUi((s) => s.workspace);
  const sessionLayout = useIDEStore((s) => s.sessionLayout);
  const setSessionLayout = useIDEStore((s) => s.setSessionLayout);
  const projectSession = useIDEStore((s) => s.projectSession);
  const { defaultLayout, onLayoutChanged } = useWorkspaceLayout();
  const shellSizes = useShellLayoutSizes();
  const maximised = useShellLayout((state) => state.maximised);
  const reading = useLearnLayout((state) => state.reading);
  const returnFocus = useLearnLayout((state) => state.returnFocus);
  // The page closed for the Guide: the focus goes there now that the workbench is out of inert (Chromium refuses it before).
  useEffect(() => {
    if (reading || !returnFocus) return;
    useLearnLayout.setState({ returnFocus: false });
    document.getElementById('learn-title')?.focus();
  }, [reading, returnFocus]);

  const [consolePanel, setConsolePanel] = usePanelCallbackRef();
  const [groupPanel, setGroupPanel] = useGroupCallbackRef();
  const [shellGroup, setShellGroup] = useGroupCallbackRef();
  const [primaryPanel, setPrimaryPanel] = usePanelCallbackRef();
  const [secondaryPanel, setSecondaryPanel] = usePanelCallbackRef();

  // The Welcome screen closes with the button that opened the project, so the focus would fall to the page body (UX-025, UX-028): it goes
  // to the editor region.
  const editorRegion = useRef<HTMLElement>(null);
  useEffect(() => {
    claimLostFocus(editorRegion.current, document.activeElement, document.body);
  }, []);

  // SHL-007: the command, and Escape when nothing else is open that would use it.
  useEffect(() => bindCommands({ 'view.maximiseDocument': toggleMaximise }), []);
  useEffect(() => {
    if (!maximised) return undefined;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector(OPEN_OVERLAY)) return;
      event.preventDefault();
      toggleMaximise();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [maximised]);

  // A request for the lessons, the explorer or the inspector, made by name as a console tab, shows that view.
  useEffect(
    () => startShellRouting(useIDEStore, () => ({ ...useShellLayout.getState(), showPlant: () => usePlantDocument.getState().show() })),
    [],
  );

  // A project that opens while the workbench is already showing brings its own split; the first one is the group's default.
  useEffect(() => {
    const layout = useIDEStore.getState().sessionLayout;
    if (groupPanel && layout) groupPanel.setLayout(layout);
  }, [groupPanel, projectSession]);

  useEffect(() => {
    if (!consolePanel) return;
    if (isConsoleCollapsed) consolePanel.collapse();
    else consolePanel.expand();
  }, [isConsoleCollapsed, consolePanel]);

  // Reset layout (SHL-015): the panels on screen take their default sizes; the stored sizes were removed by the command.
  useEffect(
    () =>
      onLayoutSizesReset(() => {
        // After the visibility effects have shown or hidden the sidebars, so that a hidden one is not opened by the resize.
        window.setTimeout(() => {
          for (const [panel, size] of [
            [primaryPanel, '280px'],
            [secondaryPanel, '280px'],
            [consolePanel, '28%'],
          ] as const)
            if (panel && !panel.isCollapsed()) panel.resize(size);
        }, 0);
      }),
    [primaryPanel, secondaryPanel, consolePanel],
  );

  useCollapsible(primaryPanel, primaryVisible);
  useCollapsible(secondaryPanel, secondaryVisible);

  // The lesson moves to the secondary sidebar when the rail leaves Learn (LRN-004); that sidebar opens then, so the lesson never hides.
  const lessonBeside = lessonSurface(activityView, lessonWorkspace !== null && lessonWorkspace.session === projectSession) === 'secondary';
  // A compact window has no room for it: the lesson takes the primary sidebar. With more room again it is beside the editor, as wide as it
  // was, and the primary sidebar hides if the lesson had hidden it (R4 SU-26).
  const shownForCompact = useRef(false);
  useEffect(() => {
    const layout = useShellLayout.getState();
    if (!lessonBeside || layout.maximised) return;
    if (density === 'compact') {
      shownForCompact.current = layout.lessonHidPrimary;
      layout.setPrimaryVisible(true);
      useSecondaryView.getState().setInPrimary(true);
      return;
    }
    layout.setSecondaryVisible(true);
    if (shownForCompact.current && layout.activityView === 'learn') layout.hidePrimaryForLesson();
    shownForCompact.current = false;
  }, [lessonBeside, density]);

  // A lesson on the Learn activity leaves the primary sidebar nothing to show (the lesson is the Guide beside the editor, `LearnBody`
  // an empty region), so the lesson layout hides it and the editor and the plant get its width (UXV F-029). The rail still opens it;
  // the compact shell keeps it, as it holds the Guide there. It is hidden once per lesson, so a sidebar the person opened stays open
  // through Restore the starter; leaving the lesson brings back only what was hidden here and the person has not changed since. While a
  // lesson starts (`starting`) its project opens before its workspace is set: that gap is not the lesson being left.
  const lessonOpen = lessonWorkspace !== null && lessonWorkspace.session === projectSession;
  const lessonStarting = useLearnUi((s) => s.starting);
  const handledLesson = useRef<string | null>(null);
  useEffect(() => {
    const layout = useShellLayout.getState();
    if (lessonOpen && lessonWorkspace.lessonId !== handledLesson.current) {
      handledLesson.current = lessonWorkspace.lessonId;
      if (layout.activityView === 'learn' && density !== 'compact' && !layout.maximised) layout.hidePrimaryForLesson();
    } else if (!lessonOpen && !lessonStarting) {
      handledLesson.current = null;
      layout.showPrimaryAfterLesson();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on the lesson opening and closing only, so the rail can open it again
  }, [lessonOpen, lessonWorkspace, lessonStarting]);

  // A window as narrow as the minimum has no room for the secondary sidebar (UX-023); it can be shown again from the View menu.
  // It hides once the panels are laid out for the new width: hidden before, it was remembered 209 px wide, its share of the narrow window.
  const wasRegular = useRef(false);
  useEffect(() => {
    const hide = () => useShellLayout.getState().setSecondaryVisible(false);
    if (density !== 'compact') wasRegular.current = true;
    else if (!wasRegular.current) hide();
    else {
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(hide);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [density]);

  const follow =
    (visible: boolean, set: (visible: boolean) => void) =>
    (size: PanelSize): void => {
      const shown = size.inPixels > 0;
      if (shown !== visible) set(shown);
    };

  return (
    <div className="relative flex min-h-0 flex-1 ledger-workspace">
      {/* A reading page covers the whole workbench (GDE-006): what is under it leaves the tab order, and stays mounted. */}
      <div inert={reading} className="flex min-h-0 min-w-0 flex-1">
        <span role="status" className="sr-only">
          {maximised ? t('studio.document.maximised') : ''}
        </span>
        <ActivityRail
          active={activityView}
          density={density}
          onSelect={(view) => {
            if (view === 'tests') {
              showActivity('tests');
              useIDEStore.getState().setActiveConsoleTab('tests');
              if (useIDEStore.getState().isConsoleCollapsed) useIDEStore.getState().toggleConsole();
            } else if (view === 'learn') openLearnHome();
            else showActivity(view);
          }}
        />
        <Group
          orientation="horizontal"
          className="h-full min-w-0 flex-1"
          defaultLayout={shellSizes.defaultLayout}
          groupRef={setShellGroup}
          onLayoutChanged={shellSizes.onLayoutChanged}
        >
          <Panel
            id="primary"
            panelRef={setPrimaryPanel}
            defaultSize={primaryVisible ? '280px' : 0}
            minSize="200px"
            maxSize="520px"
            groupResizeBehavior="preserve-pixel-size"
            collapsible
            collapsedSize={0}
            onResize={follow(primaryVisible, setPrimaryVisible)}
            className="overflow-hidden"
          >
            {primaryVisible && <PrimarySidebar />}
          </Panel>
          <PanelSeparator id="primary-separator" label={t('shell.resize.primary')} group={shellGroup} leading="primary" trailing="center" />
          <Panel id="center" minSize={`${Math.round(COMPACT_MAX_WIDTH / 3)}px`} className="overflow-hidden">
            <Group
              orientation="vertical"
              className="h-full min-w-0"
              defaultLayout={sessionLayout ?? defaultLayout}
              groupRef={setGroupPanel}
              onLayoutChanged={(layout, meta) => {
                onLayoutChanged(layout, meta);
                if (meta.isUserInteraction) {
                  const split = workspaceLayoutFrom(layout);
                  if (split) setSessionLayout(split);
                }
              }}
            >
              <Panel id="editor" defaultSize="72%" minSize="30%" className="overflow-hidden">
                <main ref={editorRegion} tabIndex={-1} aria-label={t('shell.editor.label')} className="relative h-full min-h-0">
                  <ErrorBoundary region="Editor">
                    <EditorArea debugController={debugController} />
                  </ErrorBoundary>
                  {/* The Learn home covers the editor without unmounting it, so a lesson's buffers and cursor are where they were
                    when it closes. */}
                  {learnHomeOpen && (
                    <div className="absolute inset-0 z-20">
                      <ErrorBoundary region="Editor">
                        <LearnHome />
                      </ErrorBoundary>
                    </div>
                  )}
                </main>
              </Panel>
              <PanelSeparator id="workspace-separator" label={t('app.resize')} group={groupPanel} leading="editor" trailing="console" />
              <Panel
                id="console"
                panelRef={setConsolePanel}
                defaultSize="28%"
                minSize="5%"
                maxSize="65%"
                collapsible
                collapsedSize={32}
                className="overflow-hidden"
              >
                <ErrorBoundary region="Panel">
                  <Console debugController={debugController} />
                </ErrorBoundary>
              </Panel>
            </Group>
          </Panel>
          <PanelSeparator
            id="secondary-separator"
            label={t('shell.resize.secondary')}
            group={shellGroup}
            leading="center"
            trailing="secondary"
          />
          <Panel
            id="secondary"
            panelRef={setSecondaryPanel}
            defaultSize={secondaryVisible ? '280px' : 0}
            minSize="200px"
            maxSize="520px"
            groupResizeBehavior="preserve-pixel-size"
            collapsible
            collapsedSize={0}
            onResize={follow(secondaryVisible, setSecondaryVisible)}
            className="overflow-hidden"
          >
            {secondaryVisible && <SecondarySidebar />}
          </Panel>
        </Group>
      </div>
      <ErrorBoundary region="Editor">
        <LearnReadingView />
      </ErrorBoundary>
    </div>
  );
}
