/** FLW-005: an edited and unsaved plant scene is unsaved work for the project close, the window close and the lesson Check. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'bun:test';
import { createElement, useEffect } from 'react';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
await import('../plant/core/plantCore'); // registers the shipped parts, as the application does

const written: string[] = [];
const dirtyCalls: boolean[] = [];
let onClose: ((action: 'close' | 'reload') => void) | undefined;
let closedNow = 0;
const host = window as unknown as { electronAPI?: Record<string, unknown> };
const hostBefore = host.electronAPI;
host.electronAPI = {
  ...hostBefore,
  closeGuard: {
    setDirty: async (value: boolean) => void dirtyCalls.push(value),
    onCloseRequested: (callback: (action: 'close' | 'reload') => void) => {
      onClose = callback;
      return () => undefined;
    },
    closeNow: async () => void (closedNow += 1),
  },
};
afterAll(() => {
  host.electronAPI = hostBefore;
});

const { useIDEStore, unsavedSourceNames } = await import('../store/useIDEStore');
const { usePlantEdit } = await import('../plant/editSession');
const { saveAllDocuments, offerPlantMapSave, usePlantMapSave } = await import('../store/saveAll');
const { guardFeed } = await import('../store/feedGuard');
const { CloseGuard } = await import('./CloseGuard');
const { NavigatorDialogs } = await import('../navigator/NewObjectMenu');
const { closeProjectCommand, useNavigatorRequests } = await import('../navigator/navigatorRequests');
const { useShellLayout } = await import('../store/useShellLayout');
const { NewProjectDialog } = await import('./NewProjectDialog');
const { useNewProjectDialog } = await import('../store/newProjectDialog');
const { useLessonCheck } = await import('../learn/useLessonCheck');
const { PlantMapEditor } = await import('../plant/ui/PlantMapEditor');
const { usePlantChoice } = await import('../plant/ui/usePlantChoice');
const { parseScene } = await import('../plant/core/scene');
const { createSceneEditor } = await import('../plant/editor/model');
const { catalogue } = await import('../plant/core/catalogue');
const { useLearnUi } = await import('../learn/learnUi');
const { WORKSPACE_MEMORY_KEY } = await import('../learn/lessonWorkspace');
const { LESSON_INDEX } = await import('../generated/lessonIndex');

const PROJECT_CONFIG = readFileSync(join(import.meta.dir, '../../projects/plant_colour_separation/zplc.json'), 'utf8');

const writable = (label: string, name: string) => ({
  createWritable: async () => ({ write: async () => void written.push(`${label}:${name}`), close: async () => undefined }),
});
const handle = (label: string) =>
  ({
    name: label,
    getDirectoryHandle: async () => ({ getFileHandle: async (name: string) => writable(label, name) }),
    getFileHandle: async (name: string) => writable(label, name),
  }) as unknown as FileSystemDirectoryHandle;
const modified = { id: 'f1', path: 'src/main.st', name: 'main.st', language: 'ST', content: 'x', isModified: true, diskContent: 'y' };
const scene = { schemaVersion: 1 as const, name: 'Probe floor', parts: [], cameras: [] };
const openProject = (files = new Map<string, never>()) =>
  useIDEStore.setState({
    isProjectOpen: true,
    directoryHandle: handle('A'),
    loadedFiles: files,
    projectConfigDirty: false,
    projectName: 'A',
  });
const editScene = () => {
  usePlantEdit.getState().begin({ scene, map: null }, 'empty');
  usePlantEdit.getState().editor!.place('belt-x', 'belt', [4, 0, 4]);
};
const button = (name: string) => dom.screen.getByRole('button', { name });

afterEach(() => {
  usePlantEdit.getState().end();
  usePlantEdit.setState({ unsaved: {} });
  useNavigatorRequests.setState({ closing: false });
  written.length = 0;
  closedNow = 0;
  dirtyCalls.length = 0;
  useIDEStore.setState({
    consoleEntries: [],
    projectOpenError: null,
    isProjectOpen: false,
    directoryHandle: null,
    loadedFiles: new Map(),
    projectConfigDirty: false,
  });
});

describe('an unsaved scene and the project close (FLW-005)', () => {
  it('FLW-005 Save and close of the project saves an unsaved scene and closes', async () => {
    openProject();
    editScene();
    const view = dom.render(createElement(NavigatorDialogs));
    closeProjectCommand();
    await dom.settle();
    await view.user.click(button(dom.t('closeGuard.save.close')));
    await dom.settle();
    expect(written).toEqual(['A:Probe floor.scene.json']);
    expect(useIDEStore.getState().isProjectOpen).toBe(false);
  });

  it('FLW-005 Discard and close of the project drops the unsaved scene and another project opens', async () => {
    openProject();
    editScene();
    const view = dom.render(createElement(NavigatorDialogs));
    closeProjectCommand();
    await dom.settle();
    await view.user.click(button(dom.t('closeGuard.discard.close')));
    await dom.settle();
    expect(useIDEStore.getState().isProjectOpen).toBe(false);
    expect(useIDEStore.getState().hasUnsavedChanges()).toBe(false);
    expect(written).toEqual([]);
  });

  it('FLW-005 edit, Done, Save all, then closing the project asks nothing', async () => {
    openProject();
    editScene();
    usePlantEdit.getState().end();
    expect((await saveAllDocuments()).saved).toBe(1);
    expect(useIDEStore.getState().hasUnsavedChanges()).toBe(false);
    closeProjectCommand();
    expect(useNavigatorRequests.getState().closing).toBe(false);
    expect(useIDEStore.getState().isProjectOpen).toBe(false);
  });

  it('FLW-005 the project-close dialog names the unsaved scene and still names modified files', async () => {
    openProject(new Map([['f1', { ...modified } as never]]));
    editScene();
    dom.render(createElement(NavigatorDialogs));
    closeProjectCommand();
    await dom.settle();
    const items = [...document.querySelectorAll('[data-unsaved-changes-dialog] li')].map((li) => li.textContent);
    expect(items).toEqual(['main.st', 'Probe floor']);
  });

  it('FLW-005 closing a project with only modified files still prompts and saves as before', async () => {
    openProject(new Map([['f1', { ...modified } as never]]));
    dom.patchStore(useIDEStore, {
      saveAllFiles: async () => void useIDEStore.setState({ loadedFiles: new Map([['f1', { ...modified, isModified: false } as never]]) }),
    });
    const view = dom.render(createElement(NavigatorDialogs));
    closeProjectCommand();
    await dom.settle();
    expect(useNavigatorRequests.getState().closing).toBe(true);
    await view.user.click(button(dom.t('closeGuard.save.close')));
    await dom.settle();
    expect(useIDEStore.getState().isProjectOpen).toBe(false);
    expect(written).toEqual([]);
  });
});

describe('a plant map edited outside a scene edit and the project close', () => {
  let withdraw = () => undefined as void;
  // The plant map editor offers its own writer while its bindings are unsaved and withdraws the offer once they are written.
  const editMap = () => {
    withdraw = offerPlantMapSave({
      key: 'project',
      text: '{}',
      name: 'plant-map.json',
      save: async () => {
        written.push('A:plant-map.json');
        withdraw();
      },
    });
  };
  afterEach(() => withdraw());

  it('the close guard asks and names the map; Save all and close writes it through its offer and closes', async () => {
    openProject();
    editMap();
    const view = dom.render(createElement(NavigatorDialogs));
    closeProjectCommand();
    await dom.settle();
    const items = [...document.querySelectorAll('[data-unsaved-changes-dialog] li')].map((li) => li.textContent);
    expect(items).toEqual(['plant-map.json']);
    await view.user.click(button(dom.t('closeGuard.save.close')));
    await dom.settle();
    expect(written).toEqual(['A:plant-map.json']);
    expect(useIDEStore.getState().isProjectOpen).toBe(false);
  });

  it('Discard and close writes no map, and the next project opened shows no unsaved mark', async () => {
    openProject();
    editMap();
    const view = dom.render(createElement(NavigatorDialogs));
    closeProjectCommand();
    await dom.settle();
    await view.user.click(button(dom.t('closeGuard.discard.close')));
    await dom.settle();
    expect(useIDEStore.getState().isProjectOpen).toBe(false);
    expect(written).toEqual([]);
    openProject();
    expect(useIDEStore.getState().hasUnsavedChanges()).toBe(false);
    expect(await saveAllDocuments()).toEqual({ saved: 0, failed: [] });
    expect(written).toEqual([]);
  });

  it('Continue editing keeps the project open and the map unsaved', async () => {
    openProject();
    editMap();
    const view = dom.render(createElement(NavigatorDialogs));
    closeProjectCommand();
    await dom.settle();
    await view.user.click(button(dom.t('common.cancel')));
    await dom.settle();
    expect(useIDEStore.getState().isProjectOpen).toBe(true);
    expect(written).toEqual([]);
    expect(useIDEStore.getState().hasUnsavedChanges()).toBe(true);
  });
});

describe('bindings made in the plant map editor outside a scene edit', () => {
  const parsed = parseScene(readFileSync(join(import.meta.dir, '../../plant-scenes/belt-to-sensor/scene.json'), 'utf8'));
  if ('problems' in parsed) throw new Error('the belt-to-sensor fixture does not parse');
  const beltScene = parsed.scene;
  const [signal, second] = createSceneEditor(catalogue, beltScene)
    .signals()
    .map((entry) => entry.name) as [string, string];
  const files: Record<string, string> = {};
  const root = {
    name: 'A',
    getDirectoryHandle: async () => root,
    getFileHandle: async (name: string) => ({
      getFile: async () => ({ text: async () => files[name] ?? '' }),
      createWritable: async () => ({ write: async (text: string) => void (files[name] = text), close: async () => undefined }),
    }),
  } as unknown as FileSystemDirectoryHandle;
  const mapEditor = () => createElement(PlantMapEditor, { ioMap: { inputs: [], outputs: [] } });
  const showProject = (shown = beltScene) => usePlantChoice.getState().show({ panel: 'p', key: 'project', scene: shown, map: undefined });
  const bind = async (view: ReturnType<typeof dom.render>, point = 'Main.X', name = signal) => {
    await view.user.type(dom.screen.getByRole('textbox', { name: dom.t('plantEditor.point', { signal: name }) }), point);
    await view.user.click(button(dom.t('plantEditor.bind', { signal: name })));
    await dom.settle();
  };
  afterEach(() => {
    for (const name of Object.keys(files)) delete files[name];
    usePlantChoice.getState().show(undefined);
    usePlantMapSave.setState({ offers: {} });
  });

  it('the window close guard is told dirty as soon as a binding is made', async () => {
    useIDEStore.setState({ isProjectOpen: true, directoryHandle: root, loadedFiles: new Map(), projectConfigDirty: false });
    showProject();
    const view = dom.render(createElement('div', null, createElement(CloseGuard), mapEditor()));
    await dom.settle();
    await bind(view);
    expect(useIDEStore.getState().hasUnsavedChanges()).toBe(true);
    expect(dirtyCalls.at(-1)).toBe(true);
    await saveAllDocuments();
    await dom.settle();
    expect(dirtyCalls.at(-1)).toBe(false);
  });

  it('a binding survives leaving the map tab: it stays unsaved, shows again, and Save all writes it', async () => {
    useIDEStore.setState({ isProjectOpen: true, directoryHandle: root, loadedFiles: new Map(), projectConfigDirty: false });
    showProject();
    const view = dom.render(mapEditor());
    await dom.settle();
    await bind(view);
    view.rerender(createElement('div')); // another tab of the group: the editor area renders only the active view
    await dom.settle();
    expect(useIDEStore.getState().hasUnsavedChanges()).toBe(true);
    view.rerender(mapEditor());
    await dom.settle();
    expect(dom.screen.getByRole('button', { name: dom.t('plantMap.save') }).hasAttribute('disabled')).toBe(false);
    expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
    expect(JSON.parse(files['plant-map.json']!).signals[signal].point).toBe('Main.X');
  });

  it('bindings left unsaved in the maps of two scenes are both listed, both saved by Save all, and shown again', async () => {
    useIDEStore.setState({ isProjectOpen: true, directoryHandle: root, loadedFiles: new Map(), projectConfigDirty: false });
    showProject();
    const view = dom.render(mapEditor());
    await dom.settle();
    await bind(view, 'Main.A');
    usePlantChoice.getState().show({ panel: 'p', key: 'file:other', scene: { ...beltScene, name: 'other' }, map: undefined });
    await dom.settle();
    await bind(view, 'Main.B');
    expect(unsavedSourceNames().sort()).toEqual(['other.plant-map.json', 'plant-map.json']);
    showProject({ ...beltScene });
    await dom.settle();
    expect(dom.screen.getByRole('button', { name: dom.t('plantMap.save') }).hasAttribute('disabled')).toBe(false);
    expect(await saveAllDocuments()).toEqual({ saved: 2, failed: [] });
    expect(JSON.parse(files['plant-map.json']!).signals[signal].point).toBe('Main.A');
    expect(JSON.parse(files['other.plant-map.json']!).signals[signal].point).toBe('Main.B');
    expect(useIDEStore.getState().hasUnsavedChanges()).toBe(false);
  });

  it('after Save all the project map shows what was saved, so a later binding keeps the earlier ones on disk', async () => {
    files['scene.json'] = JSON.stringify(beltScene); // the project's own scene: the map editor reads it and its map from the disk
    useIDEStore.setState({ isProjectOpen: true, directoryHandle: root, loadedFiles: new Map(), projectConfigDirty: false });
    const view = dom.render(mapEditor());
    await dom.settle();
    await bind(view, 'Main.A');
    usePlantChoice.getState().show({ panel: 'p', key: 'file:other', scene: { ...beltScene, name: 'other' }, map: undefined });
    await dom.settle();
    await bind(view, 'Main.B');
    expect(await saveAllDocuments()).toEqual({ saved: 2, failed: [] });
    usePlantChoice.getState().show(undefined);
    await dom.settle();
    await bind(view, 'Main.C', second);
    expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
    const saved = JSON.parse(files['plant-map.json']!).signals as Record<string, { point: string }>;
    expect([saved[signal]?.point, saved[second]?.point]).toEqual(['Main.A', 'Main.C']);
  });

  it('a scene edit takes the unsaved bindings over, and Done with no change leaves them unsaved once, not an empty map', async () => {
    useIDEStore.setState({ isProjectOpen: true, directoryHandle: root, loadedFiles: new Map(), projectConfigDirty: false });
    showProject();
    const view = dom.render(mapEditor());
    await dom.settle();
    await bind(view);
    usePlantEdit.getState().begin({ scene: beltScene, map: null }, 'project');
    await dom.settle();
    expect(usePlantEdit.getState().mapEditor!.map().signals[signal]?.point).toBe('Main.X');
    expect(usePlantMapSave.getState().offers).toEqual({});
    usePlantEdit.getState().end();
    showProject({ ...beltScene }); // the panel shows the scene rebuilt from the session
    await dom.settle();
    expect(unsavedSourceNames()).toEqual([beltScene.name]);
    expect(await saveAllDocuments()).toEqual({ saved: 1, failed: [] });
    expect(JSON.parse(files['plant-map.json']!).signals[signal].point).toBe('Main.X');
  });
});

describe('a board fed from the plant: the question is the last one (LNK-008)', () => {
  /** What was asked, in order, and the answers to give. */
  const asked: string[] = [];
  const guard = (...answers: boolean[]) => {
    asked.length = 0;
    guardFeed(async (stay) => (asked.push(stay), answers.shift() ?? false));
  };
  const dialog = () => document.querySelector('[data-unsaved-changes-dialog]')?.textContent ?? null;
  const pickerBefore = window.showDirectoryPicker;
  afterEach(() => {
    dom.act(() => guardFeed(undefined));
    window.showDirectoryPicker = pickerBefore;
    useIDEStore.setState((state) => ({ debug: { ...state.debug, forcedValues: new Map() } }));
  });

  it('LNK-008 the window is held while a board is fed: one answer keeps it, the other closes it', async () => {
    openProject();
    dom.render(createElement(CloseGuard));
    await dom.settle();
    expect(dirtyCalls.at(-1)).toBe(false);
    dom.act(() => guard(false, true));
    await dom.settle();
    expect(dirtyCalls.at(-1)).toBe(true);
    dom.act(() => onClose?.('close'));
    await dom.settle();
    expect([asked, closedNow]).toEqual([['window'], 0]);
    dom.act(() => onClose?.('close'));
    await dom.settle();
    expect([asked, closedNow]).toEqual([['window', 'window'], 1]);
  });

  it('LNK-008 the unsaved work of the window is asked about first; Cancel there asks nothing about the board', async () => {
    openProject();
    const view = dom.render(createElement(CloseGuard));
    dom.act(() => guard(false, true));
    dom.act(() => editScene());
    await dom.settle();
    dom.act(() => onClose?.('close'));
    await dom.settle();
    expect(dialog()).toContain('Probe floor');
    expect(asked).toEqual([]);
    await view.user.keyboard('{Escape}');
    await dom.settle();
    expect([asked.length, dialog(), closedNow]).toEqual([0, null, 0]);
    for (const closed of [0, 1]) {
      dom.act(() => onClose?.('close'));
      await dom.settle();
      await view.user.click(button(dom.t('closeGuard.discard.close')));
      await dom.settle();
      expect([asked.length, dialog(), closedNow]).toEqual([closed + 1, null, closed]);
      // to keep the window is to keep what was not saved
      expect(unsavedSourceNames()).toEqual(['Probe floor']);
    }
  });

  it('LNK-008 closing the project asks about the forced values and the unsaved work first', async () => {
    openProject();
    const view = dom.render(createElement(NavigatorDialogs));
    dom.act(() => guard(false, true));
    useIDEStore.setState((state) => ({ debug: { ...state.debug, forcedValues: new Map([['Main.X', 1]]) as never } }));
    dom.act(() => closeProjectCommand());
    await dom.settle();
    expect([asked.length, useIDEStore.getState().isProjectOpen]).toEqual([0, true]);
    useIDEStore.setState((state) => ({ debug: { ...state.debug, forcedValues: new Map() } }));
    dom.act(() => editScene());
    for (const open of [true, false]) {
      dom.act(() => closeProjectCommand());
      await dom.settle();
      const before = asked.length;
      expect(dialog()).toContain('Probe floor');
      await view.user.click(button(dom.t('closeGuard.discard.close')));
      await dom.settle();
      expect([asked.slice(before), dialog(), useIDEStore.getState().isProjectOpen]).toEqual([['project'], null, open]);
      expect(unsavedSourceNames()).toEqual(open ? ['Probe floor'] : []);
    }
  });

  it('LNK-008 a new project asks after its folder was chosen, and writes nothing before the answer', async () => {
    openProject();
    let folder: FileSystemDirectoryHandle | undefined;
    window.showDirectoryPicker = (async () => {
      if (!folder) throw Object.assign(new Error('cancelled'), { name: 'AbortError' });
      return folder;
    }) as never;
    dom.act(() => guard(false));
    expect(await useIDEStore.getState().createNewProjectInFolder()).toBe(false);
    expect([asked.length, written.length]).toEqual([0, 0]);
    folder = handle('B');
    expect(await useIDEStore.getState().createNewProjectInFolder()).toBe(false);
    expect([asked, written, useIDEStore.getState().projectName]).toEqual([['project'], [], 'A']);
  });

  it('LNK-008 another project asks after its folder was chosen and read, and a folder with no project asks nothing', async () => {
    openProject();
    const none = () => Object.assign(new Error('none'), { name: 'NotFoundError' });
    const folder = (config?: string) => ({
      kind: 'directory',
      name: 'B',
      async *entries() {},
      async *values() {},
      getDirectoryHandle: async () => Promise.reject(none()),
      getFileHandle: async (name: string) => {
        if (name !== 'zplc.json' || config === undefined) throw none();
        return { kind: 'file', name, getFile: async () => new File([config], name) };
      },
    });
    dom.act(() => guard(false));
    window.showDirectoryPicker = (async () => folder()) as never;
    expect(await useIDEStore.getState().openProjectFromFolder()).toBe(false);
    expect(asked).toEqual([]);
    window.showDirectoryPicker = (async () => folder(PROJECT_CONFIG)) as never;
    expect(await useIDEStore.getState().openProjectFromFolder()).toBe(false);
    expect([asked, useIDEStore.getState().projectName]).toEqual([['project'], 'A']);
  });

  it('LNK-008 the starter of a lesson is not put back, and its reading page does not open, before the answer', async () => {
    const lesson = LESSON_INDEX.lessons.find((entry) => entry.reading)!;
    openProject();
    localStorage.setItem(WORKSPACE_MEMORY_KEY, JSON.stringify({ [lesson.id]: 'recent' }));
    const { projectSession } = useIDEStore.getState();
    dom.patchStore(useLearnUi, { workspace: { lessonId: lesson.id, session: projectSession }, reading: null } as never);
    dom.act(() => guard(false, false, true));
    expect(await useLearnUi.getState().restoreLesson(lesson.id)).toBe(false);
    expect([asked, written]).toEqual([['project'], []]);
    useLearnUi.getState().openReading(lesson.id);
    await dom.settle();
    expect([asked, useLearnUi.getState().reading]).toEqual([['project', 'plant'], null]);
    useLearnUi.getState().openReading(lesson.id);
    await dom.settle();
    expect(useLearnUi.getState().reading).toBe(lesson.id);
    localStorage.removeItem(WORKSPACE_MEMORY_KEY);
  });
});

