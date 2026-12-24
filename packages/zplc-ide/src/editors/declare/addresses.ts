/**
 * What the build takes without a word and a person hardly means (LNG-031): two variables that write the same output, and an address of
 * another size than the type. The table says it and refuses nothing.
 */

import { parseIOAddress } from '@zplc/compiler';
import { DECLARATION_SECTIONS, type Declaration, type DeclarationPlace, type DeclarationSection } from '../../models/declarations';

export type AddressWarning = { place: DeclarationPlace; name: string; address: string } & (
  { kind: 'shared'; other: string } | { kind: 'size'; type: string; bits: number; own: number }
);

const BITS = { X: 1, B: 8, W: 16, D: 32 } as const;
/** The bits of the elementary types that have an address of their own size. */
const OWN: Readonly<Record<string, number>> = {
  BOOL: 1,
  ...Object.fromEntries(['BYTE', 'SINT', 'USINT'].map((type) => [type, 8])),
  ...Object.fromEntries(['WORD', 'INT', 'UINT'].map((type) => [type, 16])),
  ...Object.fromEntries(['DWORD', 'DINT', 'UDINT', 'REAL', 'TIME'].map((type) => [type, 32])),
};

export function addressWarnings(sections: Partial<Record<DeclarationSection, readonly Declaration[]>>): AddressWarning[] {
  const warnings: AddressWarning[] = [];
  const written: Array<{ name: string; from: number; to: number }> = [];
  for (const section of DECLARATION_SECTIONS)
    (sections[section] ?? []).forEach(({ name, type, address }, index) => {
      if (!address) return;
      let parsed: ReturnType<typeof parseIOAddress>;
      try {
        parsed = parseIOAddress(address);
      } catch {
        return; // the build refuses it, and the cell says so
      }
      const place = { section, index };
      const own = OWN[type.trim().toUpperCase()];
      const bits = parsed.size === null ? own : BITS[parsed.size];
      if (bits === undefined) return;
      if (own !== undefined && own !== bits) warnings.push({ kind: 'size', place, name, type, address, bits, own });
      if (parsed.type !== 'Q') return;
      const from = parsed.byteOffset * 8 + parsed.bitOffset;
      const other = written.find((each) => from < each.to && each.from < from + bits);
      if (other) warnings.push({ kind: 'shared', place, name, other: other.name, address });
      written.push({ name, from, to: from + bits });
    });
  return warnings;
}
