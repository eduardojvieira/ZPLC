import { afterEach, describe, expect, it } from 'bun:test';
import { useEffect } from 'react';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { useDebugController } = await import('./useDebugController');
const { useNotifications } = await import('../store/notifications');

type Event = { type: 'event'; method: string; params: Record<string, unknown> };
const before = window.electronAPI;
afterEach(() => {
  window.electronAPI = before;
  useNotifications.setState({ items: [] });
});

describe('the simulator ends (RB-18)', () => {
  it('is said in a notification when nobody asked for it, and not when the person leaves the simulation', async () => {
    let emit: (event: Event) => void = () => undefined;
    const hello = {
      protocol_version: '1.0',
      runtime_kind: 'native-posix',
      runtime_version: '1.5.0',
      capability_profile: { profile_id: 'cap-01', features: [{ name: 'pause', status: 'supported' }] },
    };
    const nativeSimulation = {
      startSession: async () => hello,
      stopSession: async () => undefined,
      request: async () => ({}),
      onEvent: (listener: (event: Event) => void) => {
        emit = listener;
        return () => undefined;
      },
    };
    const mine: { controller?: ReturnType<typeof useDebugController> } = {};
    const show = (controller: ReturnType<typeof useDebugController>) => void (mine.controller = controller);
    function Harness({ onController }: { onController: typeof show }) {
      const controller = useDebugController();
      useEffect(() => onController(controller), [controller, onController]);
      return null;
    }
    dom.render(<Harness onController={show} />);
    window.electronAPI = { nativeSimulation } as never;
    const titles = () => useNotifications.getState().items.map((item) => item.title);

    await dom.act(async () => mine.controller!.startSimulation());
    await dom.act(async () => mine.controller!.disconnect());
    expect(titles()).toEqual([]);

    await dom.act(async () => mine.controller!.startSimulation());
    await dom.act(async () => emit({ type: 'event', method: 'session.exited', params: {} }));
    expect(titles()).toEqual([dom.t('debugger.simulatorLost')]);
  });
});
