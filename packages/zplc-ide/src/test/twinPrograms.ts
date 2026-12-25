/**
 * Pairs of different programs whose compiled files have the same size, from the real compiler. A file that ends with the CRC of its own
 * content has a CRC-32 that says nothing of that content, so these pairs show whether a comparison tells programs apart (FLW-003).
 */
import { compileMultiTaskProject } from '../compiler';

const VARIABLES = 'N : INT; Start : BOOL; Guard : BOOL; Lamp AT %Q0.0 : BOOL;';

const compiled = (body: string, intervalMs: number): Uint8Array =>
  compileMultiTaskProject(
    {
      schemaVersion: 2,
      name: 'Twins',
      version: '1.0.0',
      target: { board: 'rpi_pico' },
      tasks: [{ name: 'Main', trigger: 'cyclic', interval_ms: intervalMs, priority: 1, programs: ['Main.st'] }],
    } as never,
    [
      {
        name: 'Main.st',
        content: `PROGRAM Main\nVAR\n  ${VARIABLES}\nEND_VAR\n${body}\nEND_PROGRAM\n`,
        language: 'ST',
      },
    ],
  ).zplcFile;

export interface Twins {
  name: string;
  onBoard: Uint8Array;
  current: Uint8Array;
}

export const twinPrograms = (): Twins[] => [
  { name: 'AND and OR', onBoard: compiled('Lamp := Start AND Guard;', 10), current: compiled('Lamp := Start OR Guard;', 10) },
  { name: 'N + 1 and N + 2', onBoard: compiled('N := N + 1;', 10), current: compiled('N := N + 2;', 10) },
  { name: 'a task of 10 ms and one of 500 ms', onBoard: compiled('N := N + 1;', 10), current: compiled('N := N + 1;', 500) },
];
