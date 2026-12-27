import { describe, expect, it } from 'bun:test';

import { getUploadCommandSet, isPartTaken, isReadyFor } from './uploadProtocol';

describe('COM-029 the answers that count as success of an upload', () => {
  it('are the exact words of the firmware, those of 2.0.0 and 2.0.1 included, with the exact numbers', () => {
    expect(isReadyFor('OK: Ready to receive 136 bytes', 136)).toBe(true);
    expect(isPartTaken('OK: Received 16 bytes (32/136)', 16, 32, 136)).toBe(true);
    expect(isPartTaken("OK: Program loaded (136 bytes); use 'zplc start' to execute", 8, 136, 136)).toBe(true); // with the scheduler
    expect(isPartTaken('OK: Program loaded (136 bytes)', 8, 136, 136)).toBe(true);
  });

  it('are not any other OK', () => {
    expect(isReadyFor('OK: Ready to receive 13 bytes', 136)).toBe(false);
    for (const last of [
      'OK: Received 7 bytes (135/136)',
      'OK: Received 8 bytes (136/136)',
      'OK: Program loaded (1360 bytes)',
      'OK: Program',
    ])
      expect(isPartTaken(last, 8, 136, 136), last).toBe(false);
    for (const part of ['OK: Received 15 bytes (31/136)', 'OK: Received 16 bytes (48/136)', 'OK: Received 16 bytes (32/13', 'OK: accepted'])
      expect(isPartTaken(part, 16, 32, 136), part).toBe(false);
    // 1.5 started the program at the end of an upload, and a deploy leaves it stopped
    expect(isPartTaken('OK: Program loaded and started (136 bytes)', 8, 136, 136)).toBe(false);
  });
});

describe('getUploadCommandSet', () => {
  it('uses scheduler upload commands when the board advertises scheduler support', () => {
    expect(getUploadCommandSet(true)).toEqual({
      load: 'zplc sched load',
      data: 'zplc sched data',
    });
  });

  it('uses legacy upload commands when scheduler support is disabled', () => {
    expect(getUploadCommandSet(false)).toEqual({
      load: 'zplc load',
      data: 'zplc data',
    });
  });
});
