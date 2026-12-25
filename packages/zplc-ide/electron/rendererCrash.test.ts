import { describe, expect, it } from 'bun:test';
import { menuTranslator } from '../src/commands/menuEntry';
import { offerReloadAfterCrash } from './rendererCrash';

describe('the page process dies (RB-19)', () => {
  const run = async (reason: string, answer: number, open: boolean[] = [true, true]) => {
    const asked: string[] = [];
    let reloads = 0;
    await offerReloadAfterCrash(reason, {
      t: menuTranslator('es'),
      ask: async (options) => (asked.push([options.message, options.detail, ...(options.buttons ?? [])].join('|')), answer),
      reload: () => (reloads += 1),
      alive: () => open.shift() ?? true,
    });
    return { asked, reloads };
  };

  it('is said in the language of the window, and Reload puts the page back', async () => {
    const { asked, reloads } = await run('crashed', 0);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('Recargar');
    expect(asked[0]).not.toContain('store.');
    expect(reloads).toBe(1);
    expect((await run('killed', 1)).reloads).toBe(0);
  });

  it('is not said of a page that ended on purpose or a window that closed, which is not reloaded either', async () => {
    expect((await run('clean-exit', 0)).asked).toEqual([]);
    expect((await run('crashed', 0, [false])).asked).toEqual([]);
    expect((await run('crashed', 0, [true, false])).reloads).toBe(0);
  });
});
