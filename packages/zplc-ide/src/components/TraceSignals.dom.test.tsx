// The Trace tab shows what the first lesson says it shows: the outputs of the program, scan by scan.
import { describe, expect, it } from 'bun:test';
import { setupDom, stubMonaco, stubProjectLoader } from '../test/dom';

const dom = await setupDom();
await stubProjectLoader();
await stubMonaco();
const { compileSingleFileWithTask } = await import('../compiler');
const { useIDEStore } = await import('../store/useIDEStore');
const { Console } = await import('./Console');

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
  compilerRunId: 1,
  receivedAtMs: uptimeMs,
  ...over,
});

function show(source: string, name: string, nativeTrace: unknown[]) {
  const { debugMap } = compileSingleFileWithTask(source, 'ST', { sourceRef: `src/${name}.st`, programName: name });
  dom.patchStore(useIDEStore, {
    activeConsoleTab: 'trace',
    isConsoleCollapsed: false,
    debug: { ...useIDEStore.getState().debug, debugMap, nativeTrace },
  } as never);
  dom.render(<Console />);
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

  it('says how many signals it leaves out when the program has more than it shows', () => {
    const outputs = Array.from({ length: 10 }, (_, index) => `Out${index} AT %Q${Math.floor(index / 8)}.${index % 8} : BOOL;`);
    show(`PROGRAM Many\nVAR_OUTPUT ${outputs.join(' ')} END_VAR\nOut0 := TRUE;\nEND_PROGRAM`, 'Many', [sample(10)]);
    expect(document.querySelectorAll('[data-trace-signal]')).toHaveLength(8);
    expect(dom.screen.getByText('The table shows 8 of the 10 inputs and outputs of the program. Watch can show the others.')).toBeTruthy();
  });
});
