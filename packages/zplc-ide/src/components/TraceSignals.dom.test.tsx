// The Trace tab shows what the first lesson says it shows: the outputs of the program, scan by scan.
import { describe, expect, it } from 'bun:test';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { compileSingleFileWithTask } = await import('../compiler');
const { useIDEStore } = await import('../store/useIDEStore');
const { Console } = await import('./Console');
const { formatDebugValue } = await import('../hooks/formatDebugValue');

const image = (...first: number[]) => [...first, 0, 0, 0, 0, 0, 0, 0, 0].slice(0, 8);
const sample = (uptimeMs: number, over: Record<string, unknown> = {}) => ({
  source: 'native',
  uptimeMs,
  cycles: uptimeMs / 10,
  state: 'running',
  pc: 230,
  error: 9,
  overruns: 0,
  opi: image(),
  ipi: image(),
  programGeneration: 1,
  forceCount: 0,
  ...over,
});

function show(source: string, name: string, nativeTrace: unknown[]) {
  const { debugMap } = compileSingleFileWithTask(source, 'ST', { sourceRef: `src/${name}.st`, programName: name });
  dom.patchStore(useIDEStore, {
    activeConsoleTab: 'trace',
    isConsoleCollapsed: false,
    debug: { ...useIDEStore.getState().debug, debugMap, nativeTrace },
  } as never);
  return dom.render(<Console />);
}

