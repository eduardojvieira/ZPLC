import { describe, expect, it } from 'bun:test';
import { fitLabel, MAX_LABEL } from './ldLabels';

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
