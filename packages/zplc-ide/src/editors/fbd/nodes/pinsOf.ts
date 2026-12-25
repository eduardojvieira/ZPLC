import { getDefaultPorts, type FBDPort } from '../../../models/fbd';

/** The pins of a node: those of the file, or those of the type when the file names none, as the program takes them. */
export function pinsOf(data: unknown): { inputs: FBDPort[]; outputs: FBDPort[] } {
  const { type, inputs, outputs } = data as { type: string; inputs?: FBDPort[]; outputs?: FBDPort[] };
  const usual = getDefaultPorts(type);
  return { inputs: inputs ?? usual.inputs, outputs: outputs ?? usual.outputs };
}