describe('the signals of the program in the Trace tab', () => {
  it('each sample has the outputs and the inputs of the program, and no error for a program that ends its scans', () => {
    show(
      `PROGRAM Blink
VAR_INPUT Start AT %I0.1 : BOOL; END_VAR
VAR_OUTPUT Lamp AT %Q0.0 : BOOL; Speed AT %QW2 : UINT; END_VAR
VAR Clock : TON; END_VAR
Clock(IN := Start, PT := T#1s); Lamp := Clock.Q; Speed := 40000;
END_PROGRAM`,
      'Blink',
      [sample(490, { opi: image(0, 0, 0, 0, 0x40, 0x9c), ipi: image(2) }), sample(500, { opi: image(1, 0, 0, 0, 0x40, 0x9c) })],
    );
    const table = dom.within(dom.screen.getByRole('table'));
    expect(table.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      dom.t('console.uptime'),
      'Blink.Lamp',
      'Blink.Speed',
      'Blink.Start',
      dom.t('console.cycles'),
      dom.t('console.state'),
      dom.t('console.pc'),
      dom.t('console.error'),
      dom.t('console.overruns'),
    ]);
    const rows = table
      .getAllByRole('row')
      .slice(1)
      .map((row) =>
        dom
          .within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent),
      );
    expect(rows[0]!.slice(0, 4)).toEqual([dom.t('console.ms', { uptimeMs: 500 }), 'TRUE', '16#9C40', 'FALSE']);
    expect(rows[1]!.slice(0, 4)).toEqual([dom.t('console.ms', { uptimeMs: 490 }), 'FALSE', '16#9C40', 'TRUE']);
    expect(rows.map((row) => row[7])).toEqual(['—', '—']);
  });

  // The value of the first output of a program that declares it, as the first cell after the uptime.
  const cellOf = (declaration: string, opi: number[], types = '') => {
    const view = show(`${types}PROGRAM One\nVAR_OUTPUT ${declaration} END_VAR\n;\nEND_PROGRAM`, 'One', [sample(10, { opi })]);
    const cell = dom.screen.getAllByRole('row')[1]!.querySelectorAll('td')[1]!.textContent;
    view.unmount();
    return cell;
  };
  const bytesOf = (write: (view: DataView) => void) => {
    const bytes = new Uint8Array(8);
    write(new DataView(bytes.buffer));
    return [...bytes];
  };

  const values: Array<[string, string, (view: DataView) => void, string]> = [
    ['SINT', '%QB1', (view) => view.setInt8(1, -5), '-5'],
    ['USINT', '%QB1', (view) => view.setUint8(1, 200), '16#C8'],
    ['BYTE', '%QB7', (view) => view.setUint8(7, 0xa5), '16#A5'],
    ['INT', '%QW0', (view) => view.setInt16(0, -300, true), '-300'],
    ['UINT', '%QW0', (view) => view.setUint16(0, 40000, true), '16#9C40'],
    ['WORD', '%QW0', (view) => view.setUint16(0, 0xbeef, true), '16#BEEF'],
    ['DINT', '%QD0', (view) => view.setInt32(0, -70000, true), '-70000'],
    ['UDINT', '%QD0', (view) => view.setUint32(0, 4000000000, true), '16#EE6B2800'],
    ['DWORD', '%QD0', (view) => view.setUint32(0, 0xdeadbeef, true), '16#DEADBEEF'],
    ['REAL', '%QD0', (view) => view.setFloat32(0, 1.5, true), '1.50000'],
    ['LINT', '%QD0', (view) => view.setBigInt64(0, -9n, true), '-9'],
    ['ULINT', '%QD0', (view) => view.setBigUint64(0, 18446744073709551615n, true), '18446744073709551615'],
    ['LWORD', '%QD0', (view) => view.setBigUint64(0, 255n, true), '16#00000000000000FF'],
    ['LREAL', '%QD0', (view) => view.setFloat64(0, 2.25, true), '2.25'],
  ];
  it.each(values)('reads a %s output at %s by its own size and sign', (type, at, write, text) => {
    expect(cellOf(`Out AT ${at} : ${type};`, bytesOf(write))).toBe(text);
  });

  it('reads a TIME output and an enumeration', () => {
    const milliseconds = bytesOf((view) => view.setInt32(0, 1500, true));
    expect(cellOf('Out AT %QD0 : TIME;', milliseconds)).toBe(formatDebugValue(1500, 'TIME'));
    expect(cellOf('Out AT %QW0 : Mode;', image(2), 'TYPE Mode : (Off, Slow, Fast); END_TYPE\n')).toBe('2');
  });

  it('reads a BOOL output at every bit of its byte', () => {
    for (let bit = 0; bit < 8; bit += 1) {
      expect(cellOf(`Out AT %Q1.${bit} : BOOL;`, image(0, 1 << bit))).toBe('TRUE');
      expect(cellOf(`Out AT %Q1.${bit} : BOOL;`, image(0, 0xff & ~(1 << bit)))).toBe('FALSE');
    }
  });

  it('writes a dash for a value that the sample does not hold, and keeps the table', () => {
    expect(cellOf('Out AT %QD0 : DINT;', [1, 2])).toBe('—');
  });

  it('ST-10 treats a program called Motor as any other: its signals are in the table, and one line says what the trace is', () => {
    show(
      `PROGRAM Motor
VAR_INPUT Start AT %I0.0 : BOOL; Stop AT %I0.1 : BOOL; EStop AT %I0.2 : BOOL; END_VAR
VAR_OUTPUT Forward AT %Q0.0 : BOOL; Reverse AT %Q0.1 : BOOL; END_VAR
Forward := Start;
END_PROGRAM`,
      'Motor',
      [sample(10, { receivedAtMs: Date.now(), compilerRunId: useIDEStore.getState().compilerRunId })],
    ).unmount();
    const controller = { adapter: { type: 'native', connected: true }, vmState: 'running' } as never;
    dom.render(<Console debugController={controller} />);
    const panel = dom.screen.getByRole('tabpanel');
    expect(panel.querySelectorAll('section').length).toBe(0);
    expect(panel.textContent!.match(/not hardware or HIL evidence/gi)).toHaveLength(1);
    expect([...panel.querySelectorAll('[data-trace-signal]')].map((cell) => cell.textContent)).toContain('Motor.Forward');
  });

  it('says how many signals it leaves out when the program has more than it shows', () => {
    const outputs = Array.from({ length: 10 }, (_, index) => `Out${index} AT %Q${Math.floor(index / 8)}.${index % 8} : BOOL;`);
    show(`PROGRAM Many\nVAR_OUTPUT ${outputs.join(' ')} END_VAR\nOut0 := TRUE;\nEND_PROGRAM`, 'Many', [sample(10)]);
    expect(document.querySelectorAll('[data-trace-signal]')).toHaveLength(8);
    expect(dom.screen.getByText('The table shows 8 of the 10 inputs and outputs of the program. Watch can show the others.')).toBeTruthy();
  });

  it('counts the outputs that a sample does not hold among those it leaves out', () => {
    show('PROGRAM Wide\nVAR_OUTPUT A AT %Q0.0 : BOOL; B AT %Q8.0 : BOOL; C AT %QW10 : INT; END_VAR\nA := B;\nEND_PROGRAM', 'Wide', [
      sample(10),
    ]);
    expect([...document.querySelectorAll('[data-trace-signal]')].map((cell) => cell.textContent)).toEqual(['Wide.A']);
    expect(dom.screen.getByText(dom.t('console.traceSignalLimit', { shown: 1, total: 3, watch: dom.t('panel.watch') }))).toBeTruthy();
  });

  it('writes the state in the language of the app', () => {
    const states = ['running', 'paused', 'idle', 'error'];
    const { debugMap } = compileSingleFileWithTask('PROGRAM One\n;\nEND_PROGRAM', 'ST', { sourceRef: 'src/One.st', programName: 'One' });
    const nativeTrace = states.map((state, index) => sample(index, { state }));
    dom.patchStore(useIDEStore, {
      activeConsoleTab: 'trace',
      isConsoleCollapsed: false,
      debug: { ...useIDEStore.getState().debug, debugMap, nativeTrace },
    } as never);
    dom.render(<Console />, { locale: 'es' });
    const cells = dom.screen
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.querySelectorAll('td')[2]!.textContent);
    expect(cells).toEqual(['Falla', 'Detenido', 'En pausa', 'En ejecución']);
  });
});
