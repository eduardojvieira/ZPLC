/**
 * The pins of a block at one side of its body: the ones the file gives it, whatever their number, name or order, because those are the
 * ones the program reads (LNG-002). A block whose pins are the usual IN, IN1, IN2... shows no names; any other name is written beside
 * its pin, so that the K of a MUX or a pin of an old file is told apart.
 */

import { Handle, Position } from '@xyflow/react';
import type { FBDPort } from '../../../models/fbd';

const namesNothing = (name: string, index: number): boolean => name === 'IN' || name === 'OUT' || name === `IN${index + 1}`;

/** `top` is where a pin is, from its place in the list; without it the pins are spread evenly over the side. */
export function Pins({
  side,
  pins,
  top,
}: {
  side: 'input' | 'output';
  pins: readonly FBDPort[];
  top?: (index: number) => number | string;
}) {
  const input = side === 'input';
  const named = !pins.every(({ name }, index) => namesNothing(name, index));
  return pins.map(({ name }, index) => {
    const place = { top: top?.(index) ?? `${((index + 1) * 100) / (pins.length + 1)}%` };
    return (
      <span key={name}>
        <Handle
          type={input ? 'target' : 'source'}
          position={input ? Position.Left : Position.Right}
          id={name}
          className={
            `!w-3 !h-3 ${input ? '!rounded-[2px]' : '!rounded-full'} !bg-[var(--visual-wire)] !border-2 ` +
            '!border-[var(--color-surface-300)]'
          }
          style={place}
        />
        {named && (
          <span
            className={
              `absolute ${input ? 'left-2 text-left' : 'right-2 text-right'} max-w-[40px] -translate-y-1/2 truncate font-mono ` +
              'text-[length:var(--font-size-caption)] leading-none text-[var(--text-secondary)]'
            }
            style={place}
          >
            {name}
          </span>
        )}
      </span>
    );
  });
}
