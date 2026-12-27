import { describe, expect, it } from 'bun:test';
import { fitLabel, LABEL_LINE, MAX_LABEL, wrapLabel } from './ldLabels';

describe('SU-38 the name of a variable is read whole, on two lines when one is short', () => {
  it('keeps a name of the width of the cell on one line', () => {
    expect(wrapLabel('StartButton')).toEqual(['StartButton']);
    expect(wrapLabel('OffTimer.Q')).toEqual(['OffTimer.Q']);
  });

  it('breaks a longer one where a word of it ends, and in the middle of a word only when no other place fits', () => {
    expect(wrapLabel('MotorStarter')).toEqual(['Motor', 'Starter']);
    expect(wrapLabel('Conveyor_Running')).toEqual(['Conveyor_', 'Running']);
    expect(wrapLabel('FillRequestTimer.Q')).toEqual(['FillRequest', 'Timer.Q']);
    expect(wrapLabel('emergencystopbutton')).toEqual(['emergencyst', 'opbutton']);
  });

  it('loses nothing of a name that two lines hold, and keeps the start and the end of a longer one', () => {
    for (const name of ['StartButton', 'MotorStarter', 'Conveyor_Running', 'A'.repeat(2 * LABEL_LINE)]) {
      const lines = wrapLabel(name);
      expect(lines.join('')).toBe(name);
      expect(lines.length).toBeLessThanOrEqual(2);
      expect(lines.every((line) => line.length <= LABEL_LINE)).toBe(true);
    }
    const [first, last] = wrapLabel('Emergency_Stop_Of_The_Line_12');
    expect(first).toBe('Emergency_S');
    expect(last).toBe('…he_Line_12');
  });
});

describe('UXV-004 F-032 a Ladder label that does not fit its cell', () => {
  it('keeps the start and the end of the name, so two names that differ near the end stay apart', () => {
    for (const [a, b] of [
      ['Valve_Out1A', 'Valve_Out2A'],
      ['FillRequestA', 'FillRequestB'],
    ]) {
      const [left, right] = [fitLabel(a!), fitLabel(b!)];
      expect(left).not.toBe(right);
      expect(left.length).toBe(MAX_LABEL);
      expect(left).toStartWith(a!.slice(0, 5));
      expect(left).toEndWith(a!.slice(-4));
      expect(left).toContain('…');
    }
    expect(fitLabel('Valve_Out1A')).toBe('Valve…ut1A');
  });

  it('draws a name that fits whole, and honours a smaller room', () => {
    expect(fitLabel('StopOK')).toBe('StopOK');
    expect(fitLabel('Valve_Out1A', 5)).toBe('Va…1A');
  });
});
