// ZPLC's own serial code against what the firmware really answers: the literal answers of firmware/app on native_sim
// (test/fixtures/firmwareAnswers.json), which firmware/tests/app_serial_answers compares with the running application in the CI.
// They are not of a physical board.
import { afterEach, describe, expect, it } from 'bun:test';
import { ZPLC_CONSTANTS } from '@zplc/compiler';
import { BOARD_OPTIONS, getZephyrBoardTarget } from '../config/boardProfiles';
import { firmwareAnswer, firmwareJson, shellAnswer, shellJson, type AnswerName, type ShellState } from '../test/firmwareShell';
import { parseDeviceTraceChunk, parseDeviceTraceStatus } from './deviceTrace';
import { parseDeviceHandshake } from './deviceHandshake';
import { deriveHardwareDebugState } from './debugStatus';
import { buildProvisioningCommands } from './provisioningCommands';
import { shellLine } from '../test/shellLine';
import { receivedFor, type SerialConnection } from '../uploader/webserial';
import { SerialAdapter } from './serialAdapter';
import { parseForcedValues, parseStatusInfo } from './serialResponses';

type Answer = (line: string) => string | undefined;
/**
 * A port whose device answers each typed line with `answer(line)`; undefined is no answer, and `later` can say something in its own time.
 * With no `answer` nothing is there: not even an echo.
 */
function portOf(answer: Answer | null, later?: (line: string, push: (text: string) => void) => void) {
  const typed: string[] = [];
  let push: (text: string) => void = () => undefined;
  const send = (text: string) => push(text);
  const type = shellLine(send, (line) => {
    typed.push(line);
    const text = answer?.(line);
    if (text !== undefined) send(text);
    later?.(line, send);
  });
  const port = {
    readable: new ReadableStream<Uint8Array>({
      start: (controller) => void (push = (text) => controller.enqueue(new TextEncoder().encode(text))),
    }),
    writable: new WritableStream<Uint8Array>({
      write: (chunk) => void (answer && type(new TextDecoder().decode(chunk))),
    }),
    open: async () => undefined,
    close: async () => undefined,
    setSignals: async () => undefined,
    getInfo: () => ({}),
  };
  const serial = { requestPort: async () => port, getPorts: async () => [port] };
  Object.defineProperty(navigator, 'serial', { configurable: true, value: serial });
  return typed;
}
const had = Object.getOwnPropertyDescriptor(navigator, 'serial');
afterEach(() => {
  if (had) Object.defineProperty(navigator, 'serial', had);
  else delete (navigator as { serial?: unknown }).serial;
});

/** The adapter on a board that gives the recorded answer of `names` to the command each one was recorded with. */
async function connected(...names: AnswerName[]) {
  const answers = new Map(names.map((name) => [firmwareAnswer(name).split('\r\n')[0]!, firmwareAnswer(name)]));
  const typed = portOf((line) => answers.get(line) ?? (line === 'zplc status --json' ? firmwareAnswer('status running') : undefined));
  const adapter = new SerialAdapter();
  adapter.disableAutoPolling = true;
  await adapter.connect();
  return { adapter, typed };
}

