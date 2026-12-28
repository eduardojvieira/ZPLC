// L2102: a cable that goes with a Stop on the wire ends its waiting timer; the waiting notice never comes after the link-lost notice.
import { afterAll, afterEach, expect, it, jest, spyOn } from 'bun:test';

import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { connectionManager } = await import('../runtime/connectionManager');
const { SerialAdapter } = await import('../runtime/serialAdapter');
const { useNotifications } = await import('../store/notifications');
const { useIDEStore } = await import('../store/useIDEStore');
const { SLOW_STOP_ANSWER_MS } = await import('./askWithNotice');
const { useDebugController } = await import('./useDebugController');

const debugBefore = useIDEStore.getState().debug;
const adapter = new SerialAdapter();
Object.defineProperty(adapter, 'connected', { get: () => true }); // no port behind it
const listeners = new Set<(connected: boolean) => void>();
const changes = spyOn(connectionManager, 'onConnectionChange').mockImplementation((callback) => {
  callback(true);
  listeners.add(callback);
  return () => listeners.delete(callback);
});
const connect = spyOn(connectionManager, 'connect').mockImplementation(async () => undefined as never);
Object.defineProperty(connectionManager, 'serialAdapter', { configurable: true, get: () => adapter });
afterEach(() => {
  jest.useRealTimers();
  listeners.clear();
  useNotifications.setState(useNotifications.getInitialState(), true);
});
afterAll(() => {
  useIDEStore.setState({ debug: debugBefore });
  changes.mockRestore();
  connect.mockRestore();
  delete (connectionManager as { serialAdapter?: unknown }).serialAdapter;
});

it('L2102 the waiting notice of a Stop ends when the link goes, before its timer can fire', async () => {
  const stop = spyOn(adapter, 'stop').mockImplementation(() => new Promise<void>(() => undefined));
  let controller!: ReturnType<typeof useDebugController>;
  function Probe() {
    controller = useDebugController();
    return null;
  }
  const view = dom.render(<Probe />);
  try {
    await dom.act(() => controller.connectHardware());
    jest.useFakeTimers();
    const ended = controller.stop().then(
      () => 'done',
      (error: Error) => error.name,
    );
    await dom.act(async () => {
      for (const listener of [...listeners]) listener(false);
    });
    expect(await ended).toBe('LinkLostError');
    jest.advanceTimersByTime(SLOW_STOP_ANSWER_MS * 2);
    expect(useNotifications.getState().items.map((item) => item.title)).not.toContain(dom.t('notices.stop.waiting'));
  } finally {
    jest.useRealTimers();
    stop.mockRestore();
    view.unmount();
  }
});
