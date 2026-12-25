import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';
import type { PlantSceneFile } from '../plant/contracts';

// UX-023: a view of a sidebar is made anew when it changes sidebar or its sidebar is shown again; what the person typed in it is not lost.
const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
await import('../plant/core/plantCore'); // registers the shipped parts, as the application does
const { useIDEStore } = await import('../store/useIDEStore');
const { useShellLayout } = await import('../store/useShellLayout');
const { useLearnUi } = await import('../learn/learnUi');
const { usePlantEdit } = await import('../plant/editSession');
const { usePlantChoice } = await import('../plant/ui/usePlantChoice');
const { usePlantDocument } = await import('../store/usePlantDocument');
const { connectionManager } = await import('../runtime/connectionManager');
const { ControllerView } = await import('../components/ControllerView');
const { PlantPartInspector } = await import('../components/PlantPartInspector');
const { PlantActivityView } = await import('../plant/ui/PlantActivityView');
const { LearnOutline } = await import('../components/learn/LearnOutline');
const { useNavigatorRequests, askNew } = await import('../navigator/navigatorRequests');
const { useAssistantProvider, useSecondaryView } = await import('./useSelection');
const { SearchView } = await import('./SearchView');
const { WorkbenchShell } = await import('./WorkbenchShell');

const scene = JSON.parse(readFileSync(join(import.meta.dir, '../../plant-scenes/belt-to-sensor/scene.json'), 'utf8')) as PlantSceneFile;
const nextProject = () => dom.act(() => useIDEStore.setState({ projectSession: useIDEStore.getState().projectSession + 1 }));
const field = (label: string) => dom.screen.getByLabelText(label) as HTMLInputElement;

afterEach(() => {
  delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  window.innerWidth = 1440;
  usePlantEdit.getState().end();
  usePlantChoice.setState({ request: undefined, shown: undefined });
  usePlantDocument.setState({ open: false, active: false });
  useNavigatorRequests.setState({ creating: null });
  useAssistantProvider.setState({ available: false });
  useSecondaryView.setState({ choice: null });
  useLearnUi.setState({ workspace: null });
  useShellLayout.getState().leaveCompact();
  useShellLayout.getState().reset();
  nextProject();
});

describe('what the person typed in a view of a sidebar (UX-023)', () => {
  const views = [
    { name: 'the search of the project', View: SearchView, label: () => dom.t('search.query') },
    { name: 'the filter of the lessons', View: LearnOutline, label: () => dom.t('u3Learn.outline.filterLabel') },
  ];
  for (const { name, View, label } of views)
    it(`UX-023 ${name} is there when its view is shown again, and not in another project`, async () => {
      const first = dom.render(<View />);
      await first.user.type(field(label()), 'motor');
      first.unmount();
      const second = dom.render(<View />);
      expect(field(label()).value).toBe('motor');
      second.unmount();
      nextProject();
      dom.render(<View />);
      expect(field(label()).value).toBe('');
    });

  it('UX-023 the filter of the parts is there when the Plant activity is shown again', async () => {
    usePlantDocument.setState({ open: true, active: true });
    usePlantChoice.getState().show({ panel: 'test', key: 'belt-to-sensor', scene, map: undefined });
    usePlantEdit.getState().begin({ scene, map: null }, 'belt-to-sensor');
    const first = dom.render(<PlantActivityView />);
    await first.user.type(field(dom.t('plantEditor.filterLabel')), 'belt');
    first.unmount();
    dom.render(<PlantActivityView />);
    expect(field(dom.t('plantEditor.filterLabel')).value).toBe('belt');
  });

  it('UX-023 a value being typed for a part survives the move of the Inspector, and a refused one does not come back', async () => {
    const belt = scene.parts.find((part) => part.part === 'belt')!;
    const label = `${dom.t('plantConfig.speedMps')} (m/s)`;
    usePlantEdit.getState().begin({ scene, map: null }, 'belt-to-sensor');
    usePlantEdit.getState().editor!.select(belt.id);
    const first = dom.render(<PlantPartInspector />);
    const shown = field(label).value;
    await first.user.clear(field(label));
    await first.user.type(field(label), '99');
    first.unmount();
    const second = dom.render(<PlantPartInspector />);
    expect(field(label).value).toBe('99');
    // refused when the person leaves the field: the next visit shows the value the part has
    await second.user.click(field(label));
    await second.user.tab();
    second.unmount();
    dom.render(<PlantPartInspector />);
    expect(field(label).value).toBe(shown);
  });

  it('UX-023 an address being typed for the controller is there when the Inspector is shown again', async () => {
    const bridge = connectionManager as unknown as {
      notifyConnectionChange(on: boolean): void;
      notifySystemInfo(info: unknown): void;
      notifyStatus(status: unknown): void;
      notifyCommunicationMap(map: unknown): void;
    };
    const entry = { index: 0, kind: 'modbus', type: 'INT', width: 1, var_addr: 16, effective_value: 40, override: false };
    const label = dom.t('controller.overrideValueOfBinding', { index: 0 });
    const open = async () => {
      const view = dom.render(<ControllerView />);
      await dom.act(async () => {
        bridge.notifyConnectionChange(true);
        bridge.notifySystemInfo({
          board: 'Test board',
          capabilities: { fpu: true, mt: false, mpu: false },
          memory: { work_size: 1, retain_size: 1, code_size_max: 1, ipi_size: 1, opi_size: 1, work_base: 0, retain_base: 1 },
        });
        bridge.notifyStatus({ state: 'RUNNING', uptime_ms: 1, stats: { cycles: 1, overruns: 0, active_tasks: 0 }, tasks: [] });
        bridge.notifyCommunicationMap([entry]);
      });
      return view;
    };
    const first = await open();
    await first.user.clear(field(label));
    await first.user.type(field(label), '77');
    first.unmount();
    await open();
    expect(field(label).value).toBe('77');
    await dom.act(async () => bridge.notifyConnectionChange(false));
  });
});