describe('what the firmware answers is what ZPLC reads', () => {
  it('its status, in every state', () => {
    const states: Array<[AnswerName, string]> = [
      ['status blank', 'idle'],
      ['status loaded', 'idle'],
      ['status running', 'running'],
      ['status paused', 'paused'],
      ['status at a breakpoint', 'paused'],
      ['status stopped', 'idle'],
      ['status faulted', 'error'],
    ];
    for (const [name, state] of states) expect(deriveHardwareDebugState(parseStatusInfo(firmwareJson(name))).vmState as string).toBe(state);
  });

  it('its identity, its I/O table, its forces and its trace', () => {
    const { board, draftCounter, maxArtifactBytes } = parseDeviceHandshake({ ...firmwareJson('sys info'), io: firmwareJson('sys io') });
    expect({ board, draftCounter, maxArtifactBytes }).toEqual({
      board: 'native_sim',
      draftCounter: ZPLC_CONSTANTS.DRAFT_COUNTER,
      maxArtifactBytes: 24576,
    });
    expect(parseForcedValues(firmwareJson('force list'))).toMatchObject([{ address: 0x2000, size: 2, bytesHex: '0102' }]);
    expect(parseForcedValues(firmwareJson('force list empty'))).toEqual([]);
    expect(parseDeviceTraceStatus(firmwareJson('trace arm'))).toMatchObject({ armed: true, capacity: 8 });
    expect(parseDeviceTraceChunk(firmwareJson('trace dump')).samples).toHaveLength(2);
  });

  it('a read of the memory; a read that the firmware refuses is an error, never zeros', async () => {
    const { adapter } = await connected('peek', 'peek out of bounds', 'mpeek', 'mpeek refused');
    expect([...(await adapter.peek(0x1000, 20))]).toEqual([1, ...Array<number>(19).fill(0)]);
    const asked = [
      { address: 0x1000, size: 1 },
      { address: 0x2000, size: 4 },
    ];
    expect((await adapter.mpeek(asked)).get(0x1000)).toEqual(new Uint8Array([1]));
    const refused = (adapter as unknown as { readMemoryDump(command: string): Promise<string[]> }).readMemoryDump.bind(adapter);
    await expect(refused('zplc dbg peek 0x9000 4')).rejects.toThrow('Access out of bounds');
    await expect(refused('zplc dbg mpeek 0x9000:4')).rejects.toThrow('out-of-bounds');
  });

  it('a variable that cannot be read has no value, and the others keep theirs', async () => {
    const { adapter } = await connected('peek');
    const variable = (name: string, address: number) => ({ name, address, type: 'BOOL' as const, value: true, forceable: true });
    adapter.peek = async (address, length) => {
      if (address !== 0x1000) throw new Error('ERROR: Access out of bounds');
      return new Uint8Array(length).fill(1);
    };
    const read = await adapter.readWatchVariables([variable('Good', 0x1000), variable('Bad', 0x3f00)]);
    expect(read.map(({ value }) => value)).toEqual([true, undefined]);
    await expect(adapter.readWatchVariables([variable('Bad', 0x3f00)])).rejects.toThrow('out of bounds');
  });

  it('a refused read of neighbours is asked for again one by one, and a timeout is not', async () => {
    const { adapter } = await connected('peek');
    const variable = (name: string, address: number) => ({ name, address, type: 'BOOL' as const, value: true, forceable: true });
    const asked: string[] = [];
    let failure = 'ERROR: Access out of bounds';
    const read = async (address: number, length: number) => {
      asked.push(`${address.toString(16)}+${length}`);
      if (address + length > 0x2002) throw new Error(failure);
      return new Uint8Array(length).fill(1);
    };
    adapter.peek = read;
    adapter.mpeek = async (requests) => new Map([[0, await read(requests[0]!.address, requests.length)]]);
    const three = [variable('A', 0x2000), variable('B', 0x2001), variable('C', 0x2002)];
    for (const useMpeek of [false, true])
      expect((await adapter.readWatchVariables(three, { useMpeek })).map(({ value }) => value)).toEqual([true, true, undefined]);
    asked.length = 0;
    failure = 'Command timeout';
    await expect(adapter.readWatchVariables(three)).rejects.toThrow('timeout');
    expect(asked).toEqual(['2000+3']);
  });

  it('a read longer than the 256 bytes that the firmware gives at once is asked for in parts', async () => {
    const typed = portOf((line) => {
      const [, address, length] = /^zplc dbg peek (\w+) (\d+)$/.exec(line) ?? [];
      if (address === undefined) return firmwareAnswer('status running');
      if (Number(length) > 256) return firmwareAnswer('peek refused');
      const rows = Array.from({ length: Math.ceil(Number(length) / 16) }, (_, row) => {
        const bytes = Array.from(
          { length: Math.min(16, Number(length) - row * 16) },
          (_unused, at) => (Number(address) + row * 16 + at) & 0xff,
        );
        return `${(Number(address) + row * 16).toString(16)}: ${bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(' ')} \r\n`;
      });
      return `${line}\r\nMemory at ${address} (${length} bytes):\r\n${rows.join('')}zplc:~$ `;
    });
    const adapter = new SerialAdapter();
    adapter.disableAutoPolling = true;
    await adapter.connect();
    const bytes = await adapter.peek(0x2000, 300);
    expect([bytes[0], bytes[255], bytes[256], bytes[299]]).toEqual([0, 255, 0, 43]);
    expect(typed.filter((line) => line.includes('peek'))).toEqual(['zplc dbg peek 0x2000 256', 'zplc dbg peek 0x2100 44']);
  });

  it('every command of the run control, with its refusals', async () => {
    const control: AnswerName[] = ['start', 'stop', 'reset', 'pause', 'resume', 'step'];
    const { adapter } = await connected(...control, 'bp add', 'bp list', 'bp clear', 'force set', 'force clear', 'force clear all');
    await adapter.start();
    await adapter.pause();
    await adapter.step();
    await adapter.resume();
    expect(await adapter.setBreakpoint(2)).toBe(true);
    expect(await adapter.getBreakpoints()).toEqual([2]);
    await adapter.clearBreakpoints();
    await adapter.forceValue(0x2000, new Uint8Array([1, 2]));
    await adapter.clearForcedValue(0x2000);
    await adapter.clearAllForcedValues();
    await adapter.reset();
    await adapter.stop();
    portOf((line) => (line === 'zplc start' ? firmwareAnswer('start refused') : firmwareAnswer('status blank')));
    const blank = new SerialAdapter();
    blank.disableAutoPolling = true;
    await blank.connect();
    await expect(blank.start()).rejects.toThrow('ERROR: Scheduler start failed (-2)');
  });
});

