// N9: the notice of a force the board released stays until the person closes it or another board is connected.
import { afterAll, afterEach, expect, it, jest, spyOn } from 'bun:test';

import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { connectionManager } = await import('../runtime/connectionManager');
const { useNotifications } = await import('../store/notifications');
const { useIDEStore } = await import('../store/useIDEStore');
const { t } = await import('../i18n');
const { useDebugController } = await import('./useDebugController');

const debugBefore = useIDEStore.getState().debug;
const adapter = {
  type: 'serial',
  connected: true,
  state: 'idle',
  setEventHandlers: () => undefined,
  connect: async () => undefined,
  disconnect: async () => undefined,
  listForcedValues: async () => [],
  clearAllForcedValues: async () => undefined,
} as never;
const changes = spyOn(connectionManager, 'onConnectionChange').mockImplementation(() => () => undefined);
const connect = spyOn(connectionManager, 'connect').mockImplementation(async () => undefined as never);
Object.defineProperty(connectionManager, 'serialAdapter', { configurable: true, get: () => adapter });
afterEach(() => {
  jest.useRealTimers();
  useNotifications.setState(useNotifications.getInitialState(), true);
});
afterAll(() => {
  useIDEStore.setState({ debug: debugBefore });
  changes.mockRestore();
  connect.mockRestore();
  delete (connectionManager as { serialAdapter?: unknown }).serialAdapter;
});

it('closes the notice of a released force when another board is connected', async () => {
  useNotifications.getState().report({
    kind: 'force',
    status: 'warning',
    title: t('forceBoard.releasedTitle'),
    detail: t('forceBoard.releasedDetail', { names: 'Lamp' }),
    details: 'watch',
    tag: 'board-release',
  });
  let controller!: ReturnType<typeof useDebugController>;
  function Probe() {
    controller = useDebugController();
    return null;
  }
  const view = dom.render(<Probe />);
  try {
    await dom.act(() => controller.connectHardware());
    expect(useNotifications.getState().items.filter((item) => item.tag === 'board-release')).toEqual([]);
  } finally {
    view.unmount();
  }
});