describe('what the person typed, in a window that crosses the width of the small one (UX-023)', () => {
  const Stub = () => null;
  const resize = async (width: number) => {
    await dom.act(async () => {
      window.innerWidth = width;
      window.dispatchEvent(new window.Event('resize'));
    });
    await dom.settle();
  };
  const openLesson = async () => {
    window.innerWidth = 1366;
    const view = dom.render(<WorkbenchShell EditorArea={Stub} Console={Stub} debugController={{} as never} />);
    await dom.settle();
    await dom.act(async () => {
      useLearnUi.setState({ workspace: { lessonId: 'x', session: useIDEStore.getState().projectSession } } as never);
      useShellLayout.getState().showActivity('learn');
    });
    await dom.settle();
    return view;
  };

  it('UX-023 the request to the Assistant is there in the other sidebar, and back', async () => {
    (window as unknown as { electronAPI?: unknown }).electronAPI = {
      aiProvider: {
        getStatus: async () => ({ configured: true, enabled: true, keyStored: true, vaultAvailable: true }),
        getConfig: async () => ({ enabled: true, endpoint: 'https://api.example.test', model: 'gpt-test' }),
      },
    };
    const { user } = await openLesson();
    await dom.waitFor(() => expect(useAssistantProvider.getState().available).toBe(true));
    await dom.act(async () => useSecondaryView.getState().show('assistant'));
    const label = dom.t('console.request');
    await dom.waitFor(() => expect(dom.screen.queryByLabelText(label) === null).toBe(false));
    await user.type(field(label), 'why does it stop?');
    for (const [width, sidebar] of [
      [1024, 'primary'],
      [1366, 'secondary'],
    ] as const) {
      await resize(width);
      await dom.waitFor(() => expect(dom.screen.queryByLabelText(label) === null).toBe(false));
      const at = field(label).closest('[data-sidebar-kind]')?.getAttribute('data-sidebar-kind');
      expect([width, at, field(label).value]).toEqual([width, sidebar, 'why does it stop?']);
    }
  });

  it('UX-023 the name typed in an open question of the project is there while the lesson takes the place of the project', async () => {
    const { user } = await openLesson();
    await dom.act(async () => useShellLayout.getState().showActivity('project'));
    await dom.act(async () => askNew('program'));
    const name = () => document.getElementById('new-object-name') as HTMLInputElement | null;
    await user.type(name()!, 'Pump');
    for (const width of [1024, 1366]) {
      await resize(width);
      expect([width, name()?.value]).toEqual([width, 'Pump']);
    }
  });
});