describe('an unsaved scene and the window close (FLW-005)', () => {
  it('FLW-005 the window close guard is told dirty when only a scene is unsaved, and Save all and close saves it', async () => {
    openProject();
    const view = dom.render(createElement(CloseGuard));
    await dom.settle();
    expect(dirtyCalls.at(-1)).toBe(false);
    dom.act(() => editScene());
    await dom.settle();
    expect(dirtyCalls.at(-1)).toBe(true);
    dom.act(() => onClose?.('close'));
    await dom.settle();
    expect(document.querySelector('[data-unsaved-changes-dialog]')?.textContent).toContain('Probe floor');
    await view.user.click(button(dom.t('closeGuard.save.close')));
    await dom.settle();
    expect(written).toEqual(['A:Probe floor.scene.json']);
    expect(closedNow).toBe(1);
  });

  it('FLW-005 the window close with only modified files is told dirty and saves them as before', async () => {
    const saved: string[] = [];
    openProject(new Map([['f1', { ...modified } as never]]));
    dom.patchStore(useIDEStore, {
      saveAllFiles: async () => {
        saved.push('files');
        useIDEStore.setState({ loadedFiles: new Map() });
      },
    });
    const view = dom.render(createElement(CloseGuard));
    await dom.settle();
    expect(dirtyCalls.at(-1)).toBe(true);
    dom.act(() => onClose?.('close'));
    await dom.settle();
    await view.user.click(button(dom.t('closeGuard.save.close')));
    await dom.settle();
    expect(saved).toEqual(['files']);
    expect(closedNow).toBe(1);
  });
});