describe('COM-029 an answer that comes after ZPLC gave up on it', () => {
  /** A board that is busy when `late` is typed: it keeps what comes after it and answers everything in order, `afterMs` later. */
  function busyBoard(late: string, afterMs: number) {
    let busy: Promise<void> = Promise.resolve();
    const said: Record<string, string> = {
      'zplc status --json': firmwareAnswer('status running'),
      'zplc mqtt status --json': firmwareAnswer('mqtt status'),
      'zplc stop': firmwareAnswer('stop'),
    };
    let first = true;
    return portOf(
      () => undefined,
      (line, push) => {
        const answer = said[line];
        if (answer === undefined) return;
        const slow = line === late && !first;
        if (line === late) first = false; // the handshake of the connection is answered at once
        busy = busy.then(() => (slow ? new Promise((resolve) => setTimeout(resolve, afterMs)) : undefined)).then(() => push(answer));
      },
    );
  }
  async function slowStatus() {
    busyBoard('zplc status --json', 400);
    const adapter = new SerialAdapter();
    adapter.disableAutoPolling = true;
    await adapter.connect();
    await expect(adapter.getStatus(100)).rejects.toThrow('timeout');
    return adapter;
  }

  it('is not taken for the answer of the next question', async () => {
    const adapter = await slowStatus();
    expect(await adapter.getMqttStatus()).toEqual(firmwareJson('mqtt status') as never);
    expect((await adapter.getStatus()).state).toBe('running');
    expect(await adapter.getMqttStatus()).toEqual(firmwareJson('mqtt status') as never);
  });

  it('is told apart by the echo of the command, also of one that the shell wraps', () => {
    const [late, own] = [firmwareAnswer('stop'), firmwareAnswer('reset')];
    const waiting = { _rxBuffer: late, gaveUp: true } as SerialConnection;
    expect(receivedFor(waiting, 'zplc reset')).toBe('');
    expect(receivedFor({ ...waiting, gaveUp: false }, 'zplc reset')).toBe(late); // nothing is owed: what came is the answer
    waiting._rxBuffer = late + own;
    expect(receivedFor(waiting, 'zplc reset')).toBe(own.slice('zplc reset'.length));
    // asked twice: the answer is the one after the last echo, and there is none until it comes
    expect(receivedFor({ ...waiting, _rxBuffer: 'zplc reset\r\nOK: first\r\nzplc reset\r\nOK: second\r\n' }, 'zplc reset')).toBe(
      '\r\nOK: second\r\n',
    );
    expect(receivedFor({ ...waiting, _rxBuffer: 'zplc dbg peek 0x2000 16\r\nMemory' }, 'zplc dbg peek 0x2000 1')).toBe('');
    const wrapped = firmwareAnswer('link hello').replace('0100', '01\r\n00');
    const command = firmwareAnswer('link hello').split('\r\n')[0]!;
    expect(receivedFor({ ...waiting, _rxBuffer: late + wrapped }, command)).toContain('ZF:');
  });
});

describe('a connection that fails says what was wrong with the answer', () => {
  const connect = async (answer: Answer | null): Promise<string> => {
    portOf(answer);
    const adapter = new SerialAdapter();
    adapter.disableAutoPolling = true;
    adapter.handshakeTimeoutMs = 120;
    return adapter.connect().then(
      () => 'connected',
      (error: Error) => error.message,
    );
  };

  it('silence, another program on the port, and a status with a wrong field are three things', async () => {
    expect(await connect(null)).toContain('Nothing answered');
    expect(await connect((line) => `${line}\r\ncommand not found\r\n$ `)).toContain('not as the ZPLC firmware');
    const wrong = firmwareAnswer('status running').replace('"state":"running"', '"state":"dancing"');
    expect(await connect(() => wrong)).toContain('"state"');
    expect(await connect(() => firmwareAnswer('status running').replace('"cycles":', '"turns":'))).toContain('"stats.cycles"');
    expect(await connect(() => wrong)).not.toContain('dancing'); // what the device sent is not repeated
    expect(await connect(() => firmwareAnswer('status running'))).toBe('connected');
  });
});

