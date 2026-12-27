import { describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { WriteNotSentError } = await import('../runtime/sharedByte');
const { useNotifications } = await import('../store/notifications');
const { connectionManager } = await import('../runtime/connectionManager');
const { ControllerView } = await import('./ControllerView');

type Emitter = {
  notifyConnectionChange(connected: boolean): void;
  notifySystemInfo(info: unknown): void;
  notifyStatus(status: unknown): void;
  notifyCommunicationMap(map: unknown): void;
};
const emit = connectionManager as unknown as Emitter;

const INFO = {
  board: 'Test board',
  zplc_version: '1.2.3',
  zephyr_version: '4.0.0',
  cpu_freq_mhz: 120,
  uptime_ms: 61000,
  capabilities: { fpu: true, mt: false, mpu: false },
  memory: { work_size: 4096, retain_size: 1024, code_size_max: 8192, ipi_size: 64, opi_size: 64, work_base: 0, retain_base: 4096 },
};
const STATUS = {
  state: 'RUNNING',
  uptime_ms: 61000,
  stats: { cycles: 1234, overruns: 0, active_tasks: 1 },
  tasks: [{ slot: 0, id: 1, prio: 5, interval_us: 10000, cycles: 99, state: 'READY' }],
};

describe('Controller view (UX-011, UX-018) in a DOM', () => {
  it('says that no device is connected and where to connect one', () => {
    dom.render(<ControllerView />);
    expect(dom.screen.getByText(dom.t('controller.noDeviceConnected'))).toBeTruthy();
    expect(dom.screen.getByText(dom.t('controller.useToolbarConnect'))).toBeTruthy();
  });

  it('shows a waiting message after the connection and the device once it reports', async () => {
    dom.render(<ControllerView />);
    await dom.act(async () => {
      emit.notifyConnectionChange(true);
    });
    expect(dom.screen.getByText(dom.t('controller.fetchingDeviceInfo'))).toBeTruthy();
    await dom.act(async () => {
      emit.notifySystemInfo(INFO);
      emit.notifyStatus(STATUS);
    });
    expect(dom.screen.getByText('Test board')).toBeTruthy();
    await dom.act(async () => {
      emit.notifyConnectionChange(false);
    });
    expect(dom.screen.getByText(dom.t('controller.noDeviceConnected'))).toBeTruthy();
  });

  it('a section header is a button whose expanded state follows its click and Enter', async () => {
    const { user } = dom.render(<ControllerView />);
    await dom.act(async () => {
      emit.notifyConnectionChange(true);
      emit.notifySystemInfo(INFO);
      emit.notifyStatus(STATUS);
    });
    const info = dom.screen.getByRole('button', { name: dom.t('controller.deviceInfo') });
    expect(info.getAttribute('aria-expanded')).toBe('true');
    await user.click(info);
    expect(info.getAttribute('aria-expanded')).toBe('false');
    info.focus();
    await user.keyboard('{Enter}');
    expect(info.getAttribute('aria-expanded')).toBe('true');
    await dom.act(async () => {
      emit.notifyConnectionChange(false);
    });
  });

  it('lists the tasks of the device in a table with named columns', async () => {
    dom.render(<ControllerView />);
    await dom.act(async () => {
      emit.notifyConnectionChange(true);
      emit.notifySystemInfo(INFO);
      emit.notifyStatus(STATUS);
    });
    expect(dom.screen.getByRole('columnheader', { name: dom.t('controller.id') })).toBeTruthy();
    expect(dom.screen.getByRole('columnheader', { name: dom.t('controller.interval') })).toBeTruthy();
    await dom.act(async () => {
      emit.notifyConnectionChange(false);
    });
  });

  it('shows the priority column only when the device tells the priorities', async () => {
    dom.render(<ControllerView />);
    const told = async (tasks: unknown[]) => {
      await dom.act(async () => {
        emit.notifyConnectionChange(true);
        emit.notifySystemInfo(INFO);
        emit.notifyStatus({ ...STATUS, tasks });
      });
      return dom.screen.queryByRole('columnheader', { name: dom.t('controller.pri') }) !== null;
    };
    expect(await told(STATUS.tasks)).toBe(true);
    expect(await told([{ id: 1, interval_us: 10000, cycles: 99 }])).toBe(false);
    await dom.act(async () => {
      emit.notifyConnectionChange(false);
    });
  });

  it('reads the first outputs from the memory when the status does not carry them, and says when they cannot be read', async () => {
    const asked: number[][] = [];
    let refuse = false;
    const board = {
      peek: async (address: number, length: number) => {
        asked.push([address, length]);
        if (refuse) throw new Error('no answer');
        return new Uint8Array([0xa5, 0, 0, 0, 0, 0, 0, 0]);
      },
    };
    const had = Object.getOwnPropertyDescriptor(connectionManager, 'serialAdapter');
    Object.defineProperty(connectionManager, 'serialAdapter', { configurable: true, get: () => board });
    try {
      const { user } = dom.render(<ControllerView />);
      await dom.act(async () => {
        emit.notifyConnectionChange(true);
        emit.notifySystemInfo(INFO);
        emit.notifyStatus(STATUS);
      });
      expect(asked).toEqual([]); // a closed section asks for nothing
      await user.click(dom.screen.getByRole('button', { name: dom.t('controller.iOPreview') }));
      expect(await dom.screen.findByText('A5')).toBeTruthy();
      expect(asked[0]).toEqual([0x1000, 8]);
      refuse = true;
      await dom.act(async () => {
        emit.notifyStatus({ ...STATUS });
      });
      expect(await dom.screen.findByText(dom.t('controller.outputsNotRead'))).toBeTruthy();
      await dom.act(async () => {
        emit.notifyConnectionChange(false);
      });
    } finally {
      if (had) Object.defineProperty(connectionManager, 'serialAdapter', had);
      else delete (connectionManager as unknown as { serialAdapter?: unknown }).serialAdapter;
    }
  });

  describe('the address typed for a Modbus binding', () => {
    const map = (address: number) => [
      { index: 0, kind: 'modbus', type: 'INT', width: 1, var_addr: 16, effective_value: address, override: false },
    ];
    const connect = (address: number) =>
      dom.act(async () => {
        emit.notifyConnectionChange(true);
        emit.notifySystemInfo(INFO);
        emit.notifyStatus(STATUS);
        emit.notifyCommunicationMap(map(address));
      });
    const disconnect = () => dom.act(async () => emit.notifyConnectionChange(false));
    const field = () => dom.screen.getByLabelText(dom.t('controller.overrideValueOfBinding', { index: 0 })) as HTMLInputElement;
    const type = async (user: ReturnType<typeof dom.render>['user'], text: string) => {
      await user.clear(field());
      await user.type(field(), text);
      expect(field().value).toBe(text);
    };

    it('is for the board in front of the person: another board shows its own, with the view closed in between or not', async () => {
      const first = dom.render(<ControllerView />);
      await connect(40);
      await type(first.user, '77');
      await disconnect();
      await connect(50);
      expect(field().value).toBe('50');
      await type(first.user, '78');
      await disconnect();
      first.unmount();
      dom.render(<ControllerView />);
      await connect(60);
      expect(field().value).toBe('60');
      await disconnect();
    });

    it('is for the binding it was typed for: a new map of the same board forgets it, the same map read again does not', async () => {
      const { user } = dom.render(<ControllerView />);
      const [entry] = map(40);
      const news = (entries: unknown[]) => dom.act(async () => emit.notifyCommunicationMap(entries));
      await connect(40);
      await type(user, '77');
      await news(map(40)); // Refresh map, with nothing new, or a change of another binding
      await news([...map(40), { ...entry, index: 1, var_addr: 20 }]);
      expect(field().value).toBe('77');
      for (const [what, changed, shown] of [
        ['another variable', { var_addr: 32 }, '40'],
        ['another address', { effective_value: 55 }, '55'],
      ] as const) {
        await news([{ ...entry, ...changed }]);
        expect([what, field().value]).toEqual([what, shown]);
        await news(map(40));
        expect([what, field().value]).toEqual([what, '40']);
        await type(user, '77');
      }
      await news([]);
      await news(map(40));
      expect(field().value).toBe('40');
      await disconnect();
    });

    it('COM-029 a change that did not reach the board is said, and the address that the board has stays beside the typed one', async () => {
      const manager = connectionManager as unknown as Record<string, unknown>;
      manager.setModbusAddress = () => Promise.reject(new WriteNotSentError('garbled'));
      try {
        const { user } = dom.render(<ControllerView />);
        await connect(40);
        await type(user, '77');
        await user.click(dom.screen.getByRole('button', { name: dom.t('controller.apply') }));
        await dom.waitFor(() =>
          expect(useNotifications.getState().items.at(-1)).toMatchObject({
            status: 'error',
            title: dom.t('refusal.title.modbus'),
            detail: dom.t('forceByte.garbled'),
          }),
        );
        expect(field().value).toBe('77');
        expect(dom.screen.getByText(dom.t('controller.serverMap', { effective_value: 40, value: '' }))).toBeTruthy();
        await disconnect();
      } finally {
        delete manager.setModbusAddress;
        useNotifications.setState(useNotifications.getInitialState(), true);
      }
    });

    it('gives way to the address that the board has once it was applied or cleared', async () => {
      const sent: unknown[] = [];
      const manager = connectionManager as unknown as Record<string, unknown>;
      // a board that takes the address it is given to the next free one
      manager.setModbusAddress = async (index: number, address: number) => {
        sent.push([index, address]);
        emit.notifyCommunicationMap(map(address + 1).map((entry) => ({ ...entry, override: true })));
      };
      manager.clearModbusAddress = async () => emit.notifyCommunicationMap(map(40).map((entry) => ({ ...entry, override: true })));
      try {
        const { user } = dom.render(<ControllerView />);
        await connect(40);
        await type(user, '77');
        await user.click(dom.screen.getByRole('button', { name: dom.t('controller.apply') }));
        expect(sent).toEqual([[0, 77]]);
        expect(field().value).toBe('78');
        await type(user, '90');
        await user.click(dom.screen.getByRole('button', { name: dom.t('controller.clearOverride') }));
        expect(field().value).toBe('40');
        await disconnect();
      } finally {
        delete manager.setModbusAddress;
        delete manager.clearModbusAddress;
      }
    });
  });

  it('writes the time of the last update in the language of the application (UXV F-061)', async () => {
    dom.render(<ControllerView />, { locale: 'es' });
    await dom.act(async () => {
      emit.notifyConnectionChange(true);
      emit.notifySystemInfo(INFO);
      emit.notifyStatus(STATUS);
    });
    const spanish = new Intl.DateTimeFormat('es', { timeStyle: 'medium' }).format(new Date());
    const updated = dom.screen.getByText((text) => text.startsWith('Actualizado ')).textContent ?? '';
    expect(updated).not.toMatch(/AM|PM/);
    expect(updated.length).toBe(`Actualizado ${spanish}`.length);
    await dom.act(async () => {
      emit.notifyConnectionChange(false);
    });
  });

  it('keeps the English time of the last update (UXV F-061)', async () => {
    dom.render(<ControllerView />);
    await dom.act(async () => {
      emit.notifyConnectionChange(true);
      emit.notifySystemInfo(INFO);
      emit.notifyStatus(STATUS);
    });
    expect(dom.screen.getByText((text) => text.startsWith('Updated ')).textContent).toMatch(/^Updated \d{1,2}:\d\d:\d\d (AM|PM)$/);
    await dom.act(async () => {
      emit.notifyConnectionChange(false);
    });
  });
});