describe('an unsaved scene and the lesson Check (FLW-005)', () => {
  let unsaved: boolean | undefined;
  let canRun: boolean | undefined;
  function Probe() {
    const check = useLessonCheck(() => undefined);
    useEffect(() => {
      unsaved = check.unsaved;
      canRun = check.canRun;
    });
    return null;
  }

  it('FLW-005 the lesson Check sees an unsaved scene, and with only modified files it behaves as before', async () => {
    host.electronAPI = { ...host.electronAPI, workspaceTests: { cancel: async () => undefined, lessonCheck: async () => ({}) } };
    openProject();
    dom.render(createElement(Probe));
    await dom.settle();
    expect([unsaved, canRun]).toEqual([false, true]);
    dom.act(() => editScene());
    await dom.settle();
    expect([unsaved, canRun]).toEqual([true, false]);
    dom.act(() => void usePlantEdit.getState().end());
    usePlantEdit.setState({ unsaved: {} });
    useIDEStore.setState({ loadedFiles: new Map([['f1', { ...modified } as never]]) });
    await dom.settle();
    expect([unsaved, canRun]).toEqual([true, false]);
  });
});

describe('the project close from the Plant activity (FLW-005)', () => {
  it('FLW-005 Close the project with an unsaved scene while the Plant activity is shown brings the project view with the dialog', () => {
    openProject();
    editScene();
    useShellLayout.getState().showActivity('plant');
    closeProjectCommand();
    expect(useShellLayout.getState().activityView).toBe('project');
    expect(useNavigatorRequests.getState().closing).toBe(true);
  });

  it('FLW-005 Close the project with nothing unsaved closes at once and leaves the activity alone', () => {
    openProject();
    useShellLayout.getState().showActivity('plant');
    closeProjectCommand();
    expect(useNavigatorRequests.getState().closing).toBe(false);
    expect(useIDEStore.getState().isProjectOpen).toBe(false);
    expect(useShellLayout.getState().activityView).toBe('plant');
    useShellLayout.getState().showActivity('project');
  });
});

