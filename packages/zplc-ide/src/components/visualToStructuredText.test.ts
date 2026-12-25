/** "To ST" of the Build menu says to a person what the translation found, in the language of the interface and without the file format. */
import { afterEach, describe, expect, it } from 'bun:test';
import { useAppSettings } from '../store/useAppSettings';
import { coil, contact, rungsFile, variable } from '../transpiler/ldFunctionFixture';
import { generateStructuredText } from './visualToStructuredText';

afterEach(() => useAppSettings.getState().update({ language: 'en' }));

const lost = JSON.stringify(
  rungsFile({ local: [variable('Go', 'BOOL')], inputs: [], outputs: [variable('Lamp', 'BOOL')] }, [
    {
      cols: 2,
      grid: [
        [contact('c1', 'Go'), coil('k', 'Lamp')],
        [contact('c2', 'Go'), null],
      ],
    },
  ]),
);
const said = (language: 'en' | 'es') => {
  useAppSettings.getState().update({ language });
  const messages: string[] = [];
  expect(generateStructuredText({ language: 'LD', content: lost }, ({ message }) => messages.push(message))).toBeNull();
  return messages;
};

describe('what "To ST" says of a diagram that is not translated', () => {
  it('is what Problems says', () => {
    expect(said('en')).toEqual(['Rung 1, row 2, column 1: no wire reaches this element. Move it onto a wire, or delete it']);
    expect(said('es')).toEqual(['Peldaño 1, fila 2, columna 1: ningún cable llega a este elemento. Muévalo a un cable o elimínelo']);
  });
});
