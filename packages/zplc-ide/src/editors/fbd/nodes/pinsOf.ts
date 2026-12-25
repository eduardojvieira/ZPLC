import { getDefaultPorts, type FBDPort } from '../../../models/fbd';

/** The pins of a node: those of the file, or those of the type when the file names none, as the program takes them. */
export function pinsOf(data: unknown): { inputs: FBDPort[]; outputs: FBDPort[] } {
  const { type, inputs, outputs } = data as { type: string; inputs?: FBDPort[]; outputs?: FBDPort[] };
  const usual = getDefaultPorts(type);
  return { inputs: inputs ?? usual.inputs, outputs: outputs ?? usual.outputs };
}

/** Whether a side shows the names of its pins: not when they are the usual IN, OUT, or IN1, IN2... in their order. */
export const namesShown = (pins: readonly FBDPort[]): boolean =>
  !pins.every(({ name }, index) => name === 'IN' || name === 'OUT' || name === `IN${index + 1}`);

/** The width of a block with a symbol in the middle: wider when a side shows names, so that no name reaches the symbol. */
export const widthOf = ({ inputs, outputs }: { inputs: readonly FBDPort[]; outputs: readonly FBDPort[] }): string =>
  namesShown(inputs) || namesShown(outputs) ? 'w-32' : 'w-16';