describe('a new project with unsaved work (FLW-005)', () => {
  const folder = (label: string) => handle(label);
  let picked = 0;
  const pickerGives = (label: string, during: () => void = () => undefined) => {
    picked = 0;
    (window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker = async () => {
      picked += 1;
      during();
      return folder(label);
    };
  };
  const reason = 'Save or discard changes before opening another folder.';
  afterEach(() => useNewProjectDialog.setState({ open: false }));

  // Picking a folder makes it the window's only root in the main process, so after it the open project cannot be saved any more.
  it('FLW-005 Choose folder with an unsaved scene is refused before the folder picker, the scene kept and the reason shown', async () => {
    openProject();
    editScene();
    pickerGives('B');
    useNewProjectDialog.setState({ open: true });
    const view = dom.render(createElement(NewProjectDialog));
    await view.user.click(button(dom.t('project.new.chooseFolder')));
    await dom.settle();
    expect(picked).toBe(0);
    expect(dom.screen.getByRole('alert').textContent).toBe(reason);
    expect((button(dom.t('project.new.create')) as HTMLButtonElement).disabled).toBe(true);
    expect(useIDEStore.getState().projectName).toBe('A');
    expect((await saveAllDocuments()).saved).toBe(1);
    expect(written).toEqual(['A:Probe floor.scene.json']);
    await view.user.click(button(dom.t('project.new.chooseFolder')));
    await dom.settle();
    expect(picked).toBe(1);
    expect(dom.screen.queryByRole('alert')).toBeNull();
  });

  it('FLW-005 the refusal is gone once its project is closed, as it asked', async () => {
    openProject();
    editScene();
    useIDEStore.getState().reportProjectOpenProblem('warning', reason);
    expect(useIDEStore.getState().projectOpenError).toBe(reason);
    expect(useIDEStore.getState().closeProject({ discardUnsaved: true })).toBe(true);
    expect(useIDEStore.getState().projectOpenError).toBeNull();
  });

  it('FLW-005 a scene that becomes unsaved after the folder was chosen still refuses Create', async () => {
    openProject();
    pickerGives('B');
    useNewProjectDialog.setState({ open: true });
    const view = dom.render(createElement(NewProjectDialog));
    await view.user.click(button(dom.t('project.new.chooseFolder')));
    await dom.settle();
    dom.act(() => editScene());
    await view.user.click(button(dom.t('project.new.create')));
    await dom.settle();
    expect(useIDEStore.getState().projectName).toBe('A');
    expect(useIDEStore.getState().hasUnsavedChanges()).toBe(true);
    expect(dom.screen.getByRole('alert').textContent).toBe(reason);
  });

  it('FLW-005 without a folder the store refuses unsaved work before it opens the picker', async () => {
    openProject();
    editScene();
    pickerGives('B');
    expect(await useIDEStore.getState().createNewProjectInFolder({ name: 'B' } as never)).toBe(false);
    expect(picked).toBe(0);
  });

  it('FLW-005 work that becomes unsaved while the picker is open is refused after it', async () => {
    openProject();
    pickerGives('B', editScene);
    expect(await useIDEStore.getState().createNewProjectInFolder({ name: 'B' } as never)).toBe(false);
    expect(picked).toBe(1);
    expect(useIDEStore.getState().projectName).toBe('A');
    expect(useIDEStore.getState().projectOpenError).toBe(reason);
  });

  it('FLW-005 New project with a modified file is refused as the other paths do', async () => {
    openProject(new Map([['f1', { ...modified } as never]]));
    expect(await useIDEStore.getState().createNewProjectInFolder({ handle: folder('B'), name: 'B' } as never)).toBe(false);
    expect(useIDEStore.getState().projectName).toBe('A');
    expect(useIDEStore.getState().projectOpenError).toContain('Save or discard');
  });
});

describe('a save that fails keeps the close dialogs open (FLW-005)', () => {
  const failingHandle = {
    name: 'A',
    getFileHandle: async () => {
      throw new Error('disk full');
    },
    getDirectoryHandle: async () => {
      throw new Error('disk full');
    },
  } as never;

  it('FLW-005 Save and close of the project with a scene that cannot be written stays open and says so', async () => {
    openProject();
    useIDEStore.setState({ directoryHandle: failingHandle });
    editScene();
    const view = dom.render(createElement(NavigatorDialogs));
    closeProjectCommand();
    await dom.settle();
    await view.user.click(button(dom.t('closeGuard.save.close')));
    await dom.settle();
    expect(useIDEStore.getState().isProjectOpen).toBe(true);
    expect(useIDEStore.getState().consoleEntries.some((entry) => entry.message.includes('disk full'))).toBe(true);
    expect(dom.screen.getByRole('alert').textContent).toContain('disk full');
  });

  it('FLW-005 Save and close of the window with a scene that cannot be written keeps the dialog, says why and closes nothing', async () => {
    openProject();
    useIDEStore.setState({ directoryHandle: failingHandle });
    editScene();
    const view = dom.render(createElement(CloseGuard));
    await dom.settle();
    dom.act(() => onClose?.('close'));
    await dom.settle();
    await view.user.click(button(dom.t('closeGuard.save.close')));
    await dom.settle();
    expect(closedNow).toBe(0);
    expect(document.querySelector('[data-unsaved-changes-dialog]')?.textContent).toContain('Probe floor');
    expect(dom.screen.getByRole('alert').textContent).toContain('disk full');
    expect(useIDEStore.getState().consoleEntries.some((entry) => entry.message.includes('disk full'))).toBe(true);
    dom.act(() => onClose?.('reload')); // asked again while the question is open
    await dom.settle();
    expect(dom.screen.queryByRole('alert')).toBeNull();
    await view.user.click(button(dom.t('common.cancel')));
    expect(document.querySelector('[data-unsaved-changes-dialog]')).toBeNull();
    dom.act(() => onClose?.('close'));
    await dom.settle();
    expect(document.querySelector('[data-unsaved-changes-dialog]')).not.toBeNull();
    expect(dom.screen.queryByRole('alert')).toBeNull();
  });

  it('FLW-005 two unsaved items with the same name are both listed in both dialogs, each with its own key', async () => {
    const errors: string[] = [];
    const consoleError = console.error;
    console.error = (...args: unknown[]) => void errors.push(args.map(String).join(' '));
    try {
      openProject(
        new Map([
          ['f1', { ...modified } as never],
          ['f2', { ...modified, id: 'f2', path: 'lib/main.st' } as never],
        ]),
      );
      const listed = () => [...document.querySelectorAll('[data-unsaved-changes-dialog] li')].map((li) => li.textContent);
      const project = dom.render(createElement(NavigatorDialogs));
      closeProjectCommand();
      await dom.settle();
      expect(listed()).toEqual(['main.st', 'main.st']);
      project.unmount();
      dom.render(createElement(CloseGuard));
      await dom.settle();
      dom.act(() => onClose?.('close'));
      await dom.settle();
      expect(listed()).toEqual(['main.st', 'main.st']);
    } finally {
      console.error = consoleError;
    }
    expect(errors.filter((text) => text.includes('same key'))).toEqual([]);
  });
});
