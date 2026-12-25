/**
 * Transpiler Tests
 *
 * Tests for FBD → ST and LD → ST transpilers.
 * Verifies that visual language models generate valid Structured Text.
 */

import { describe, expect, it } from 'bun:test';
import { transpileFBDToST } from './fbdToST';
import { transpileLDToST } from './ldToST';
import type { FBDModel } from '../models/fbd';
import type { LDModel } from '../models/ld';

// =============================================================================
// FBD Transpiler Tests
// =============================================================================

describe('FBD to ST Transpiler', () => {
  describe('Basic Structure', () => {
    it('should generate PROGRAM header and END_PROGRAM', () => {
      const model: FBDModel = {
        name: 'TestProgram',
        variables: { local: [], outputs: [] },
        blocks: [],
        connections: [],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('PROGRAM TestProgram');
      expect(result.source).toContain('END_PROGRAM');
    });

    it('should declare local variables', () => {
      const model: FBDModel = {
        name: 'VarTest',
        variables: {
          local: [
            { name: 'Counter', type: 'INT', initialValue: 0 },
            { name: 'Flag', type: 'BOOL', initialValue: true },
            { name: 'Temperature', type: 'REAL', initialValue: 25.5, comment: 'Sensor reading' },
          ],
          outputs: [],
        },
        blocks: [],
        connections: [],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('Counter : INT := 0;');
      expect(result.source).toContain('Flag : BOOL := TRUE;');
      expect(result.source).toContain('Temperature : REAL := 25.5; (* Sensor reading *)');
    });

    it('should declare output variables with addresses', () => {
      const model: FBDModel = {
        name: 'OutputTest',
        variables: {
          local: [],
          outputs: [{ name: 'Motor', type: 'BOOL', address: '%Q0.0', comment: 'Motor output' }],
        },
        blocks: [],
        connections: [],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('VAR_OUTPUT');
      expect(result.source).toContain('Motor AT %Q0.0 : BOOL; (* Motor output *)');
      expect(result.source).toContain('END_VAR');
    });
  });

  describe('Function Block Instances', () => {
    it('should declare TON timer instance', () => {
      const model: FBDModel = {
        name: 'TimerTest',
        variables: { local: [], outputs: [] },
        blocks: [
          {
            id: 'timer1',
            type: 'TON',
            instanceName: 'DelayTimer',
            position: { x: 100, y: 100 },
            comment: 'Delay before activation',
          },
        ],
        connections: [],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('DelayTimer : TON; (* Delay before activation *)');
    });

    it('should generate TON function block call', () => {
      const model: FBDModel = {
        name: 'TimerCallTest',
        variables: { local: [], outputs: [] },
        blocks: [
          {
            id: 'const_true',
            type: 'constant',
            dataType: 'BOOL',
            value: true,
            position: { x: 50, y: 50 },
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'const_time',
            type: 'constant',
            dataType: 'TIME',
            value: 'T#1s',
            position: { x: 50, y: 100 },
            outputs: [{ name: 'OUT', type: 'TIME' }],
          },
          {
            id: 'timer1',
            type: 'TON',
            instanceName: 'MyTimer',
            position: { x: 200, y: 75 },
            inputs: [
              { name: 'IN', type: 'BOOL' },
              { name: 'PT', type: 'TIME' },
            ],
            outputs: [
              { name: 'Q', type: 'BOOL' },
              { name: 'ET', type: 'TIME' },
            ],
          },
        ],
        connections: [
          { id: 'c1', from: { block: 'const_true', port: 'OUT' }, to: { block: 'timer1', port: 'IN' } },
          { id: 'c2', from: { block: 'const_time', port: 'OUT' }, to: { block: 'timer1', port: 'PT' } },
        ],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('MyTimer(IN := TRUE, PT := T#1s);');
    });

    it('should declare counter instances', () => {
      const model: FBDModel = {
        name: 'CounterTest',
        variables: { local: [], outputs: [] },
        blocks: [
          { id: 'ctu1', type: 'CTU', instanceName: 'PartCounter', position: { x: 100, y: 100 } },
          { id: 'ctd1', type: 'CTD', instanceName: 'DownCounter', position: { x: 100, y: 200 } },
        ],
        connections: [],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('PartCounter : CTU;');
      expect(result.source).toContain('DownCounter : CTD;');
    });

    it('should declare edge trigger instances', () => {
      const model: FBDModel = {
        name: 'TriggerTest',
        variables: { local: [], outputs: [] },
        blocks: [
          { id: 'rt1', type: 'R_TRIG', instanceName: 'RisingEdge', position: { x: 100, y: 100 } },
          { id: 'ft1', type: 'F_TRIG', instanceName: 'FallingEdge', position: { x: 100, y: 200 } },
        ],
        connections: [],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('RisingEdge : R_TRIG;');
      expect(result.source).toContain('FallingEdge : F_TRIG;');
    });

    it('should generate Modbus server helper bindings for FBD blocks', () => {
      const model: FBDModel = {
        name: 'ModbusServerBlocks',
        variables: {
          local: [{ name: 'PumpRun', type: 'BOOL' }],
          outputs: [],
        },
        blocks: [
          {
            id: 'enable',
            type: 'constant',
            dataType: 'BOOL',
            value: true,
            position: { x: 0, y: 0 },
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'value',
            type: 'constant',
            dataType: 'BOOL',
            value: true,
            position: { x: 0, y: 50 },
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'addr',
            type: 'constant',
            dataType: 'UINT',
            value: 1,
            position: { x: 0, y: 100 },
            outputs: [{ name: 'OUT', type: 'UINT' }],
          },
          {
            id: 'mb1',
            type: 'MB_COIL',
            variableName: 'PumpRun',
            position: { x: 100, y: 100 },
            inputs: [
              { name: 'EN', type: 'BOOL' },
              { name: 'IN', type: 'BOOL' },
              { name: 'ADDR', type: 'UINT' },
            ],
            outputs: [{ name: 'STATUS', type: 'BOOL' }],
          },
        ],
        connections: [
          { id: 'c1', from: { block: 'enable', port: 'OUT' }, to: { block: 'mb1', port: 'EN' } },
          { id: 'c2', from: { block: 'value', port: 'OUT' }, to: { block: 'mb1', port: 'IN' } },
          { id: 'c3', from: { block: 'addr', port: 'OUT' }, to: { block: 'mb1', port: 'ADDR' } },
        ],
      };

      const result = transpileFBDToST(model);
      expect(result.success).toBe(true);
      expect(result.source).toContain('MODBUS_COIL(PumpRun,');
    });
  });

  describe('Logic Gates', () => {
    it('should generate AND gate logic', () => {
      const model: FBDModel = {
        name: 'AndTest',
        variables: {
          local: [
            { name: 'Input1', type: 'BOOL' },
            { name: 'Input2', type: 'BOOL' },
          ],
          outputs: [{ name: 'Result', type: 'BOOL' }],
        },
        blocks: [
          { id: 'in1', type: 'input', variableName: 'Input1', position: { x: 50, y: 50 }, outputs: [{ name: 'OUT', type: 'BOOL' }] },
          { id: 'in2', type: 'input', variableName: 'Input2', position: { x: 50, y: 100 }, outputs: [{ name: 'OUT', type: 'BOOL' }] },
          {
            id: 'and1',
            type: 'AND',
            position: { x: 150, y: 75 },
            inputs: [
              { name: 'IN1', type: 'BOOL' },
              { name: 'IN2', type: 'BOOL' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          { id: 'out1', type: 'output', variableName: 'Result', position: { x: 250, y: 75 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
        ],
        connections: [
          { id: 'c1', from: { block: 'in1', port: 'OUT' }, to: { block: 'and1', port: 'IN1' } },
          { id: 'c2', from: { block: 'in2', port: 'OUT' }, to: { block: 'and1', port: 'IN2' } },
          { id: 'c3', from: { block: 'and1', port: 'OUT' }, to: { block: 'out1', port: 'IN' } },
        ],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toMatch(/AND/);
      expect(result.source).toContain('Result :=');
    });

    it('should generate NOT gate logic', () => {
      const model: FBDModel = {
        name: 'NotTest',
        variables: {
          local: [{ name: 'Input', type: 'BOOL' }],
          outputs: [{ name: 'Output', type: 'BOOL' }],
        },
        blocks: [
          { id: 'in1', type: 'input', variableName: 'Input', position: { x: 50, y: 50 }, outputs: [{ name: 'OUT', type: 'BOOL' }] },
          {
            id: 'not1',
            type: 'NOT',
            position: { x: 150, y: 50 },
            inputs: [{ name: 'IN', type: 'BOOL' }],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          { id: 'out1', type: 'output', variableName: 'Output', position: { x: 250, y: 50 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
        ],
        connections: [
          { id: 'c1', from: { block: 'in1', port: 'OUT' }, to: { block: 'not1', port: 'IN' } },
          { id: 'c2', from: { block: 'not1', port: 'OUT' }, to: { block: 'out1', port: 'IN' } },
        ],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('NOT');
    });

    it('should generate OR gate logic', () => {
      const model: FBDModel = {
        name: 'OrTest',
        variables: { local: [], outputs: [] },
        blocks: [
          { id: 'c1', type: 'constant', dataType: 'BOOL', value: true, position: { x: 0, y: 0 }, outputs: [{ name: 'OUT', type: 'BOOL' }] },
          {
            id: 'c2',
            type: 'constant',
            dataType: 'BOOL',
            value: false,
            position: { x: 0, y: 50 },
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'or1',
            type: 'OR',
            position: { x: 100, y: 25 },
            inputs: [
              { name: 'IN1', type: 'BOOL' },
              { name: 'IN2', type: 'BOOL' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          { id: 'var1', type: 'variable', variableName: 'Result', position: { x: 200, y: 25 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
        ],
        connections: [
          { id: 'cn1', from: { block: 'c1', port: 'OUT' }, to: { block: 'or1', port: 'IN1' } },
          { id: 'cn2', from: { block: 'c2', port: 'OUT' }, to: { block: 'or1', port: 'IN2' } },
          { id: 'cn3', from: { block: 'or1', port: 'OUT' }, to: { block: 'var1', port: 'IN' } },
        ],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toMatch(/TRUE OR FALSE/);
    });

    it('should generate XOR, NAND, NOR gates', () => {
      // Just verify these block types are handled
      const model: FBDModel = {
        name: 'GatesTest',
        variables: { local: [], outputs: [] },
        blocks: [
          { id: 'c1', type: 'constant', dataType: 'BOOL', value: true, position: { x: 0, y: 0 }, outputs: [{ name: 'OUT', type: 'BOOL' }] },
          {
            id: 'c2',
            type: 'constant',
            dataType: 'BOOL',
            value: false,
            position: { x: 0, y: 50 },
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'xor1',
            type: 'XOR',
            position: { x: 100, y: 0 },
            inputs: [
              { name: 'IN1', type: 'BOOL' },
              { name: 'IN2', type: 'BOOL' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'nand1',
            type: 'NAND',
            position: { x: 100, y: 50 },
            inputs: [
              { name: 'IN1', type: 'BOOL' },
              { name: 'IN2', type: 'BOOL' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'nor1',
            type: 'NOR',
            position: { x: 100, y: 100 },
            inputs: [
              { name: 'IN1', type: 'BOOL' },
              { name: 'IN2', type: 'BOOL' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          { id: 'v1', type: 'variable', variableName: 'X', position: { x: 200, y: 0 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
          { id: 'v2', type: 'variable', variableName: 'Y', position: { x: 200, y: 50 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
          { id: 'v3', type: 'variable', variableName: 'Z', position: { x: 200, y: 100 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
        ],
        connections: [
          { id: 'cn1', from: { block: 'c1', port: 'OUT' }, to: { block: 'xor1', port: 'IN1' } },
          { id: 'cn2', from: { block: 'c2', port: 'OUT' }, to: { block: 'xor1', port: 'IN2' } },
          { id: 'cn3', from: { block: 'c1', port: 'OUT' }, to: { block: 'nand1', port: 'IN1' } },
          { id: 'cn4', from: { block: 'c2', port: 'OUT' }, to: { block: 'nand1', port: 'IN2' } },
          { id: 'cn5', from: { block: 'c1', port: 'OUT' }, to: { block: 'nor1', port: 'IN1' } },
          { id: 'cn6', from: { block: 'c2', port: 'OUT' }, to: { block: 'nor1', port: 'IN2' } },
          { id: 'cn7', from: { block: 'xor1', port: 'OUT' }, to: { block: 'v1', port: 'IN' } },
          { id: 'cn8', from: { block: 'nand1', port: 'OUT' }, to: { block: 'v2', port: 'IN' } },
          { id: 'cn9', from: { block: 'nor1', port: 'OUT' }, to: { block: 'v3', port: 'IN' } },
        ],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('XOR');
      expect(result.source).toContain('NOT (TRUE AND FALSE)'); // NAND
      expect(result.source).toContain('NOT (TRUE OR FALSE)'); // NOR
    });
  });

  describe('Comparison Operators', () => {
    it('should generate comparison operators', () => {
      const model: FBDModel = {
        name: 'CompareTest',
        variables: { local: [], outputs: [] },
        blocks: [
          { id: 'c1', type: 'constant', dataType: 'INT', value: 10, position: { x: 0, y: 0 }, outputs: [{ name: 'OUT', type: 'INT' }] },
          { id: 'c2', type: 'constant', dataType: 'INT', value: 20, position: { x: 0, y: 50 }, outputs: [{ name: 'OUT', type: 'INT' }] },
          {
            id: 'eq1',
            type: 'EQ',
            position: { x: 100, y: 0 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'lt1',
            type: 'LT',
            position: { x: 100, y: 50 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'gt1',
            type: 'GT',
            position: { x: 100, y: 100 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          { id: 'v1', type: 'variable', variableName: 'IsEqual', position: { x: 200, y: 0 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
          { id: 'v2', type: 'variable', variableName: 'IsLess', position: { x: 200, y: 50 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
          { id: 'v3', type: 'variable', variableName: 'IsGreater', position: { x: 200, y: 100 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
        ],
        connections: [
          { id: 'cn1', from: { block: 'c1', port: 'OUT' }, to: { block: 'eq1', port: 'IN1' } },
          { id: 'cn2', from: { block: 'c2', port: 'OUT' }, to: { block: 'eq1', port: 'IN2' } },
          { id: 'cn3', from: { block: 'c1', port: 'OUT' }, to: { block: 'lt1', port: 'IN1' } },
          { id: 'cn4', from: { block: 'c2', port: 'OUT' }, to: { block: 'lt1', port: 'IN2' } },
          { id: 'cn5', from: { block: 'c1', port: 'OUT' }, to: { block: 'gt1', port: 'IN1' } },
          { id: 'cn6', from: { block: 'c2', port: 'OUT' }, to: { block: 'gt1', port: 'IN2' } },
          { id: 'cn7', from: { block: 'eq1', port: 'OUT' }, to: { block: 'v1', port: 'IN' } },
          { id: 'cn8', from: { block: 'lt1', port: 'OUT' }, to: { block: 'v2', port: 'IN' } },
          { id: 'cn9', from: { block: 'gt1', port: 'OUT' }, to: { block: 'v3', port: 'IN' } },
        ],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('10 = 20');
      expect(result.source).toContain('10 < 20');
      expect(result.source).toContain('10 > 20');
    });

    it('should generate NE, LE, GE comparisons', () => {
      const model: FBDModel = {
        name: 'CompareTest2',
        variables: { local: [], outputs: [] },
        blocks: [
          { id: 'c1', type: 'constant', dataType: 'INT', value: 5, position: { x: 0, y: 0 }, outputs: [{ name: 'OUT', type: 'INT' }] },
          { id: 'c2', type: 'constant', dataType: 'INT', value: 5, position: { x: 0, y: 50 }, outputs: [{ name: 'OUT', type: 'INT' }] },
          {
            id: 'ne1',
            type: 'NE',
            position: { x: 100, y: 0 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'le1',
            type: 'LE',
            position: { x: 100, y: 50 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'ge1',
            type: 'GE',
            position: { x: 100, y: 100 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          { id: 'v1', type: 'variable', variableName: 'A', position: { x: 200, y: 0 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
          { id: 'v2', type: 'variable', variableName: 'B', position: { x: 200, y: 50 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
          { id: 'v3', type: 'variable', variableName: 'C', position: { x: 200, y: 100 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
        ],
        connections: [
          { id: 'cn1', from: { block: 'c1', port: 'OUT' }, to: { block: 'ne1', port: 'IN1' } },
          { id: 'cn2', from: { block: 'c2', port: 'OUT' }, to: { block: 'ne1', port: 'IN2' } },
          { id: 'cn3', from: { block: 'c1', port: 'OUT' }, to: { block: 'le1', port: 'IN1' } },
          { id: 'cn4', from: { block: 'c2', port: 'OUT' }, to: { block: 'le1', port: 'IN2' } },
          { id: 'cn5', from: { block: 'c1', port: 'OUT' }, to: { block: 'ge1', port: 'IN1' } },
          { id: 'cn6', from: { block: 'c2', port: 'OUT' }, to: { block: 'ge1', port: 'IN2' } },
          { id: 'cn7', from: { block: 'ne1', port: 'OUT' }, to: { block: 'v1', port: 'IN' } },
          { id: 'cn8', from: { block: 'le1', port: 'OUT' }, to: { block: 'v2', port: 'IN' } },
          { id: 'cn9', from: { block: 'ge1', port: 'OUT' }, to: { block: 'v3', port: 'IN' } },
        ],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('5 <> 5');
      expect(result.source).toContain('5 <= 5');
      expect(result.source).toContain('5 >= 5');
    });
  });

  describe('Math Operators', () => {
    it('should generate arithmetic operations', () => {
      const model: FBDModel = {
        name: 'MathTest',
        variables: { local: [], outputs: [] },
        blocks: [
          { id: 'c1', type: 'constant', dataType: 'INT', value: 10, position: { x: 0, y: 0 }, outputs: [{ name: 'OUT', type: 'INT' }] },
          { id: 'c2', type: 'constant', dataType: 'INT', value: 3, position: { x: 0, y: 50 }, outputs: [{ name: 'OUT', type: 'INT' }] },
          {
            id: 'add1',
            type: 'ADD',
            position: { x: 100, y: 0 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'INT' }],
          },
          {
            id: 'sub1',
            type: 'SUB',
            position: { x: 100, y: 50 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'INT' }],
          },
          {
            id: 'mul1',
            type: 'MUL',
            position: { x: 100, y: 100 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'INT' }],
          },
          {
            id: 'div1',
            type: 'DIV',
            position: { x: 100, y: 150 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'INT' }],
          },
          {
            id: 'mod1',
            type: 'MOD',
            position: { x: 100, y: 200 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'INT' }],
          },
          { id: 'v1', type: 'variable', variableName: 'Sum', position: { x: 200, y: 0 }, inputs: [{ name: 'IN', type: 'INT' }] },
          { id: 'v2', type: 'variable', variableName: 'Diff', position: { x: 200, y: 50 }, inputs: [{ name: 'IN', type: 'INT' }] },
          { id: 'v3', type: 'variable', variableName: 'Prod', position: { x: 200, y: 100 }, inputs: [{ name: 'IN', type: 'INT' }] },
          { id: 'v4', type: 'variable', variableName: 'Quot', position: { x: 200, y: 150 }, inputs: [{ name: 'IN', type: 'INT' }] },
          { id: 'v5', type: 'variable', variableName: 'Rem', position: { x: 200, y: 200 }, inputs: [{ name: 'IN', type: 'INT' }] },
        ],
        connections: [
          { id: 'cn1', from: { block: 'c1', port: 'OUT' }, to: { block: 'add1', port: 'IN1' } },
          { id: 'cn2', from: { block: 'c2', port: 'OUT' }, to: { block: 'add1', port: 'IN2' } },
          { id: 'cn3', from: { block: 'c1', port: 'OUT' }, to: { block: 'sub1', port: 'IN1' } },
          { id: 'cn4', from: { block: 'c2', port: 'OUT' }, to: { block: 'sub1', port: 'IN2' } },
          { id: 'cn5', from: { block: 'c1', port: 'OUT' }, to: { block: 'mul1', port: 'IN1' } },
          { id: 'cn6', from: { block: 'c2', port: 'OUT' }, to: { block: 'mul1', port: 'IN2' } },
          { id: 'cn7', from: { block: 'c1', port: 'OUT' }, to: { block: 'div1', port: 'IN1' } },
          { id: 'cn8', from: { block: 'c2', port: 'OUT' }, to: { block: 'div1', port: 'IN2' } },
          { id: 'cn9', from: { block: 'c1', port: 'OUT' }, to: { block: 'mod1', port: 'IN1' } },
          { id: 'cn10', from: { block: 'c2', port: 'OUT' }, to: { block: 'mod1', port: 'IN2' } },
          { id: 'cn11', from: { block: 'add1', port: 'OUT' }, to: { block: 'v1', port: 'IN' } },
          { id: 'cn12', from: { block: 'sub1', port: 'OUT' }, to: { block: 'v2', port: 'IN' } },
          { id: 'cn13', from: { block: 'mul1', port: 'OUT' }, to: { block: 'v3', port: 'IN' } },
          { id: 'cn14', from: { block: 'div1', port: 'OUT' }, to: { block: 'v4', port: 'IN' } },
          { id: 'cn15', from: { block: 'mod1', port: 'OUT' }, to: { block: 'v5', port: 'IN' } },
        ],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('10 + 3');
      expect(result.source).toContain('10 - 3');
      expect(result.source).toContain('10 * 3');
      expect(result.source).toContain('10 / 3');
      expect(result.source).toContain('10 MOD 3');
    });

    it('should generate ABS function', () => {
      const model: FBDModel = {
        name: 'AbsTest',
        variables: { local: [], outputs: [] },
        blocks: [
          { id: 'c1', type: 'constant', dataType: 'INT', value: -42, position: { x: 0, y: 0 }, outputs: [{ name: 'OUT', type: 'INT' }] },
          {
            id: 'abs1',
            type: 'ABS',
            position: { x: 100, y: 0 },
            inputs: [{ name: 'IN', type: 'INT' }],
            outputs: [{ name: 'OUT', type: 'INT' }],
          },
          { id: 'v1', type: 'variable', variableName: 'AbsValue', position: { x: 200, y: 0 }, inputs: [{ name: 'IN', type: 'INT' }] },
        ],
        connections: [
          { id: 'cn1', from: { block: 'c1', port: 'OUT' }, to: { block: 'abs1', port: 'IN' } },
          { id: 'cn2', from: { block: 'abs1', port: 'OUT' }, to: { block: 'v1', port: 'IN' } },
        ],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('ABS(-42)');
    });
  });

  describe('Topological Sort', () => {
    it('should execute blocks in dependency order', () => {
      // A chain: const -> add -> mul -> output
      // Must execute in that order
      const model: FBDModel = {
        name: 'ChainTest',
        variables: { local: [], outputs: [] },
        blocks: [
          { id: 'c1', type: 'constant', dataType: 'INT', value: 2, position: { x: 0, y: 0 }, outputs: [{ name: 'OUT', type: 'INT' }] },
          { id: 'c2', type: 'constant', dataType: 'INT', value: 3, position: { x: 0, y: 50 }, outputs: [{ name: 'OUT', type: 'INT' }] },
          {
            id: 'add1',
            type: 'ADD',
            position: { x: 100, y: 25 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'INT' }],
          },
          {
            id: 'mul1',
            type: 'MUL',
            position: { x: 200, y: 25 },
            inputs: [
              { name: 'IN1', type: 'INT' },
              { name: 'IN2', type: 'INT' },
            ],
            outputs: [{ name: 'OUT', type: 'INT' }],
          },
          { id: 'v1', type: 'variable', variableName: 'Result', position: { x: 300, y: 25 }, inputs: [{ name: 'IN', type: 'INT' }] },
        ],
        connections: [
          { id: 'cn1', from: { block: 'c1', port: 'OUT' }, to: { block: 'add1', port: 'IN1' } },
          { id: 'cn2', from: { block: 'c2', port: 'OUT' }, to: { block: 'add1', port: 'IN2' } },
          { id: 'cn3', from: { block: 'add1', port: 'OUT' }, to: { block: 'mul1', port: 'IN1' } },
          { id: 'cn4', from: { block: 'c1', port: 'OUT' }, to: { block: 'mul1', port: 'IN2' } },
          { id: 'cn5', from: { block: 'mul1', port: 'OUT' }, to: { block: 'v1', port: 'IN' } },
        ],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      // ADD should appear before MUL in the output
      const addIndex = result.source.indexOf('2 + 3');
      const mulIndex = result.source.indexOf('* 2');
      expect(addIndex).toBeLessThan(mulIndex);
    });

    it('should detect circular dependencies', () => {
      // Create a circular dependency: A -> B -> A
      const model: FBDModel = {
        name: 'CircularTest',
        variables: { local: [], outputs: [] },
        blocks: [
          {
            id: 'a',
            type: 'AND',
            position: { x: 0, y: 0 },
            inputs: [
              { name: 'IN1', type: 'BOOL' },
              { name: 'IN2', type: 'BOOL' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
          {
            id: 'b',
            type: 'OR',
            position: { x: 100, y: 0 },
            inputs: [
              { name: 'IN1', type: 'BOOL' },
              { name: 'IN2', type: 'BOOL' },
            ],
            outputs: [{ name: 'OUT', type: 'BOOL' }],
          },
        ],
        connections: [
          { id: 'cn1', from: { block: 'a', port: 'OUT' }, to: { block: 'b', port: 'IN1' } },
          { id: 'cn2', from: { block: 'b', port: 'OUT' }, to: { block: 'a', port: 'IN1' } },
        ],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]).toContain('Circular');
    });
  });

  describe('Value Formatting', () => {
    it('should format TIME values correctly', () => {
      const model: FBDModel = {
        name: 'TimeTest',
        variables: {
          local: [{ name: 'Delay', type: 'TIME', initialValue: 'T#2s500ms' }],
          outputs: [],
        },
        blocks: [],
        connections: [],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('Delay : TIME := T#2s500ms;');
    });

    it('should format REAL values with decimal point', () => {
      const model: FBDModel = {
        name: 'RealTest',
        variables: {
          local: [
            { name: 'Pi', type: 'REAL', initialValue: 3.14159 },
            { name: 'WholeNumber', type: 'REAL', initialValue: 100 },
          ],
          outputs: [],
        },
        blocks: [],
        connections: [],
      };

      const result = transpileFBDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('Pi : REAL := 3.14159;');
      expect(result.source).toContain('WholeNumber : REAL := 100.0;');
    });
  });
});

// =============================================================================
// LD Transpiler Tests
// =============================================================================

describe('LD to ST Transpiler', () => {
  describe('Basic Structure', () => {
    it('should generate PROGRAM header and END_PROGRAM', () => {
      const model: LDModel = {
        name: 'LadderTest',
        variables: { local: [], outputs: [] },
        rungs: [],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('PROGRAM LadderTest');
      expect(result.source).toContain('END_PROGRAM');
    });

    it('should declare local variables', () => {
      const model: LDModel = {
        name: 'VarTest',
        variables: {
          local: [
            { name: 'Flag', type: 'BOOL', initialValue: false },
            { name: 'Counter', type: 'INT', initialValue: 0 },
          ],
          outputs: [],
        },
        rungs: [],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('Flag : BOOL := FALSE;');
      expect(result.source).toContain('Counter : INT := 0;');
    });
  });

  describe('Contact Logic', () => {
    it('should generate NO contact as variable reference', () => {
      const model: LDModel = {
        name: 'ContactTest',
        variables: {
          local: [{ name: 'Switch', type: 'BOOL' }],
          outputs: [{ name: 'Motor', type: 'BOOL' }],
        },
        rungs: [
          {
            id: 'rung1',
            number: 1,
            elements: [
              { id: 'c1', type: 'contact_no', variable: 'Switch', position: { x: 50, y: 0 } },
              { id: 'o1', type: 'coil', variable: 'Motor', position: { x: 200, y: 0 } },
            ],
            connections: [],
          },
        ],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('_rung1_result := Switch;');
      expect(result.source).toContain('Motor := _rung1_result;');
    });

    it('should generate NC contact as NOT variable', () => {
      const model: LDModel = {
        name: 'NCContactTest',
        variables: {
          local: [{ name: 'Stop', type: 'BOOL' }],
          outputs: [{ name: 'Running', type: 'BOOL' }],
        },
        rungs: [
          {
            id: 'rung1',
            number: 1,
            elements: [
              { id: 'c1', type: 'contact_nc', variable: 'Stop', position: { x: 50, y: 0 } },
              { id: 'o1', type: 'coil', variable: 'Running', position: { x: 200, y: 0 } },
            ],
            connections: [],
          },
        ],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('NOT Stop');
    });

    it('should chain multiple contacts with AND', () => {
      const model: LDModel = {
        name: 'ChainTest',
        variables: {
          local: [
            { name: 'Start', type: 'BOOL' },
            { name: 'Safety', type: 'BOOL' },
          ],
          outputs: [{ name: 'Run', type: 'BOOL' }],
        },
        rungs: [
          {
            id: 'rung1',
            number: 1,
            elements: [
              { id: 'c1', type: 'contact_no', variable: 'Start', position: { x: 50, y: 0 } },
              { id: 'c2', type: 'contact_no', variable: 'Safety', position: { x: 100, y: 0 } },
              { id: 'o1', type: 'coil', variable: 'Run', position: { x: 200, y: 0 } },
            ],
            connections: [],
          },
        ],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('Start AND Safety');
    });
  });

  describe('Coil Types', () => {
    it('should generate standard coil assignment', () => {
      const model: LDModel = {
        name: 'CoilTest',
        variables: {
          local: [{ name: 'Input', type: 'BOOL' }],
          outputs: [{ name: 'Output', type: 'BOOL' }],
        },
        rungs: [
          {
            id: 'rung1',
            number: 1,
            elements: [
              { id: 'c1', type: 'contact_no', variable: 'Input', position: { x: 50, y: 0 } },
              { id: 'o1', type: 'coil', variable: 'Output', position: { x: 200, y: 0 } },
            ],
            connections: [],
          },
        ],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('Output := _rung1_result;');
    });

    it('should generate negated coil', () => {
      const model: LDModel = {
        name: 'NegCoilTest',
        variables: {
          local: [{ name: 'In', type: 'BOOL' }],
          outputs: [{ name: 'NotOut', type: 'BOOL' }],
        },
        rungs: [
          {
            id: 'rung1',
            number: 1,
            elements: [
              { id: 'c1', type: 'contact_no', variable: 'In', position: { x: 50, y: 0 } },
              { id: 'o1', type: 'coil_negated', variable: 'NotOut', position: { x: 200, y: 0 } },
            ],
            connections: [],
          },
        ],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('NotOut := NOT _rung1_result;');
    });

    it('should generate set/latch coil', () => {
      const model: LDModel = {
        name: 'SetCoilTest',
        variables: {
          local: [{ name: 'Trigger', type: 'BOOL' }],
          outputs: [{ name: 'Latched', type: 'BOOL' }],
        },
        rungs: [
          {
            id: 'rung1',
            number: 1,
            elements: [
              { id: 'c1', type: 'contact_no', variable: 'Trigger', position: { x: 50, y: 0 } },
              { id: 'o1', type: 'coil_set', variable: 'Latched', position: { x: 200, y: 0 } },
            ],
            connections: [],
          },
        ],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('IF _rung1_result THEN Latched := TRUE; END_IF;');
    });

    it('should generate reset/unlatch coil', () => {
      const model: LDModel = {
        name: 'ResetCoilTest',
        variables: {
          local: [{ name: 'Clear', type: 'BOOL' }],
          outputs: [{ name: 'Flag', type: 'BOOL' }],
        },
        rungs: [
          {
            id: 'rung1',
            number: 1,
            elements: [
              { id: 'c1', type: 'contact_no', variable: 'Clear', position: { x: 50, y: 0 } },
              { id: 'o1', type: 'coil_reset', variable: 'Flag', position: { x: 200, y: 0 } },
            ],
            connections: [],
          },
        ],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('IF _rung1_result THEN Flag := FALSE; END_IF;');
    });
  });

  describe('Function Blocks in Rungs', () => {
    it('should generate timer FB call with inputs', () => {
      const model: LDModel = {
        name: 'TimerLDTest',
        variables: {
          local: [
            { name: 'Start', type: 'BOOL' },
            { name: 'DelayTimer', type: 'TON' },
          ],
          outputs: [{ name: 'Done', type: 'BOOL' }],
        },
        rungs: [
          {
            id: 'rung1',
            number: 1,
            elements: [
              { id: 'c1', type: 'contact_no', variable: 'Start', position: { x: 50, y: 0 } },
              {
                id: 'fb1',
                type: 'function_block',
                fbType: 'TON',
                instance: 'DelayTimer',
                parameters: { IN: 'CONNECTED', PT: 'T#5s' },
                outputs: { Q: 'Done' },
                position: { x: 150, y: 0 },
              },
            ],
            connections: [],
          },
        ],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('DelayTimer(IN := _rung1_result, PT := T#5s);');
      expect(result.source).toContain('Done := DelayTimer.Q;');
    });
  });

  describe('Multiple Rungs', () => {
    it('should generate code for multiple rungs with comments', () => {
      const model: LDModel = {
        name: 'MultiRungTest',
        variables: {
          local: [
            { name: 'A', type: 'BOOL' },
            { name: 'B', type: 'BOOL' },
          ],
          outputs: [
            { name: 'X', type: 'BOOL' },
            { name: 'Y', type: 'BOOL' },
          ],
        },
        rungs: [
          {
            id: 'rung1',
            number: 1,
            comment: 'First rung - direct logic',
            elements: [
              { id: 'c1', type: 'contact_no', variable: 'A', position: { x: 50, y: 0 } },
              { id: 'o1', type: 'coil', variable: 'X', position: { x: 200, y: 0 } },
            ],
            connections: [],
          },
          {
            id: 'rung2',
            number: 2,
            comment: 'Second rung - inverted logic',
            elements: [
              { id: 'c2', type: 'contact_nc', variable: 'B', position: { x: 50, y: 0 } },
              { id: 'o2', type: 'coil', variable: 'Y', position: { x: 200, y: 0 } },
            ],
            connections: [],
          },
        ],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('(* Rung 1: First rung - direct logic *)');
      expect(result.source).toContain('(* Rung 2: Second rung - inverted logic *)');
      expect(result.source).toContain('_rung1_result := A;');
      expect(result.source).toContain('_rung2_result := NOT B;');
    });
  });

  describe('Error Handling', () => {
    it('should handle empty rungs gracefully', () => {
      const model: LDModel = {
        name: 'EmptyRungTest',
        variables: { local: [], outputs: [] },
        rungs: [
          {
            id: 'rung1',
            number: 1,
            elements: [],
            connections: [],
          },
        ],
      };

      const result = transpileLDToST(model);

      expect(result.success).toBe(true);
      // Should generate rung result but with TRUE (no contacts)
      expect(result.source).toContain('_rung1_result := TRUE;');
    });
  });

  it('should emit Modbus helper bindings for LD function blocks', () => {
    const model: LDModel = {
      name: 'LDModbus',
      variables: {
        local: [{ name: 'PumpRun', type: 'BOOL' }],
        outputs: [],
      },
      rungs: [
        {
          id: 'rung1',
          number: 1,
          elements: [
            {
              id: 'mb_ld_1',
              type: 'function_block',
              fbType: 'MB_COIL',
              instance: 'MB1',
              parameters: { IN: 'PumpRun', ADDR: '1' },
              outputs: { STATUS: 'PumpRun' },
            },
          ],
          connections: [],
        },
      ],
    };

    const result = transpileLDToST(model);
    expect(result.success).toBe(true);
    expect(result.source).toContain('MODBUS_COIL(PumpRun, 1);');
  });

  it('fails closed instead of silently dropping invalid LD semantics', () => {
    const base: LDModel = {
      name: 'FailClosedLD',
      variables: {
        local: [{ name: 'Start', type: 'BOOL' }],
        outputs: [{ name: 'Out1', type: 'BOOL' }],
      },
      rungs: [
        {
          id: 'rung_1',
          number: 1,
          elements: [
            { id: 'contact_1', type: 'contact_no', variable: 'Start' },
            { id: 'coil_1', type: 'coil', variable: 'Out1' },
          ],
          connections: [],
        },
      ],
    };

    const invalidModels: Array<[string, unknown]> = [
      ['unknown element type', { ...base, rungs: [{ ...base.rungs[0], elements: [{ id: 'bad', type: 'NOT_A_REAL_TYPE' }] }] }],
      [
        'unknown contact type',
        { ...base, rungs: [{ ...base.rungs[0], elements: [{ id: 'bad', type: 'contact_UNKNOWN', variable: 'Start' }] }] },
      ],
      [
        'edge contact on an unknown variable',
        { ...base, rungs: [{ ...base.rungs[0], elements: [{ id: 'bad', type: 'contact_p', variable: 'Missing' }] }] },
      ],
      ['contact without variable', { ...base, rungs: [{ ...base.rungs[0], elements: [{ id: 'bad', type: 'contact_no' }] }] }],
      ['coil without variable', { ...base, rungs: [{ ...base.rungs[0], elements: [{ id: 'bad', type: 'coil' }] }] }],
      ['FB without type or instance', { ...base, rungs: [{ ...base.rungs[0], elements: [{ id: 'bad', type: 'function_block' }] }] }],
      ['non-empty legacy connections', { ...base, rungs: [{ ...base.rungs[0], connections: [{ from: 'contact_1', to: 'coil_1' }] }] }],
      [
        'out-of-range branch',
        {
          ...base,
          rungs: [
            {
              id: 'rung_1',
              number: 1,
              gridConfig: { rows: 1, cols: 1, cellWidth: 80, cellHeight: 60 },
              grid: [[{ element: { id: 'contact_1', type: 'contact_no', variable: 'Start', row: 0, col: 0 } }]],
              branches: [{ id: 'bad_branch', startCol: 0, endCol: 2, rows: [0, 1] }],
            },
          ],
        },
      ],
      [
        'duplicate case-insensitive variables',
        {
          ...base,
          variables: {
            local: [
              { name: 'Start', type: 'BOOL' },
              { name: 'start', type: 'BOOL' },
            ],
            outputs: [{ name: 'Out1', type: 'BOOL' }],
          },
        },
      ],
      [
        'duplicate output writer',
        {
          ...base,
          rungs: [
            base.rungs[0],
            {
              ...base.rungs[0],
              id: 'rung_2',
              number: 2,
              elements: [
                { id: 'contact_2', type: 'contact_no', variable: 'Start' },
                { id: 'coil_2', type: 'coil', variable: 'Out1' },
              ],
              connections: [],
            },
          ],
        },
      ],
    ];

    for (const [label, model] of invalidModels) {
      const result = transpileLDToST(model as LDModel);
      expect(result.success, label).toBe(false);
      expect(result.source, label).toBe('');
      expect(result.errors.length, label).toBeGreaterThan(0);
    }
  });

  it('protects writable ownership, generated state, and grid power paths', () => {
    const grid = (element: Record<string, unknown>, hasWire = true) => ({
      name: 'StrictGrid',
      variables: {
        local: [{ name: 'Start', type: 'BOOL' }],
        inputs: [{ name: 'In', type: 'BOOL', address: '%I0.0' }],
        outputs: [{ name: 'Out', type: 'BOOL' }],
      },
      rungs: [
        {
          id: 'rung_1',
          number: 1,
          gridConfig: { rows: 1, cols: 1, cellWidth: 80, cellHeight: 60 },
          grid: [[{ element: { ...element, row: 0, col: 0 }, hasWire }]],
          branches: [],
        },
      ],
    });
    const invalid = [
      grid({ id: 'coil', type: 'coil', variable: 'In' }),
      {
        ...grid({ id: 'coil', type: 'coil', variable: 'Out' }),
        variables: { local: [{ name: '_rung1_result', type: 'BOOL' }], outputs: [{ name: 'Out', type: 'BOOL' }] },
      },
      grid({ id: 'contact', type: 'contact_no', variable: 'Start' }, false),
      {
        ...grid({ id: 'coil', type: 'coil', variable: 'Out' }),
        rungs: [
          {
            id: 'rung_1',
            number: 1,
            gridConfig: { rows: 2, cols: 1, cellWidth: 80, cellHeight: 60 },
            grid: [
              [{ element: null, hasWire: true }],
              [{ element: { id: 'orphan', type: 'contact_no', variable: 'Start', row: 1, col: 0 }, hasWire: true }],
            ],
            branches: [],
          },
        ],
      },
      { ...grid({ id: 'mb', type: 'function_block', fbType: 'MB_COIL', instance: 'MB1', parameters: { IN: 'Out', EVIL: 'FALSE' } }) },
      { name: 'BadInitializer', variables: { local: [{ name: 'Bad', type: 'BOOL', initialValue: 'oops' }], outputs: [] }, rungs: [] },
      {
        name: 'BadTimerPorts',
        variables: {
          local: [
            { name: 'Timer', type: 'TON' },
            { name: 'IntOut', type: 'INT' },
          ],
          outputs: [],
        },
        rungs: [
          {
            id: 'rung_1',
            number: 1,
            elements: [
              {
                id: 'timer',
                type: 'function_block',
                fbType: 'TON',
                instance: 'Timer',
                parameters: { PT: 'TRUE' },
                outputs: { Q: 'IntOut' },
              },
            ],
            connections: [],
          },
        ],
      },
      {
        name: 'BadModbusInput',
        variables: { local: [], outputs: [] },
        rungs: [
          {
            id: 'rung_1',
            number: 1,
            elements: [{ id: 'mb', type: 'function_block', fbType: 'MB_COIL', instance: 'MB1', parameters: { IN: 'Missing' } }],
            connections: [],
          },
        ],
      },
    ];
    for (const model of invalid) {
      const result = transpileLDToST(model as LDModel);
      expect(result.success).toBe(false);
      expect(result.source).toBe('');
      expect(result.errors.length).toBeGreaterThan(0);
    }

    const mapped = transpileLDToST({
      name: 'MappedLocal',
      variables: { local: [{ name: 'Mapped', type: 'BOOL', address: '%M200.0' }], outputs: [] },
      rungs: [],
    });
    expect(mapped).toMatchObject({ success: true });
    expect(mapped.source).toContain('Mapped AT %M200.0 : BOOL;');
    expect(assemble(compileST(mapped.source)).bytecode.length).toBeGreaterThan(0);

    const latch = {
      name: 'LatchPair',
      variables: {
        local: [
          { name: 'Start', type: 'BOOL' },
          { name: 'Stop', type: 'BOOL' },
        ],
        outputs: [{ name: 'Latched', type: 'BOOL' }],
      },
      rungs: [
        {
          id: 'rung_1',
          number: 1,
          elements: [
            { id: 'start', type: 'contact_no', variable: 'Start' },
            { id: 'set', type: 'coil_set', variable: 'Latched' },
          ],
          connections: [],
        },
        {
          id: 'rung_2',
          number: 2,
          elements: [
            { id: 'stop', type: 'contact_no', variable: 'Stop' },
            { id: 'reset', type: 'coil_reset', variable: 'Latched' },
          ],
          connections: [],
        },
      ],
    };
    expect(transpileLDToST(latch as LDModel).success).toBe(true);
    expect(transpileLDToST({ ...latch, rungs: [...latch.rungs, { ...latch.rungs[0], id: 'rung_3', number: 3 }] } as LDModel).success).toBe(
      false,
    );
    expect(
      transpileLDToST({
        ...latch,
        rungs: [
          {
            id: 'rung_1',
            number: 1,
            elements: [
              { id: 'start', type: 'contact_no', variable: 'Start' },
              { id: 'set', type: 'coil_set', variable: 'Latched' },
              { id: 'reset', type: 'coil_reset', variable: 'Latched' },
            ],
            connections: [],
          },
        ],
      } as LDModel),
    ).toMatchObject({ success: false, source: '' });

    const disconnectedBranch = {
      name: 'DisconnectedBranch',
      variables: { local: [{ name: 'Start', type: 'BOOL' }], outputs: [] },
      rungs: [
        {
          id: 'rung_1',
          number: 1,
          gridConfig: { rows: 3, cols: 1, cellWidth: 80, cellHeight: 60 },
          grid: [
            [{ element: null, hasWire: true }],
            [{ element: { id: 'lower_1', type: 'contact_no', variable: 'Start', row: 1, col: 0 }, hasWire: true }],
            [{ element: { id: 'lower_2', type: 'contact_no', variable: 'Start', row: 2, col: 0 }, hasWire: true }],
          ],
          branches: [{ id: 'bad_branch', startCol: 0, endCol: 0, rows: [1, 2] }],
        },
      ],
    };
    expect(transpileLDToST(disconnectedBranch as LDModel)).toMatchObject({ success: false, source: '' });
  });
});

describe('SFC scan semantics (LNG-024, LNG-025, LNG-002)', () => {
  const chart = (overrides: Partial<SFCModel> = {}): SFCModel => ({
    name: 'Chart',
    variables: { local: [], outputs: [{ name: 'Out', type: 'INT' }] },
    steps: [
      { id: 'a', name: 'A', isInitial: true, position: { x: 0, y: 0 } },
      { id: 'b', name: 'B', isInitial: false, position: { x: 0, y: 1 }, actions: [{ qualifier: 'N', actionName: 'Bump' }] },
      { id: 'c', name: 'C', isInitial: false, position: { x: 0, y: 2 } },
    ],
    transitions: [
      { id: 'ab', fromStep: 'a', toStep: 'b', condition: 'TRUE' },
      { id: 'bc', fromStep: 'b', toStep: 'c', condition: 'TRUE' },
    ],
    actions: [{ id: 'bump', name: 'Bump', type: 'ST', body: 'Out := Out + 1;' }],
    ...overrides,
  });
  const rejected = (model: SFCModel) => {
    const result = transpileSFCToST(model);
    expect(result.success).toBe(false);
    expect(result.source).toBe('');
    return result.errors;
  };

  it('evaluates every transition before any is applied, so a chain crosses one per scan', () => {
    const result = transpileSFCToST(chart());
    expect(result.success).toBe(true);
    const lines = result.source.split('\n');
    const lastEvaluation = lines.map((line, index) => (line.startsWith('_F_') ? index : -1)).reduce((a, b) => Math.max(a, b));
    const firstApply = lines.findIndex((line) => /^IF _F_\w+ THEN X_/.test(line));
    expect(lastEvaluation).toBeGreaterThan(0);
    expect(firstApply).toBeGreaterThan(lastEvaluation);
    // Actions run on the state the scan started with, before transitions change it
    expect(lines.findIndex((line) => line.includes('Out := Out + 1;'))).toBeLessThan(lines.findIndex((line) => line.startsWith('_F_')));
    expect(assemble(compileST(result.source)).bytecode.length).toBeGreaterThan(0);
  });

  it('lets the lowest priority number win a selection, and the file order when there is none', () => {
    const base = chart({
      transitions: [
        { id: 'late', fromStep: 'a', toStep: 'b', condition: 'TRUE', priority: 2 },
        { id: 'early', fromStep: 'a', toStep: 'c', condition: 'TRUE', priority: 1 },
      ],
    });
    const prioritised = transpileSFCToST(base).source;
    // the condition is evaluated once, into its own state, and the transition reads it (LNG-006 shows it online)
    expect(prioritised).toContain('_C_early := (TRUE);');
    expect(prioritised).toContain('_F_early := X_a AND _C_early;');
    expect(prioritised).toContain('_F_late := X_a AND _C_late AND NOT _F_early;');

    const ordered = transpileSFCToST(
      chart({
        transitions: [
          { id: 'first', fromStep: 'a', toStep: 'b', condition: 'TRUE' },
          { id: 'second', fromStep: 'a', toStep: 'c', condition: 'TRUE' },
        ],
      }),
    ).source;
    expect(ordered).toContain('_F_second := X_a AND _C_second AND NOT _F_first;');
  });

  it('leaves all the steps of a convergence and enters all those of a divergence', () => {
    const result = transpileSFCToST(
      chart({
        steps: [
          { id: 'a', name: 'A', isInitial: true, position: { x: 0, y: 0 } },
          { id: 'b', name: 'B', isInitial: false, position: { x: 0, y: 1 } },
          { id: 'c', name: 'C', isInitial: false, position: { x: 1, y: 1 } },
          { id: 'd', name: 'D', isInitial: false, position: { x: 0, y: 2 } },
        ],
        transitions: [
          { id: 'fork', fromStep: 'a', toStep: 'b', toSteps: ['b', 'c'], condition: 'TRUE' },
          { id: 'join', fromStep: 'b', toStep: 'd', fromSteps: ['b', 'c'], condition: 'TRUE' },
        ],
        actions: [],
      }),
    );
    expect(result.success).toBe(true);
    expect(result.source).toContain('_F_join := X_b AND X_c AND _C_join;');
    expect(result.source).toContain('IF _F_fork THEN X_b := TRUE; END_IF;');
    expect(result.source).toContain('IF _F_fork THEN X_c := TRUE; END_IF;');
    expect(result.source).toContain('IF _F_join THEN X_c := FALSE; END_IF;');
  });

  it('rejects a transition whose list of steps is unknown, repeated or does not start with its step', () => {
    const transition = (extra: Record<string, unknown>) =>
      chart({ transitions: [{ id: 'ab', fromStep: 'a', toStep: 'b', condition: 'TRUE', ...extra } as SFCModel['transitions'][number]] });
    expect(rejected(transition({ toSteps: ['b', 'ghost'] }))).toEqual([
      expect.stringContaining("Transition 'ab' toSteps must list known steps"),
    ]);
    expect(rejected(transition({ toSteps: ['c', 'b'] }))).toEqual([
      expect.stringContaining("Transition 'ab' toSteps must start with toStep 'b'"),
    ]);
    expect(rejected(transition({ fromSteps: ['a', 'a'] }))).toEqual([
      expect.stringContaining("Transition 'ab' fromSteps lists a step twice"),
    ]);
    expect(rejected(transition({ priority: 'high' }))).toEqual([expect.stringContaining("Transition 'ab' priority must be a number")]);
  });

  it('translates the qualifiers N, S, R, L, D, P, P0 and P1 and compiles them', () => {
    const qualifiers = ['N', 'S', 'R', 'L', 'D', 'P', 'P0', 'P1'] as const;
    const model = chart({
      steps: [
        {
          id: 'a',
          name: 'A',
          isInitial: true,
          position: { x: 0, y: 0 },
          actions: qualifiers.map((qualifier) => ({
            qualifier,
            actionName: 'Bump',
            ...(qualifier === 'L' || qualifier === 'D' ? { time: 'T#2s' } : {}),
          })),
        },
      ],
      transitions: [],
    });
    const result = transpileSFCToST(model);
    expect(result.success).toBe(true);
    expect(assemble(compileST(result.source)).bytecode.length).toBeGreaterThan(0);
  });

  it('names the step and the qualifier it cannot translate, and the times that are missing or wrong', () => {
    const withAction = (action: Record<string, unknown>) =>
      chart({
        steps: [{ id: 'a', name: 'A', isInitial: true, position: { x: 0, y: 0 }, actions: [{ actionName: 'Bump', ...action } as never] }],
        transitions: [],
      });
    for (const qualifier of ['SD', 'DS', 'SL', 'X']) {
      expect(rejected(withAction({ qualifier }))).toEqual([
        `Step 'a' action qualifier '${qualifier}' is not supported (supported: N, S, R, L, D, P, P0, P1)`,
      ]);
    }
    expect(rejected(withAction({ qualifier: 'L' }))).toEqual(["Step 'a' L action qualifier needs a time, such as T#2s"]);
    expect(rejected(withAction({ qualifier: 'D', time: 'soon' }))).toEqual([
      expect.stringContaining("Step 'a' D action qualifier has an invalid time"),
    ]);
    // without its prefix the program would hold `2s`, which the compiler refuses far from the step
    expect(rejected(withAction({ qualifier: 'L', time: '2s' }))).toEqual([
      "Step 'a' L action qualifier has an invalid time: 2s is written T#2s",
    ]);
    expect(rejected(withAction({ qualifier: 'P', time: 'T#1s' }))).toEqual(["Step 'a' P action qualifier does not support time"]);
  });

  it('declares a variable whose initial value is null without an initializer', () => {
    const result = transpileSFCToST(
      chart({ variables: { local: [{ name: 'Flag', type: 'BOOL', initialValue: null }], outputs: [{ name: 'Out', type: 'INT' }] } }),
    );
    expect(result.success).toBe(true);
    expect(result.source).toContain('Flag : BOOL;');
    expect(result.source).not.toMatch(/Flag : BOOL :=/);
  });

  it('reads .X and .T of a step in conditions and in action bodies, by name or id, and refuses to assign them', () => {
    const result = transpileSFCToST(
      chart({
        transitions: [{ id: 'bc', fromStep: 'b', toStep: 'c', condition: "b.X AND B.T >= T#1s AND Name = 'b.T'" }],
        actions: [{ id: 'bump', name: 'Bump', type: 'ST', body: 'IF A.X THEN Out := Out + 1; END_IF;' }],
      }),
    );
    expect(result.success).toBe(true);
    expect(result.source).toContain("(X_b AND T_b.ET >= T#1s AND Name = 'b.T')");
    expect(result.source).toContain('IF X_a THEN Out := Out + 1; END_IF;');

    expect(rejected(chart({ actions: [{ id: 'bump', name: 'Bump', type: 'ST', body: 'A.X := FALSE;' }] }))).toEqual([
      expect.stringContaining("assigns to the step flag 'A.X', which is read only"),
    ]);
    expect(rejected(chart({ variables: { local: [{ name: 'a', type: 'BOOL' }], outputs: [] } }))).toEqual([
      expect.stringContaining("Variable name 'a' collides with a step"),
    ]);
  });
});

describe('FBD wiring and types (LNG-023, LNG-002)', () => {
  const block = (id: string, type: string, extra: Record<string, unknown> = {}) => ({ id, type, position: { x: 0, y: 0 }, ...extra });
  const wire = (id: string, from: string, fromPort: string, to: string, toPort: string) => ({
    id,
    from: { block: from, port: fromPort },
    to: { block: to, port: toPort },
  });
  const model = (blocks: unknown[], connections: unknown[], variables: Record<string, unknown[]> = {}): FBDModel =>
    ({
      name: 'Wired',
      variables: { local: [], outputs: [], ...variables },
      blocks,
      connections,
    }) as unknown as FBDModel;
  const rejected = (input: FBDModel) => {
    const result = transpileFBDToST(input);
    expect(result.success).toBe(false);
    expect(result.source).toBe('');
    return result.errors;
  };

  it('keeps REAL through numeric blocks: temporaries are REAL, never INT', () => {
    const result = transpileFBDToST(
      model(
        [
          block('r1', 'input', { variableName: 'R1' }),
          block('two', 'constant', { dataType: 'INT', value: 2 }),
          block('mul', 'MUL'),
          block('out', 'output', { variableName: 'Out' }),
        ],
        [wire('w1', 'r1', 'OUT', 'mul', 'IN1'), wire('w2', 'two', 'OUT', 'mul', 'IN2'), wire('w3', 'mul', 'OUT', 'out', 'IN')],
        { local: [{ name: 'R1', type: 'REAL' }], outputs: [{ name: 'Out', type: 'REAL' }] },
      ),
    );
    expect(result.success).toBe(true);
    expect(result.source).toContain('_mul_OUT : REAL;');
    // The integer constant meets a REAL: it is written as one
    expect(result.source).toContain('_mul_OUT := R1 * 2.0;');
    expect(assemble(compileST(result.source)).bytecode.length).toBeGreaterThan(0);
  });

  it('rejects inputs of different types and a type it cannot determine, naming the block', () => {
    const mixed = model(
      [
        block('a', 'input', { variableName: 'Count' }),
        block('b', 'input', { variableName: 'Level' }),
        block('sum', 'ADD'),
        block('out', 'output', { variableName: 'Out' }),
      ],
      [wire('w1', 'a', 'OUT', 'sum', 'IN1'), wire('w2', 'b', 'OUT', 'sum', 'IN2'), wire('w3', 'sum', 'OUT', 'out', 'IN')],
      {
        local: [
          { name: 'Count', type: 'INT' },
          { name: 'Level', type: 'REAL' },
        ],
        outputs: [{ name: 'Out', type: 'REAL' }],
      },
    );
    expect(rejected(mixed)).toEqual([expect.stringMatching(/block 'sum' \(ADD\): its inputs have different types \(INT, REAL\)/)]);

    const unknown = model(
      [
        block('a', 'input', { variableName: 'Ghost' }),
        block('n', 'constant', { dataType: 'BOOL', value: true }),
        block('sum', 'ADD'),
        block('out', 'output', { variableName: 'Out' }),
      ],
      [wire('w1', 'a', 'OUT', 'sum', 'IN1'), wire('w3', 'sum', 'OUT', 'out', 'IN')],
    );
    expect(rejected(unknown).join('\n')).toContain("block 'sum' (ADD)");
  });

  it('names the block and the port of an input that is not wired', () => {
    const open = model(
      [block('in1', 'input', { variableName: 'A' }), block('and1', 'AND'), block('out', 'output', { variableName: 'Res' })],
      [wire('c1', 'in1', 'OUT', 'and1', 'IN1'), wire('c2', 'and1', 'OUT', 'out', 'IN')],
      { local: [{ name: 'A', type: 'BOOL' }], outputs: [{ name: 'Res', type: 'BOOL' }] },
    );
    expect(rejected(open)).toEqual(["FBD block 'and1' (AND): input 'IN2' is not wired"]);
    expect(rejected(model([block('out', 'output', { variableName: 'Res' })], []))).toEqual([
      "FBD block 'out' (output): input 'IN' is not wired",
    ]);
  });

  it('leaves an open input of a function block at its default instead of passing 0', () => {
    const result = transpileFBDToST(
      model(
        [
          block('on', 'constant', { dataType: 'BOOL', value: true }),
          block('count', 'CTU', { instanceName: 'Parts' }),
          block('out', 'output', { variableName: 'Full' }),
        ],
        [wire('c1', 'on', 'OUT', 'count', 'CU'), wire('c2', 'count', 'Q', 'out', 'IN')],
        { outputs: [{ name: 'Full', type: 'BOOL' }] },
      ),
    );
    expect(result.success).toBe(true);
    expect(result.source).toContain('Parts(CU := TRUE);');
  });

  it('takes more than two inputs on a gate and the ports it was given', () => {
    const ports = ['IN1', 'IN2', 'IN3'].map((name) => ({ name, type: 'BOOL' }));
    const consts = ['a', 'b', 'c'].map((id, index) => block(id, 'constant', { dataType: 'BOOL', value: index !== 1 }));
    const result = transpileFBDToST(
      model(
        [
          ...consts,
          block('or3', 'OR', { inputs: ports }),
          block('nor3', 'NOR', { inputs: ports }),
          block('o1', 'output', { variableName: 'X' }),
          block('o2', 'output', { variableName: 'Y' }),
        ],
        [
          wire('w1', 'a', 'OUT', 'or3', 'IN1'),
          wire('w2', 'b', 'OUT', 'or3', 'IN2'),
          wire('w3', 'c', 'OUT', 'or3', 'IN3'),
          wire('w4', 'a', 'OUT', 'nor3', 'IN1'),
          wire('w5', 'b', 'OUT', 'nor3', 'IN2'),
          wire('w6', 'c', 'OUT', 'nor3', 'IN3'),
          wire('w7', 'or3', 'OUT', 'o1', 'IN'),
          wire('w8', 'nor3', 'OUT', 'o2', 'IN'),
        ],
        {
          outputs: [
            { name: 'X', type: 'BOOL' },
            { name: 'Y', type: 'BOOL' },
          ],
        },
      ),
    );
    expect(result.success).toBe(true);
    expect(result.source).toContain('TRUE OR FALSE OR TRUE');
    expect(result.source).toContain('NOT (TRUE OR FALSE OR TRUE)');
  });

  it('rejects a block it does not translate and a feedback loop, naming the block', () => {
    expect(rejected(model([block('mystery', 'MY_USER_FB', { instanceName: 'm' })], []))).toEqual([
      expect.stringContaining("block 'mystery' (MY_USER_FB)"),
    ]);
    // A palette function that has no translation yet is refused as well, not turned into a comment
    expect(rejected(model([block('root', 'SQRT')], []))).toEqual([expect.stringContaining("block 'root' (SQRT)")]);
    const loop = model(
      [block('first', 'OR'), block('second', 'AND')],
      [wire('w1', 'first', 'OUT', 'second', 'IN1'), wire('w2', 'second', 'OUT', 'first', 'IN1')],
    );
    expect(rejected(loop)).toEqual([expect.stringMatching(/Circular dependency detected involving block: (first|second)/)]);
  });

  it('declares the input variables the blocks read', () => {
    const result = transpileFBDToST(
      model(
        [block('in1', 'input', { variableName: 'Start' }), block('out', 'output', { variableName: 'Run' })],
        [wire('w', 'in1', 'OUT', 'out', 'IN')],
        { inputs: [{ name: 'Start', type: 'BOOL', address: '%I0.0' }], outputs: [{ name: 'Run', type: 'BOOL' }] },
      ),
    );
    expect(result.success).toBe(true);
    expect(result.source).toMatch(/VAR_INPUT\s+Start AT %I0\.0 : BOOL;/);
    expect(assemble(compileST(result.source)).bytecode.length).toBeGreaterThan(0);
  });

  it('refuses a constant with no value, and names or comments that would end the statement or the comment', () => {
    const base = (blocks: unknown[], variables: Record<string, unknown[]> = {}) => model(blocks, [], variables);
    expect(rejected(base([block('c', 'constant', { dataType: 'INT' })]))).toEqual(["FBD block 'c' (constant): it has no value"]);
    expect(rejected(base([block('t', 'TON', { instanceName: 'T1; Out := TRUE' })]))).toEqual([
      expect.stringContaining("the instance name 'T1; Out := TRUE' is not an identifier"),
    ]);
    expect(rejected(base([block('v', 'variable', { variableName: 'A := TRUE; B' })]))).toEqual([
      expect.stringContaining('is not a variable'),
    ]);
    expect(rejected(base([block('n', 'NOT', { comment: 'x *) Out := TRUE; (*' })]))).toEqual([
      expect.stringContaining('the comment must not contain ST comment delimiters'),
    ]);
    expect(
      rejected(
        base([], {
          local: [
            { name: 'Bad Name', type: 'BOOL' },
            { name: 'Ok', type: 'INT; END_VAR' },
          ],
        }),
      ).length,
    ).toBe(2);
    // A string constant keeps its quotes
    const text = transpileFBDToST(
      model(
        [block('s', 'constant', { dataType: 'STRING', value: "it's" }), block('out', 'output', { variableName: 'Label' })],
        [wire('w', 's', 'OUT', 'out', 'IN')],
        { outputs: [{ name: 'Label', type: 'STRING' }] },
      ),
    );
    expect(text.success).toBe(true);
    expect(text.source).toContain("Label := 'it''s';");
  });

  it('refuses to write to an input block and takes the type of a block output from its consumer', () => {
    const wired = model(
      [block('on', 'constant', { dataType: 'BOOL', value: true }), block('in1', 'input', { variableName: 'A' })],
      [wire('w', 'on', 'OUT', 'in1', 'IN')],
      { local: [{ name: 'A', type: 'BOOL' }] },
    );
    expect(rejected(wired)).toEqual([expect.stringContaining("block 'in1' (input): its input 'IN' is wired")]);

    const subscribe = transpileFBDToST(
      model(
        [
          block('on', 'constant', { dataType: 'BOOL', value: true }),
          block('sub', 'COMM_SUBSCRIBE', { instanceName: 'Sub' }),
          block('out', 'output', { variableName: 'Level' }),
        ],
        [wire('c1', 'on', 'OUT', 'sub', 'EN'), wire('c2', 'sub', 'OUT', 'out', 'IN')],
        { outputs: [{ name: 'Level', type: 'REAL' }] },
      ),
    );
    expect(subscribe.success).toBe(true);
    expect(subscribe.source).toContain('_sub_OUT : REAL;');
  });
});

describe('LD power flow (LNG-021, LNG-022, LNG-002)', () => {
  const model = (rungs: unknown[], extra: Record<string, unknown[]> = {}): LDModel =>
    ({
      name: 'Flow',
      variables: {
        local: [
          { name: 'Timer', type: 'TON' },
          { name: 'Count', type: 'CTU' },
        ],
        inputs: [
          { name: 'A', type: 'BOOL', address: '%I0.0' },
          { name: 'B', type: 'BOOL', address: '%I0.1' },
          { name: 'C', type: 'BOOL', address: '%I0.2' },
        ],
        outputs: [
          { name: 'X', type: 'BOOL' },
          { name: 'Y', type: 'BOOL' },
        ],
        ...extra,
      },
      rungs,
    }) as unknown as LDModel;
  const legacy = (id: string, number: number, elements: unknown[]) => ({ id, number, elements, connections: [] });
  const contact = (id: string, variable: string, type = 'contact_no') => ({ id, type, variable });
  const rejected = (input: LDModel) => {
    const result = transpileLDToST(input);
    expect(result.success).toBe(false);
    expect(result.source).toBe('');
    return result.errors;
  };

  it('takes power for a coil from the block before it, not from every contact in the rung', () => {
    const result = transpileLDToST(
      model([
        legacy('r1', 1, [
          contact('a', 'A'),
          { id: 'tmr', type: 'function_block', fbType: 'TON', instance: 'Timer', parameters: { IN: 'CONNECTED', PT: 'T#1s' } },
          contact('b', 'B'),
          { id: 'k', type: 'coil', variable: 'X' },
        ]),
      ]),
    );
    expect(result.success).toBe(true);
    // The coil is driven by Timer.Q AND B: the timer's input is A alone
    expect(result.source).toContain('Timer(IN := _rung1_result, PT := T#1s);');
    expect(result.source).toMatch(/_rung1_result_2 := Timer\.Q AND B;\s+X := _rung1_result_2;/);
    expect(assemble(compileST(result.source)).bytecode.length).toBeGreaterThan(0);
  });

  it('follows nested branches and coils on parallel rows', () => {
    const cell = (id: string | null, variable: string | null, row: number, col: number, wire: boolean, type = 'contact_no') => ({
      element: id ? { id, type, variable, row, col } : null,
      hasWire: wire,
    });
    const rung = {
      id: 'r1',
      number: 1,
      gridConfig: { rows: 3, cols: 5, cellWidth: 80, cellHeight: 60 },
      grid: [
        [
          cell('a', 'A', 0, 0, true),
          cell('b', 'B', 0, 1, true),
          cell('c', 'C', 0, 2, true),
          cell(null, null, 0, 3, true),
          cell('x', 'X', 0, 4, true, 'coil'),
        ],
        [
          cell(null, null, 1, 0, false),
          cell('b2', 'B', 1, 1, true, 'contact_nc'),
          cell(null, null, 1, 2, true),
          cell(null, null, 1, 3, false),
          cell(null, null, 1, 4, false),
        ],
        [
          cell(null, null, 2, 0, false),
          cell(null, null, 2, 1, false),
          cell('c2', 'C', 2, 2, true, 'contact_nc'),
          cell(null, null, 2, 3, false),
          cell(null, null, 2, 4, false),
        ],
      ],
      branches: [
        { id: 'outer', startCol: 1, endCol: 2, rows: [0, 1, 2] },
        { id: 'inner', startCol: 2, endCol: 2, rows: [0, 2], parentBranchId: 'outer' },
      ],
    };
    const result = transpileLDToST(model([rung]));
    expect(result.success).toBe(true);
    // A AND ((B AND (C OR NOT C)) OR NOT B): the inner pair joins before the outer one
    expect(result.source).toContain('A AND ((B AND (C OR NOT C)) OR NOT B)');
  });

  it('rejects branches that nest without saying so, or that do not fit their parent', () => {
    const row = (...cells: Array<[string | null, boolean]>) =>
      cells.map(([id, wire], col) => ({ element: id ? { id, type: 'contact_no', variable: 'A', row: 0, col } : null, hasWire: wire }));
    const base = {
      id: 'r1',
      number: 1,
      gridConfig: { rows: 2, cols: 3, cellWidth: 80, cellHeight: 60 },
      grid: [
        row(['a', true], [null, true], ['b', true]),
        [
          { element: null, hasWire: false },
          { element: { id: 'p', type: 'contact_no', variable: 'B', row: 1, col: 1 }, hasWire: true },
          { element: null, hasWire: true },
        ],
      ],
    };
    const ok = { ...base, branches: [{ id: 'one', startCol: 1, endCol: 2, rows: [0, 1] }] };
    expect(transpileLDToST(model([ok])).success).toBe(true);
    const crossing = {
      ...base,
      branches: [
        { id: 'one', startCol: 1, endCol: 2, rows: [0, 1] },
        { id: 'two', startCol: 0, endCol: 1, rows: [0, 1] },
      ],
    };
    expect(rejected(model([crossing])).join('\n')).toContain("overlapping branches 'one' and 'two'");
    const escaping = {
      ...base,
      branches: [
        { id: 'one', startCol: 1, endCol: 1, rows: [0, 1] },
        { id: 'two', startCol: 1, endCol: 2, rows: [0, 1], parentBranchId: 'one' },
      ],
    };
    expect(rejected(model([escaping])).join('\n')).toContain("branch 'two' does not fit inside its parent 'one'");
  });

  it('rejects an element that no power reaches, naming it', () => {
    const rung = {
      id: 'r1',
      number: 1,
      gridConfig: { rows: 2, cols: 3, cellWidth: 80, cellHeight: 60 },
      grid: [
        [
          { element: { id: 'a', type: 'contact_no', variable: 'A', row: 0, col: 0 }, hasWire: true },
          { element: { id: 'c', type: 'contact_no', variable: 'C', row: 0, col: 1 }, hasWire: true },
          { element: { id: 'x', type: 'coil', variable: 'X', row: 0, col: 2 }, hasWire: true },
        ],
        [
          { element: null, hasWire: false },
          { element: { id: 'late', type: 'coil', variable: 'Y', row: 1, col: 1 }, hasWire: true },
          { element: null, hasWire: false },
        ],
      ],
      branches: [{ id: 'ghost', startCol: 1, endCol: 1, rows: [1, 0] }],
    };
    const errors = rejected(model([rung]));
    expect(errors.join('\n')).toContain('Rung 1, row 2, column 2: a branch starts here, where no wire brings power');
  });

  it('names the element and rung of one it does not know', () => {
    const errors = rejected(
      model([legacy('r1', 1, [contact('a', 'A'), { id: 'mystery', type: 'one_shot_rising' }, { id: 'k', type: 'coil', variable: 'X' }])]),
    );
    expect(errors).toEqual([expect.stringContaining("element 'mystery' in rung 1")]);
  });

  it('keeps edge contacts and edge coils in R_TRIG and F_TRIG instances that compile', () => {
    const result = transpileLDToST(
      model([
        legacy('r1', 1, [contact('up', 'A', 'contact_p'), contact('down', 'B', 'contact_n'), { id: 'k', type: 'coil_p', variable: 'X' }]),
        legacy('r2', 2, [contact('c', 'C'), { id: 'k2', type: 'coil_n', variable: 'Y' }]),
      ]),
    );
    expect(result.success).toBe(true);
    expect(result.source).toMatch(/_edge_r1_up : R_TRIG;/);
    expect(result.source).toMatch(/_edge_r1_down : F_TRIG;/);
    expect(result.source).toMatch(/_edge_r2_k2 : F_TRIG;/);
    expect(assemble(compileST(result.source)).bytecode.length).toBeGreaterThan(0);
  });

  it('needs the address of a Modbus helper instead of using 1', () => {
    const helper = (parameters: Record<string, string>) =>
      model([legacy('r1', 1, [{ id: 'mb', type: 'function_block', fbType: 'MB_COIL', instance: 'Mb', parameters }])], {
        outputs: [{ name: 'X', type: 'BOOL' }],
      });
    expect(rejected(helper({ IN: 'X' }))).toEqual([expect.stringContaining("Function block 'mb' requires parameters.ADDR")]);
    const ok = transpileLDToST(helper({ IN: 'X', ADDR: '7' }));
    expect(ok.success).toBe(true);
    expect(ok.source).toContain('MODBUS_COIL(X, 7);');
  });

  it('refuses a variable that would collide with the state the transpiler generates', () => {
    for (const name of ['_rung1_result_2', '_edge_r1_up']) {
      const errors = rejected(
        model([legacy('r1', 1, [contact('a', 'A'), { id: 'k', type: 'coil', variable: 'X' }])], { local: [{ name, type: 'BOOL' }] }),
      );
      expect(errors.join('\n')).toContain('collides with generated rung state');
    }
  });
});

// =============================================================================
// Integration Tests
// =============================================================================

import { compileST, assemble } from '../compiler';

describe('Transpiler Integration', () => {
  it('should generate compilable ST from blinky.fbd.json example', () => {
    // Load the example file
    const blinkyFBD: FBDModel = {
      name: 'Blinky',
      variables: {
        local: [{ name: 'LedState', type: 'BOOL', initialValue: false }],
        outputs: [{ name: 'LED_Output', type: 'BOOL', address: '%Q0.0' }],
      },
      blocks: [
        {
          id: 'const_true',
          type: 'constant',
          dataType: 'BOOL',
          value: true,
          position: { x: 50, y: 50 },
          outputs: [{ name: 'OUT', type: 'BOOL' }],
        },
        {
          id: 'const_500ms',
          type: 'constant',
          dataType: 'TIME',
          value: 'T#500ms',
          position: { x: 50, y: 120 },
          outputs: [{ name: 'OUT', type: 'TIME' }],
        },
        {
          id: 'ton_timer',
          type: 'TON',
          instanceName: 'BlinkTimer',
          position: { x: 200, y: 50 },
          inputs: [
            { name: 'IN', type: 'BOOL' },
            { name: 'PT', type: 'TIME' },
          ],
          outputs: [
            { name: 'Q', type: 'BOOL' },
            { name: 'ET', type: 'TIME' },
          ],
        },
      ],
      connections: [
        { id: 'conn_1', from: { block: 'const_true', port: 'OUT' }, to: { block: 'ton_timer', port: 'IN' } },
        { id: 'conn_2', from: { block: 'const_500ms', port: 'OUT' }, to: { block: 'ton_timer', port: 'PT' } },
      ],
    };

    const result = transpileFBDToST(blinkyFBD);

    expect(result.success).toBe(true);
    expect(result.source).toContain('PROGRAM Blinky');
    expect(result.source).toContain('BlinkTimer : TON;');
    expect(result.source).toContain('BlinkTimer(IN := TRUE, PT := T#500ms);');
    expect(result.source).toContain('END_PROGRAM');
  });
});

// =============================================================================
// End-to-End Compilation Tests
// =============================================================================

describe('FBD → ST → Assembly → Bytecode Pipeline', () => {
  it('should compile simple FBD with logic gates to bytecode', () => {
    // Simple AND gate: A AND B -> Result
    const model: FBDModel = {
      name: 'LogicGateTest',
      variables: {
        local: [
          { name: 'InputA', type: 'BOOL', initialValue: true },
          { name: 'InputB', type: 'BOOL', initialValue: true },
          { name: 'Result', type: 'BOOL', initialValue: false },
        ],
        outputs: [],
      },
      blocks: [
        { id: 'inA', type: 'input', variableName: 'InputA', position: { x: 50, y: 50 }, outputs: [{ name: 'OUT', type: 'BOOL' }] },
        { id: 'inB', type: 'input', variableName: 'InputB', position: { x: 50, y: 100 }, outputs: [{ name: 'OUT', type: 'BOOL' }] },
        {
          id: 'and1',
          type: 'AND',
          position: { x: 150, y: 75 },
          inputs: [
            { name: 'IN1', type: 'BOOL' },
            { name: 'IN2', type: 'BOOL' },
          ],
          outputs: [{ name: 'OUT', type: 'BOOL' }],
        },
        { id: 'outR', type: 'output', variableName: 'Result', position: { x: 250, y: 75 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
      ],
      connections: [
        { id: 'c1', from: { block: 'inA', port: 'OUT' }, to: { block: 'and1', port: 'IN1' } },
        { id: 'c2', from: { block: 'inB', port: 'OUT' }, to: { block: 'and1', port: 'IN2' } },
        { id: 'c3', from: { block: 'and1', port: 'OUT' }, to: { block: 'outR', port: 'IN' } },
      ],
    };

    // Step 1: Transpile FBD to ST
    const transpileResult = transpileFBDToST(model);
    expect(transpileResult.success).toBe(true);
    expect(transpileResult.source).toContain('PROGRAM LogicGateTest');

    // Step 2: Compile ST to assembly
    const assembly = compileST(transpileResult.source);
    expect(assembly).toContain('_start:');
    expect(assembly).toContain('AND');

    // Step 3: Assemble to bytecode
    const bytecodeResult = assemble(assembly);
    expect(bytecodeResult.bytecode.length).toBeGreaterThan(0);
    expect(bytecodeResult.codeSize).toBeGreaterThan(0);
  });

  it('should compile FBD with TON timer to bytecode', () => {
    const model: FBDModel = {
      name: 'TimerProgram',
      variables: {
        local: [
          { name: 'Enabled', type: 'BOOL', initialValue: true },
          { name: 'Delay', type: 'TIME', initialValue: 'T#1s' },
          { name: 'Done', type: 'BOOL', initialValue: false },
        ],
        outputs: [],
      },
      blocks: [
        { id: 'en', type: 'input', variableName: 'Enabled', position: { x: 50, y: 50 }, outputs: [{ name: 'OUT', type: 'BOOL' }] },
        { id: 'pt', type: 'input', variableName: 'Delay', position: { x: 50, y: 100 }, outputs: [{ name: 'OUT', type: 'TIME' }] },
        {
          id: 'timer',
          type: 'TON',
          instanceName: 'MyTimer',
          position: { x: 150, y: 75 },
          inputs: [
            { name: 'IN', type: 'BOOL' },
            { name: 'PT', type: 'TIME' },
          ],
          outputs: [
            { name: 'Q', type: 'BOOL' },
            { name: 'ET', type: 'TIME' },
          ],
        },
        { id: 'out', type: 'output', variableName: 'Done', position: { x: 250, y: 75 }, inputs: [{ name: 'IN', type: 'BOOL' }] },
      ],
      connections: [
        { id: 'c1', from: { block: 'en', port: 'OUT' }, to: { block: 'timer', port: 'IN' } },
        { id: 'c2', from: { block: 'pt', port: 'OUT' }, to: { block: 'timer', port: 'PT' } },
        { id: 'c3', from: { block: 'timer', port: 'Q' }, to: { block: 'out', port: 'IN' } },
      ],
    };

    // Step 1: Transpile
    const transpileResult = transpileFBDToST(model);
    expect(transpileResult.success).toBe(true);
    expect(transpileResult.source).toContain('MyTimer : TON;');
    expect(transpileResult.source).toContain('MyTimer(');

    // Step 2: Compile
    const assembly = compileST(transpileResult.source);
    expect(assembly).toContain('TON Timer Logic');

    // Step 3: Assemble
    const bytecodeResult = assemble(assembly);
    expect(bytecodeResult.bytecode.length).toBeGreaterThan(0);
  });

  it('should compile FBD with math operators to bytecode', () => {
    const model: FBDModel = {
      name: 'MathProgram',
      variables: {
        local: [
          { name: 'A', type: 'INT', initialValue: 10 },
          { name: 'B', type: 'INT', initialValue: 5 },
          { name: 'Sum', type: 'INT', initialValue: 0 },
        ],
        outputs: [],
      },
      blocks: [
        { id: 'inA', type: 'input', variableName: 'A', position: { x: 50, y: 50 }, outputs: [{ name: 'OUT', type: 'INT' }] },
        { id: 'inB', type: 'input', variableName: 'B', position: { x: 50, y: 100 }, outputs: [{ name: 'OUT', type: 'INT' }] },
        {
          id: 'add',
          type: 'ADD',
          position: { x: 150, y: 75 },
          inputs: [
            { name: 'IN1', type: 'INT' },
            { name: 'IN2', type: 'INT' },
          ],
          outputs: [{ name: 'OUT', type: 'INT' }],
        },
        { id: 'out', type: 'output', variableName: 'Sum', position: { x: 250, y: 75 }, inputs: [{ name: 'IN', type: 'INT' }] },
      ],
      connections: [
        { id: 'c1', from: { block: 'inA', port: 'OUT' }, to: { block: 'add', port: 'IN1' } },
        { id: 'c2', from: { block: 'inB', port: 'OUT' }, to: { block: 'add', port: 'IN2' } },
        { id: 'c3', from: { block: 'add', port: 'OUT' }, to: { block: 'out', port: 'IN' } },
      ],
    };

    // Full pipeline
    const transpileResult = transpileFBDToST(model);
    expect(transpileResult.success).toBe(true);

    const assembly = compileST(transpileResult.source);
    expect(assembly).toContain('ADD');

    const bytecodeResult = assemble(assembly);
    expect(bytecodeResult.bytecode.length).toBeGreaterThan(0);
  });
});

describe('LD → ST → Assembly → Bytecode Pipeline', () => {
  it('should compile simple LD rung with NO contact to bytecode', () => {
    const model: LDModel = {
      name: 'SimpleLadder',
      variables: {
        local: [
          { name: 'Start', type: 'BOOL', initialValue: false },
          { name: 'Motor', type: 'BOOL', initialValue: false },
        ],
        outputs: [],
      },
      rungs: [
        {
          id: 'rung1',
          number: 1,
          comment: 'Start button controls motor',
          elements: [
            { id: 'c1', type: 'contact_no', variable: 'Start', position: { x: 50, y: 0 } },
            { id: 'o1', type: 'coil', variable: 'Motor', position: { x: 200, y: 0 } },
          ],
          connections: [],
        },
      ],
    };

    // Full pipeline
    const transpileResult = transpileLDToST(model);
    expect(transpileResult.success).toBe(true);
    expect(transpileResult.source).toContain('Motor := _rung1_result;');

    const assembly = compileST(transpileResult.source);
    expect(assembly).toContain('_start:');

    const bytecodeResult = assemble(assembly);
    expect(bytecodeResult.bytecode.length).toBeGreaterThan(0);
  });

  it('should compile LD with multiple rungs to bytecode', () => {
    const model: LDModel = {
      name: 'MultiRungLadder',
      variables: {
        local: [
          { name: 'Input1', type: 'BOOL', initialValue: false },
          { name: 'Input2', type: 'BOOL', initialValue: false },
          { name: 'Output1', type: 'BOOL', initialValue: false },
          { name: 'Output2', type: 'BOOL', initialValue: false },
        ],
        outputs: [],
      },
      rungs: [
        {
          id: 'rung1',
          number: 1,
          elements: [
            { id: 'c1', type: 'contact_no', variable: 'Input1', position: { x: 50, y: 0 } },
            { id: 'o1', type: 'coil', variable: 'Output1', position: { x: 200, y: 0 } },
          ],
          connections: [],
        },
        {
          id: 'rung2',
          number: 2,
          elements: [
            { id: 'c2', type: 'contact_nc', variable: 'Input2', position: { x: 50, y: 0 } },
            { id: 'o2', type: 'coil_negated', variable: 'Output2', position: { x: 200, y: 0 } },
          ],
          connections: [],
        },
      ],
    };

    // Full pipeline
    const transpileResult = transpileLDToST(model);
    expect(transpileResult.success).toBe(true);

    const assembly = compileST(transpileResult.source);
    expect(assembly).toContain('STORE8');

    const bytecodeResult = assemble(assembly);
    expect(bytecodeResult.bytecode.length).toBeGreaterThan(0);
    expect(bytecodeResult.codeSize).toBeGreaterThan(10); // Should have substantial code
  });
});

// =============================================================================
// SFC Transpiler Tests
// =============================================================================

import { transpileSFCToST } from './sfcToST';
import type { SFCModel } from '../models/sfc';

describe('SFC to ST Transpiler', () => {
  describe('Basic Structure', () => {
    it('should generate PROGRAM header and END_PROGRAM', () => {
      const model: SFCModel = {
        name: 'TestSFC',
        steps: [{ id: 'step1', name: 'Init', isInitial: true, position: { x: 100, y: 100 } }],
        transitions: [],
      };

      const result = transpileSFCToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('PROGRAM TestSFC');
      expect(result.source).toContain('END_PROGRAM');
    });

    it('should generate step active flags', () => {
      const model: SFCModel = {
        name: 'StepTest',
        steps: [
          { id: 'step_init', name: 'Init', isInitial: true, position: { x: 100, y: 100 } },
          { id: 'step_run', name: 'Running', isInitial: false, position: { x: 100, y: 200 } },
        ],
        transitions: [],
      };

      const result = transpileSFCToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('X_step_init : BOOL := TRUE');
      expect(result.source).toContain('X_step_run : BOOL := FALSE');
    });

    it('should generate step timers', () => {
      const model: SFCModel = {
        name: 'TimerTest',
        steps: [{ id: 'step1', name: 'Step1', isInitial: true, position: { x: 100, y: 100 } }],
        transitions: [],
      };

      const result = transpileSFCToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('T_step1 : TON');
      expect(result.source).toContain('T_step1(IN := X_step1');
    });
  });

  describe('Transitions', () => {
    it('should generate transition logic', () => {
      const model: SFCModel = {
        name: 'TransitionTest',
        steps: [
          { id: 'step1', name: 'Step1', isInitial: true, position: { x: 100, y: 100 } },
          { id: 'step2', name: 'Step2', isInitial: false, position: { x: 100, y: 200 } },
        ],
        transitions: [{ id: 't1', fromStep: 'step1', toStep: 'step2', condition: 'TRUE' }],
      };

      const result = transpileSFCToST(model);

      expect(result.success).toBe(true);
      // The transition is evaluated into a flag first and applied after: the step is left, the next entered
      expect(result.source).toContain('_C_t1 := (TRUE);');
      expect(result.source).toContain('_F_t1 := X_step1 AND _C_t1;');
      expect(result.source).toContain('IF _F_t1 THEN X_step1 := FALSE; END_IF;');
      expect(result.source).toContain('IF _F_t1 THEN X_step2 := TRUE; END_IF;');
      expect(assemble(compileST(result.source)).bytecode.length).toBeGreaterThan(0);
    });
  });

  describe('Actions', () => {
    it('should generate action execution code', () => {
      const model: SFCModel = {
        name: 'ActionTest',
        steps: [
          {
            id: 'step1',
            name: 'Step1',
            isInitial: true,
            position: { x: 100, y: 100 },
            actions: [{ qualifier: 'N', actionName: 'TurnOnLED' }],
          },
        ],
        transitions: [],
        actions: [{ id: 'TurnOnLED', name: 'TurnOnLED', type: 'ST', body: 'LED := TRUE;' }],
      };

      const result = transpileSFCToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('IF X_step1 THEN');
      expect(result.source).toContain('LED := TRUE;');
    });
  });

  describe('Semantic preflight', () => {
    const validModel = (): SFCModel => ({
      name: 'Preflight',
      steps: [
        { id: 'idle', name: 'Idle', isInitial: true, position: { x: 0, y: 0 }, actions: [{ qualifier: 'N', actionName: 'SetOutput' }] },
        { id: 'run', name: 'Run', isInitial: false, position: { x: 0, y: 100 } },
      ],
      transitions: [{ id: 'start', fromStep: 'idle', toStep: 'run', condition: 'TRUE' }],
      actions: [{ id: 'set_output', name: 'SetOutput', type: 'ST', body: 'Output := TRUE;' }],
    });

    const expectRejected = (model: SFCModel, message: string) => {
      const result = transpileSFCToST(model);
      expect(result.success).toBe(false);
      expect(result.source).toBe('');
      expect(result.errors).toEqual(expect.arrayContaining([expect.stringContaining(message)]));
    };

    it('accepts the implemented qualifiers and ST actions', () => {
      expect(transpileSFCToST(validModel()).success).toBe(true);
    });

    it('returns structured failures for malformed direct input', () => {
      expectRejected(null as never, 'SFC model must be an object');
      expectRejected({ name: 'Malformed', steps: [], transitions: [] } as SFCModel, 'The chart has no initial step');

      const invalidInitial = validModel();
      invalidInitial.steps[0].isInitial = 'false' as never;
      expectRejected(invalidInitial, 'isInitial must be a boolean');
    });

    it('rejects duplicate or empty semantic identifiers and duplicate step names', () => {
      const duplicateStep = validModel();
      duplicateStep.steps[1].id = 'idle';
      expectRejected(duplicateStep, 'Duplicate step id');

      const emptyStep = validModel();
      emptyStep.steps[1].id = '';
      expectRejected(emptyStep, 'Step id must be non-empty');

      const emptyTransition = validModel();
      emptyTransition.transitions[0].id = '';
      expectRejected(emptyTransition, 'Transition id must be non-empty');

      const duplicateTransition = validModel();
      duplicateTransition.transitions.push({ ...duplicateTransition.transitions[0] });
      expectRejected(duplicateTransition, 'Duplicate transition id');

      const duplicateAction = validModel();
      duplicateAction.actions!.push({ id: 'set_output', name: 'Another', type: 'ST', body: 'Output := FALSE;' });
      expectRejected(duplicateAction, 'Duplicate action id');

      const emptyAction = validModel();
      emptyAction.actions![0].id = '';
      expectRejected(emptyAction, 'Action id must be non-empty');

      const duplicateName = validModel();
      duplicateName.steps[1].name = 'Idle';
      expectRejected(duplicateName, "Two steps are called 'Idle'");
    });

    it('rejects transitions that cannot be compiled', () => {
      const missingStep = validModel();
      missingStep.transitions[0].toStep = 'missing';
      expectRejected(missingStep, 'unknown step');

      const emptyCondition = validModel();
      emptyCondition.transitions[0].condition = '  ';
      expectRejected(emptyCondition, 'condition must be non-empty');
    });

    it('rejects unresolved or ambiguous action references', () => {
      const missingAction = validModel();
      missingAction.steps[0].actions![0].actionName = 'missing';
      expectRejected(missingAction, 'does not resolve');

      const ambiguousAction = validModel();
      ambiguousAction.actions!.push({ id: 'another', name: 'set_output', type: 'ST', body: 'Output := FALSE;' });
      ambiguousAction.steps[0].actions![0].actionName = 'set_output';
      expectRejected(ambiguousAction, 'resolves to multiple actions');
    });

    it('rejects unsupported action types and qualifiers', () => {
      const unsupportedType = validModel();
      unsupportedType.actions![0].type = 'LD';
      expectRejected(unsupportedType, 'only ST actions are supported');

      const emptyBody = validModel();
      emptyBody.actions![0].body = ' ';
      expectRejected(emptyBody, 'body must be a non-empty string');

      const unsupportedQualifier = validModel();
      unsupportedQualifier.steps[0].actions![0].qualifier = 'SD';
      expectRejected(unsupportedQualifier, "Step 'idle' action qualifier 'SD' is not supported");
    });

    it('rejects code and comment interpolation while accepting nested ST and inputs', () => {
      const nested = validModel();
      nested.variables = {
        local: [
          { name: 'Label', type: 'STRING', initialValue: "O'Brien" },
          { name: 'Latch', type: 'BOOL', initialValue: false, address: '%M200.0' },
        ],
        inputs: [{ name: 'Start', type: 'BOOL', address: '%I0.0', initialValue: false }],
        outputs: [{ name: 'Output', type: 'BOOL', address: '%Q0.0', initialValue: true }],
      };
      nested.actions![0].body = 'IF Start THEN\n  IF TRUE THEN Output := TRUE; END_IF;\nEND_IF;';
      const valid = transpileSFCToST(nested);
      expect(valid.success).toBe(true);
      expect(valid.source).toContain('VAR_INPUT');
      expect(valid.source).toContain("Label : STRING := 'O''Brien'");
      expect(valid.source).toContain('Latch AT %M200.0 : BOOL := FALSE');
      expect(valid.source).toContain('Start AT %I0.0 : BOOL := FALSE');
      expect(valid.source).toContain('Output AT %Q0.0 : BOOL := TRUE');
      expect(assemble(compileST(valid.source)).bytecode.length).toBeGreaterThan(0);

      const bodyEscape = validModel();
      bodyEscape.actions![0].body = 'END_IF; Output := FALSE; IF TRUE THEN';
      expectRejected(bodyEscape, 'unmatched END_IF');

      const bodyCommentEscape = validModel();
      bodyCommentEscape.actions![0].body = '(* never closes';
      expectRejected(bodyCommentEscape, 'block-comment delimiters');

      const commentEscape = validModel();
      commentEscape.steps[0].comment = '*) END_PROGRAM';
      expectRejected(commentEscape, 'block-comment delimiters');

      const conditionEscape = validModel();
      conditionEscape.transitions[0].condition = 'TRUE); Output := FALSE; IF TRUE THEN';
      expectRejected(conditionEscape, 'single expression');

      const conditionComment = validModel();
      conditionComment.transitions[0].condition = 'TRUE (*';
      expectRejected(conditionComment, 'condition may not contain comments');

      const variableCommentEscape = validModel();
      variableCommentEscape.variables = { local: [{ name: 'Safe', type: 'BOOL', comment: '*) END_VAR' }], outputs: [] };
      expectRejected(variableCommentEscape, 'Variable Safe comment may not contain ST block-comment delimiters');
    });

    it('keeps .T substitutions at identifier boundaries and rejects unsafe identifiers', () => {
      const boundary = validModel();
      boundary.steps[0].id = 'good';
      boundary.steps[0].name = 'good';
      boundary.transitions[0].fromStep = 'good';
      boundary.transitions[0].condition = 'Xgood.T >= T#1s';
      const result = transpileSFCToST(boundary);
      expect(result.success).toBe(true);
      expect(result.source).toContain('_C_start := (Xgood.T >= T#1s);');
      expect(result.source).not.toContain('XT_good.ET');

      const unsafe = validModel();
      unsafe.steps[0].id = 'good.*';
      expectRejected(unsafe, 'IEC identifier');

      const caseCollision = validModel();
      caseCollision.steps[1].id = 'IDLE';
      expectRejected(caseCollision, 'Duplicate step id');

      const aliasCollision = validModel();
      aliasCollision.steps[1].name = 'Idle';
      expectRejected(aliasCollision, 'ambiguous');

      const keyword = validModel();
      keyword.name = 'PROGRAM';
      expectRejected(keyword, 'IEC keyword');
    });

    it('rejects malformed variable declarations', () => {
      const invalid = validModel();
      invalid.variables = { local: [], outputs: [] };
      (invalid.variables as { outputs: unknown }).outputs = 'not-an-array';
      expectRejected(invalid, 'Variables outputs must be an array');

      const invalidAddress = validModel();
      invalidAddress.variables = { local: [], outputs: [{ name: 'Output', type: 'BOOL', address: 'not-an-address' }] };
      expectRejected(invalidAddress, 'Invalid I/O address');

      const invalidTime = validModel();
      invalidTime.variables = { local: [{ name: 'Delay', type: 'TIME', initialValue: 'tomorrow' }], outputs: [] };
      expectRejected(invalidTime, 'Invalid time literal');

      const caseDuplicate = validModel();
      caseDuplicate.variables = { local: [{ name: 'Pump', type: 'BOOL' }], outputs: [{ name: 'pump', type: 'BOOL' }] };
      expectRejected(caseDuplicate, 'Duplicate variable name');

      const generatedCollision = validModel();
      generatedCollision.variables = { local: [{ name: 'x_idle', type: 'BOOL' }], outputs: [] };
      expectRejected(generatedCollision, 'collides with generated step state');

      const timedN = validModel();
      timedN.steps[0].actions![0].time = 'T#1s';
      expectRejected(timedN, 'does not support time');
    });
  });

  describe('Complete Blinky SFC', () => {
    it('should transpile blinky SFC model', () => {
      const model: SFCModel = {
        name: 'Blinky',
        variables: {
          local: [{ name: 'LedState', type: 'BOOL', initialValue: false }],
          outputs: [{ name: 'LED_Output', type: 'BOOL', address: '%Q0.0' }],
        },
        steps: [
          {
            id: 'step_init',
            name: 'Init',
            isInitial: true,
            position: { x: 200, y: 50 },
            actions: [{ qualifier: 'N', actionName: 'LED_OFF' }],
          },
          {
            id: 'step_led_on',
            name: 'LED_ON',
            isInitial: false,
            position: { x: 200, y: 200 },
            actions: [{ qualifier: 'N', actionName: 'SET_LED_ON' }],
          },
          {
            id: 'step_led_off',
            name: 'LED_OFF',
            isInitial: false,
            position: { x: 200, y: 350 },
            actions: [{ qualifier: 'N', actionName: 'SET_LED_OFF' }],
          },
        ],
        transitions: [
          { id: 't1', fromStep: 'step_init', toStep: 'step_led_on', condition: 'TRUE' },
          { id: 't2', fromStep: 'step_led_on', toStep: 'step_led_off', condition: 'step_led_on.T >= T#500ms' },
          { id: 't3', fromStep: 'step_led_off', toStep: 'step_led_on', condition: 'step_led_off.T >= T#500ms' },
        ],
        actions: [
          { id: 'LED_OFF', name: 'LED_OFF', type: 'ST', body: 'LedState := FALSE;\nLED_Output := FALSE;' },
          { id: 'SET_LED_ON', name: 'SET_LED_ON', type: 'ST', body: 'LedState := TRUE;\nLED_Output := TRUE;' },
          { id: 'SET_LED_OFF', name: 'SET_LED_OFF', type: 'ST', body: 'LedState := FALSE;\nLED_Output := FALSE;' },
        ],
      };

      const result = transpileSFCToST(model);

      expect(result.success).toBe(true);
      expect(result.source).toContain('PROGRAM Blinky');
      expect(result.source).toContain('X_step_init : BOOL := TRUE');
      expect(result.source).toContain('LedState : BOOL := FALSE');
      expect(result.source).toContain('LED_Output AT %Q0.0 : BOOL');
      // Check timer condition is transformed
      expect(result.source).toContain('T_step_led_on.ET >= T#500ms');
    });
  });
});
