/**
 * Default power input for Ladder function blocks: a block on a rung receives the rung's power through
 * its default input whenever that input has no value in `parameters` and no parameter is `CONNECTED`.
 */
import { describe, expect, it } from 'bun:test';
import type { ProjectBlock } from '../models/projectBlocks';
import { transpileLDToST } from './ldToST';
import { coil, contact, ldFile, variable } from './ldFunctionFixture';

const lines = (source: string): string[] => source.split('\n').map((line) => line.trim());

function blockProgram(
  fbType: string,
  instance: string,
  parameters?: Record<string, string>,
  extraLocals: ReturnType<typeof variable>[] = [],
  projectBlocks?: readonly ProjectBlock[],
) {
  const file = ldFile(
    {
      inputs: [
        variable('Start', 'BOOL', '%IX0.0'),
        variable('Enable', 'BOOL', '%IX0.1'),
        variable('Reset', 'BOOL', '%IX0.2'),
        variable('CountPulse', 'BOOL', '%IX0.3'),
        variable('Payload', 'INT', '%IW0'),
      ],
      local: [variable(instance, fbType), ...extraLocals],
      outputs: [variable('Lamp', 'BOOL', '%QX0.0')],
    },
    contact('c1', 'Start'),
    {
      id: 'fb1',
      type: 'function_block',
      fbType,
      instance,
      ...(parameters !== undefined ? { parameters } : {}),
    },
    coil('k1', 'Lamp'),
  );
  return transpileLDToST(file, projectBlocks ?? []);
}