describe('the double of a board', () => {
  it('speaks for every board of the catalogue, and ZPLC reads it as one', () => {
    const boards = BOARD_OPTIONS.map((option) => option.value).filter((board) => getZephyrBoardTarget(board) !== undefined);
    expect(boards.length).toBeGreaterThan(5);
    for (const board of boards) {
      const json = (line: string) => {
        const answer = shellAnswer(line, board, { state: 'running', cycles: 7 });
        return JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)) as Record<string, unknown>;
      };
      expect(Object.keys(json('zplc sys info --json'))).toEqual(Object.keys(firmwareJson('sys info')));
      expect(parseDeviceHandshake({ ...json('zplc sys info --json'), io: json('zplc sys io --json') }).io).not.toBeNull();
      expect(parseStatusInfo(json('zplc status --json')).stats.cycles).toBe(7);
    }
  });

  /** The line of the answer that says whether the command was taken. */
  const verdict = (line: string, state: ShellState['state']) =>
    /(?:OK|WARN|ERROR): [^\r]*/.exec(shellAnswer(line, 'rpi_pico', { state, cycles: 0 }))?.[0];

  it('answers a command by what the program is doing, as the firmware did in that state', () => {
    expect(verdict('zplc start', 'blank')).toStartWith('ERROR: ');
    expect(verdict('zplc start', 'idle')).toBe('OK: Scheduler started');
    expect(verdict('zplc start', 'error')).toStartWith('ERROR: ');
    expect(verdict('zplc dbg pause', 'running')).toBe('OK: Scheduler paused');
    expect(verdict('zplc dbg pause', 'idle')).toBe('WARN: Not running (state=idle)');
    expect(verdict('zplc dbg step', 'paused')).toBe('OK: Scheduler step complete');
    expect(verdict('zplc dbg step', 'running')).toBe('ERROR: Cannot step (state=running)');
    const status = shellJson('zplc status --json', 'rpi_pico', { state: 'breakpoint', cycles: 3, pc: 24 });
    expect(status).toMatchObject({ state: 'paused', stats: { cycles: 3 }, vm: { pc: 24, error: 10 } });
  });

  it('refuses a setting out of its range in the words of the firmware', () => {
    const set = (setting: string) => verdict(`zplc config set ${setting}`, 'idle');
    expect(set('mqtt_port 99999')).toBe("ERROR: mqtt_port must be a whole number from 0 to 65535, got '99999'");
    expect(set('mqtt_transport 9')).toBe("ERROR: mqtt_transport must be a whole number from 0 to 3, got '9'");
    expect(set('wifi_security x')).toBe("ERROR: wifi_security must be a whole decimal number, got 'x'");
    expect(set('nonsense 5')).toBe('ERROR: Unknown config key: nonsense');
    for (const taken of ['mqtt_port 65535', 'mqtt_transport 3', 'ip banana', 'modbus_id 999'])
      expect(set(taken)).toBe('OK: Config updated');
  });

  it('has an answer of the firmware for every setting that a deploy provisions, and none of its own', () => {
    const names = { broker: 'b', clientId: 'c', topicNamespace: 'n', securityLevel: 'tls-server-verify' };
    const publish = { keepAliveSec: 60, sessionExpirySec: 0, publishIntervalMs: 1000, publishQos: 1, subscribeQos: 1, lwtQos: 1 };
    const mqtt = { enabled: true, port: 8883, ...names, ...publish };
    const rtu = { rtuClientEnabled: true, rtuClientSlaveId: 1, rtuClientPollMs: 100 };
    const tcp = { tcpClientEnabled: true, tcpClientHost: 'h', tcpClientPort: 502, tcpClientUnitId: 1 };
    const client = { ...rtu, ...tcp, tcpClientPollMs: 100, tcpClientTimeoutMs: 500 };
    const modbus = { enabled: true, unitId: 1, tcpPort: 502, rtuBaud: 19200, client };
    const wifi = { enabled: true, ssid: 's', security: 'wpa2', password: 'p', ipv4: { dhcp: false, ip: '10.0.0.2' } };
    const commands = buildProvisioningCommands({
      network: { hostname: 'line', wifi },
      communication: { mqtt, modbus },
    } as never);
    expect(commands.length).toBeGreaterThan(40);
    for (const line of commands) expect(shellAnswer(line, 'rpi_pico', { state: 'idle', cycles: 0 })).toContain('OK: ');
    expect(() => shellAnswer('zplc dance', 'rpi_pico', { state: 'idle', cycles: 0 })).toThrow('recorded');
  });
});
