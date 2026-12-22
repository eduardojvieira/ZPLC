import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { browserApp, closeBrowserApp } from '../../src/test/browser';
import { holdRoute } from './capture';
import { page } from './routes';

// a red run waits out the 30 s of a CDP call
setDefaultTimeout(90_000);
afterAll(closeBrowserApp);

/** The app as holdRoute takes it, and the expressions it evaluated. */
async function held() {
  const browser = await browserApp();
  const asked: string[] = [];
  const app = {
    cdp: browser.cdp,
    eval: <T>(expression: string): Promise<T> => {
      asked.push(expression);
      return browser.eval<T>(expression);
    },
  };
  return { app, asked, browser };
}
/** A page that is neither stopped nor listened to by a debugger runs past `debugger` and answers an awaited evaluation. */
const RUNS_ON = 'new Promise((r) => setTimeout(() => { debugger; r(true); }, 0))';
/** Stops the page after the answer, as the script of the Guide while it checks does. */
const STOPS = page(`requestAnimationFrame(() => setTimeout(() => { debugger; })); return 'ran';`);

describe('a held route', () => {
  test('answers ran without another evaluation when its script then stops the page, and the page is released', async () => {
    const { app, asked, browser } = await held();
    let shown: unknown;
    const done = await holdRoute(app, STOPS, async () => {
      expect(asked).toEqual([STOPS]);
      shown = await app.eval('1 + 1');
    });
    expect(done).toBe('ran');
    expect(shown).toBe(2);
    expect(await browser.eval<boolean>(RUNS_ON)).toBe(true);
  });

  // also the page of a loaded machine, whose script has not reached its `debugger` yet when the picture starts
  test('stops a page its script left running, without stopping inside a question of the harness', async () => {
    const { app, browser } = await held();
    let shown: unknown;
    const done = await holdRoute(app, page(`return 'ran';`), async () => {
      shown = await app.eval('1 + 1');
    });
    expect(done).toBe('ran');
    expect(shown).toBe(2);
    expect(await browser.eval<boolean>(RUNS_ON)).toBe(true);
  });

  test('reports why it failed, takes no picture and releases the page', async () => {
    const { app, browser } = await held();
    let shown = false;
    const done = await holdRoute(app, page(`return 'Check is not enabled';`), async () => {
      shown = true;
    });
    expect(done).toBe('Check is not enabled');
    expect(shown).toBe(false);
    expect(await browser.eval<boolean>(RUNS_ON)).toBe(true);
  });

  test.each([
    ['its script throws', `Promise.reject(new Error('boom'))`, async () => undefined],
    ['its picture fails', STOPS, async () => Promise.reject(new Error('boom'))],
  ])('releases the page when %s', async (_case, script, show) => {
    const { app, browser } = await held();
    const evaluate = app.eval;
    await expect(holdRoute(app, script, show)).rejects.toThrow('boom');
    expect(app.eval).toBe(evaluate);
    expect(await browser.eval<boolean>(RUNS_ON)).toBe(true);
  });
});