describe('LD function block default power input', () => {
  it('TON with parameters {PT} and no CONNECTED gets IN := <flow>', () => {
    const result = blockProgram('TON', 'T1', { PT: 'T#2s' });
    expect(result.errors).toEqual([]);
    expect(lines(result.source)).toContain('T1(PT := T#2s, IN := _rung1_result);');
  });

  it('TON with IN given a value in parameters does not get default IN := <flow>', () => {
    const result = blockProgram('TON', 'T1', { IN: 'Enable', PT: 'T#2s' });
    expect(result.errors).toEqual([]);
    expect(lines(result.source)).toContain('T1(IN := Enable, PT := T#2s);');
  });

  it('TON with IN := CONNECTED does not duplicate IN', () => {
    const result = blockProgram('TON', 'T1', { IN: 'CONNECTED', PT: 'T#2s' });
    expect(result.errors).toEqual([]);
    expect(lines(result.source)).toContain('T1(IN := _rung1_result, PT := T#2s);');
  });

  it('TOF and TP with parameters {PT} get IN := <flow>', () => {
    for (const fbType of ['TOF', 'TP'] as const) {
      const result = blockProgram(fbType, 'T1', { PT: 'T#1s' });
      expect(result.errors).toEqual([]);
      expect(lines(result.source)).toContain('T1(PT := T#1s, IN := _rung1_result);');
    }
  });

  it('R_TRIG and F_TRIG with empty parameters {} get CLK := <flow>, and with CLK set do not', () => {
    for (const fbType of ['R_TRIG', 'F_TRIG'] as const) {
      const defaulted = blockProgram(fbType, 'Trig1', {});
      expect(defaulted.errors).toEqual([]);
      expect(lines(defaulted.source)).toContain('Trig1(CLK := _rung1_result);');

      const explicit = blockProgram(fbType, 'Trig1', { CLK: 'Enable' });
      expect(explicit.errors).toEqual([]);
      expect(lines(explicit.source)).toContain('Trig1(CLK := Enable);');
    }
  });

  it('CTU with parameters {PV} gets CU := <flow>, with R := CONNECTED or CU set does not', () => {
    const defaulted = blockProgram('CTU', 'C1', { PV: '5' });
    expect(defaulted.errors).toEqual([]);
    expect(lines(defaulted.source)).toContain('C1(PV := 5, CU := _rung1_result);');

    const connectedOther = blockProgram('CTU', 'C1', { R: 'CONNECTED', PV: '5' });
    expect(connectedOther.errors).toEqual([]);
    expect(lines(connectedOther.source)).toContain('C1(R := _rung1_result, PV := 5);');

    const explicit = blockProgram('CTU', 'C1', { CU: 'CountPulse', PV: '5' });
    expect(explicit.errors).toEqual([]);
    expect(lines(explicit.source)).toContain('C1(CU := CountPulse, PV := 5);');
  });

  it('CTD with parameters {PV} gets CD := <flow>, with LD := CONNECTED or CD set does not', () => {
    const defaulted = blockProgram('CTD', 'C1', { PV: '3' });
    expect(defaulted.errors).toEqual([]);
    expect(lines(defaulted.source)).toContain('C1(PV := 3, CD := _rung1_result);');

    const connectedOther = blockProgram('CTD', 'C1', { LD: 'CONNECTED', PV: '3' });
    expect(connectedOther.errors).toEqual([]);
    expect(lines(connectedOther.source)).toContain('C1(LD := _rung1_result, PV := 3);');

    const explicit = blockProgram('CTD', 'C1', { CD: 'CountPulse', PV: '3' });
    expect(explicit.errors).toEqual([]);
    expect(lines(explicit.source)).toContain('C1(CD := CountPulse, PV := 3);');
  });

  it('CTUD with parameters {PV} gets CU := <flow>, with CD := CONNECTED or CU set does not', () => {
    const defaulted = blockProgram('CTUD', 'C1', { PV: '10' });
    expect(defaulted.errors).toEqual([]);
    expect(lines(defaulted.source)).toContain('C1(PV := 10, CU := _rung1_result);');

    const connectedOther = blockProgram('CTUD', 'C1', { CD: 'CONNECTED', PV: '10' });
    expect(connectedOther.errors).toEqual([]);
    expect(lines(connectedOther.source)).toContain('C1(CD := _rung1_result, PV := 10);');

    const explicit = blockProgram('CTUD', 'C1', { CU: 'CountPulse', PV: '10' });
    expect(explicit.errors).toEqual([]);
    expect(lines(explicit.source)).toContain('C1(CU := CountPulse, PV := 10);');
  });

  it('SR gets S1 := <flow> and RS gets S := <flow> when not set and no CONNECTED', () => {
    const srDefault = blockProgram('SR', 'Latch', { R: 'Reset' });
    expect(srDefault.errors).toEqual([]);
    expect(lines(srDefault.source)).toContain('Latch(R := Reset, S1 := _rung1_result);');

    const srConnected = blockProgram('SR', 'Latch', { R: 'CONNECTED' });
    expect(srConnected.errors).toEqual([]);
    expect(lines(srConnected.source)).toContain('Latch(R := _rung1_result);');

    const srExplicit = blockProgram('SR', 'Latch', { S1: 'Enable', R: 'Reset' });
    expect(srExplicit.errors).toEqual([]);
    expect(lines(srExplicit.source)).toContain('Latch(S1 := Enable, R := Reset);');

    const rsDefault = blockProgram('RS', 'Latch', { R1: 'Reset' });
    expect(rsDefault.errors).toEqual([]);
    expect(lines(rsDefault.source)).toContain('Latch(R1 := Reset, S := _rung1_result);');

    const rsConnected = blockProgram('RS', 'Latch', { R1: 'CONNECTED' });
    expect(rsConnected.errors).toEqual([]);
    expect(lines(rsConnected.source)).toContain('Latch(R1 := _rung1_result);');

    const rsExplicit = blockProgram('RS', 'Latch', { S: 'Enable', R1: 'Reset' });
    expect(rsExplicit.errors).toEqual([]);
    expect(lines(rsExplicit.source)).toContain('Latch(S := Enable, R1 := Reset);');
  });

  it('communication blocks with empty parameters {} get EN := <flow>, and with EN set do not', () => {
    const commBlocks = [
      'MB_READ_HREG',
      'MB_WRITE_HREG',
      'MB_READ_COIL',
      'MB_WRITE_COIL',
      'MQTT_CONNECT',
      'MQTT_PUBLISH',
      'MQTT_SUBSCRIBE',
      'AZURE_C2D_RECV',
      'AZURE_DPS_PROV',
      'AZURE_EG_PUB',
      'AWS_FLEET_PROV',
      'SPB_REBIRTH',
    ];
    for (const fbType of commBlocks) {
      const defaulted = blockProgram(fbType, 'Comm1', {});
      expect(defaulted.errors).toEqual([]);
      expect(lines(defaulted.source)).toContain('Comm1(EN := _rung1_result);');

      const explicit = blockProgram(fbType, 'Comm1', { EN: 'Enable' });
      expect(explicit.errors).toEqual([]);
      expect(lines(explicit.source)).toContain('Comm1(EN := Enable);');
    }
  });

  it('a block with no default power input is unchanged', () => {
    const userBlock: ProjectBlock = {
      name: 'Hold',
      kind: 'FUNCTION_BLOCK',
      source: 'src/Hold.st',
      inputs: [
        { name: 'Set', type: 'BOOL' },
        { name: 'Clear', type: 'BOOL' },
      ],
      outputs: [{ name: 'Out', type: 'BOOL' }],
    };
    const withoutParams = blockProgram('Hold', 'H1', undefined, [], [userBlock]);
    expect(withoutParams.errors).toEqual([]);
    expect(lines(withoutParams.source)).toContain('H1();');

    const withParams = blockProgram('Hold', 'H1', { Set: 'Enable' }, [], [userBlock]);
    expect(withParams.errors).toEqual([]);
    expect(lines(withParams.source)).toContain('H1(Set := Enable);');
  });
});
