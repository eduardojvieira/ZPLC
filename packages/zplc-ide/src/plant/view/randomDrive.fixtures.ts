import type { PlantCore } from '../contracts';
import { stream } from './hall';

/** Commands at random, kept for a second: what a program may do, right or wrong. */
export function randomDrive(core: PlantCore, seed: number): () => void {
  const random = stream(seed);
  const commands = core.signals.filter((signal) => signal.direction === 'command');
  return () =>
    core.apply(
      Object.fromEntries(
        commands.map(({ name, type, range }) => {
          const share = random();
          if (type === 'BOOL') return [name, share < 0.5];
          const value = (range?.min ?? 0) + share * ((range?.max ?? 1) - (range?.min ?? 0));
          return [name, type === 'INT' ? Math.round(value) : value];
        }),
      ),
    );
}
