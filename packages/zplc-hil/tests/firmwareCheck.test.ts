import { describe, expect, test } from 'bun:test';

import { checkFirmwareIdentity, FirmwareIdentityError } from '../src/firmwareCheck';
import type { DeviceIdentity } from '../src/link';

const BUILD = {
  version: '2.0.1',
  commit: 'a'.repeat(40),
  dirty: false,
  board: 'rpi_pico/rp2040',
  abiMajor: 1,
  abiMinor: 0,
  draftCounter: 6,
  optionsHash: '00000000',
  options: 'none',
};
const identity = (build = BUILD): DeviceIdentity => ({ board: 'rpi_pico', raw: { board: 'rpi_pico' }, build });
const targets = { rpi_pico: 'rpi_pico/rp2040', esp32s3_devkitc: 'esp32s3_devkitc/esp32s3/procpu' };

describe('the firmware of a hardware run is checked against --board and the checkout', () => {
  test('without a checkout the board target and dirty flag are compared and the note says the commit was not', () => {
    const checked = checkFirmwareIdentity(identity(), 'rpi_pico', { commit: null, dirty: null }, targets);
    expect(checked.note).toContain('no git checkout');
    expect(checked.note).toContain('board target rpi_pico/rp2040');
    expect(checked.note).toContain('clean-tree flag');
    expect(checked.note).toContain('commit aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(checked.note).toContain('not compared');
  });

  test('without a build identity, an unknown board, a dirty image or another commit each has a plain sentence', () => {
    const repo = { commit: BUILD.commit, dirty: false };
    expect(() => checkFirmwareIdentity({ ...identity(), build: undefined }, 'rpi_pico', repo, targets)).toThrow(
      /does not report a build identity/,
    );
    expect(() => checkFirmwareIdentity(identity(), 'other_board', repo, targets)).toThrow(/not an ide_id/);
    expect(() => checkFirmwareIdentity(identity({ ...BUILD, dirty: true }), 'rpi_pico', repo, targets)).toThrow(/dirty tree/);
    expect(() => checkFirmwareIdentity(identity({ ...BUILD, commit: 'b'.repeat(40) }), 'rpi_pico', repo, targets)).toThrow(
      FirmwareIdentityError,
    );
  });
});
