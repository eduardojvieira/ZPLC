// UX-026: the Stop and the Reset of the debug controller say that a board has not answered yet. The adapter is scripted: no board.
import { afterAll, afterEach, expect, it, jest, spyOn } from 'bun:test';

import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { connectionManager } = await import('../runtime/connectionManager');
const { SerialAdapter } = await import('../runtime/serialAdapter');
const { useNotifications } = await import('../store/notifications');
const { useIDEStore } = await import('../store/useIDEStore');
const { SLOW_ANSWER_MS, SLOW_STOP_ANSWER_MS } = await import('./askWithNotice');
const { useDebugController } = await import('./useDebugController');

const debugBefore = useIDEStore.getState().debug;
const adapter = new SerialAdapter();
Object.defineProperty(adapter, 'connected', { get: () => true }); // no port behind it
const changes = spyOn(connectionManager, 'onConnectionChange').mockImplementation(() => () => undefined); // it stays connected
const connect = spyOn(connectionManager, 'connect').mockImplementation(async () => undefined as never);
Object.defineProperty(connectionManager, 'serialAdapter', { configurable: true, get: () => adapter }); // hides the getter of the class
afterEach(() => {
  jest.useRealTimers();
  useNotifications.setState(useNotifications.getInitialState(), true);
});
afterAll(() => {
  // this board never lists its forces, so they stay unconfirmed, and with that no later test could close its project
  useIDEStore.setState({ debug: debugBefore });
  changes.mockRestore();
  connect.mockRestore();
  delete (connectionManager as { serialAdapter?: unknown }).serialAdapter;
});

it.each(['stop', 'reset'] as const)(
  'UX-026 the %s of the debug controller shows the notice while the board does not answer',
  async (command) => {
    let answer: () => void = () => undefined;
    const asked = spyOn(adapter, command).mockImplementation(() => new Promise<void>((resolve) => (answer = resolve)));
    let controller!: ReturnType<typeof useDebugController>;
    function Probe() {
      controller = useDebugController();
      return null;
    }
    const titles = () => useNotifications.getState().items.map((entry) => entry.title);
    const view = dom.render(<Probe />);
    try {
      await dom.act(() => controller.connectHardware());
      jest.useFakeTimers();
      const ended = controller[command]();
      expect(asked).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(command === 'stop' ? SLOW_STOP_ANSWER_MS : SLOW_ANSWER_MS);
      expect(titles()).toEqual([dom.t(`notices.${command}.waiting`)]);
      jest.useRealTimers();
      await dom.act(async () => {
        answer();
        await ended;
      });
      expect(titles()).toEqual([]);
    } finally {
      view.unmount();
      asked.mockRestore();
    }
  },
);
