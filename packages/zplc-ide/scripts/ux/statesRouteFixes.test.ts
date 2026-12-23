import { describe, expect, it, onTestFinished } from 'bun:test';

import { translate } from '../../src/i18n/translate';
import * as capture from './capture';
import { page } from './routes';
import { EDITOR_ROUTES } from './statesEditor';
import { LEARN_PLANT_ROUTES as LEARN_PLANT } from './statesLearnPlant';

const route = (surface: string, state: string) => EDITOR_ROUTES.find((entry) => entry.surface === surface && entry.state === state)!;

/** The states a capture in Spanish or at 1024x768 did not reach (UXV route fix S2), each fixed in its route, not in the product. */
describe('a state is reached in every condition, Spanish and 1024x768 included (UXV route fix S2)', () => {
  it('runs a route script that takes longer than one CDP call: started in the page, its answer read until it comes', async () => {
    // the page's window, only for this test: a later file would take it for a browser without localStorage
    const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
    onTestFinished(() => {
      if (original) Object.defineProperty(globalThis, 'window', original);
      else delete (globalThis as { window?: unknown }).window;
    });
    Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true, writable: true });
    // one call of the protocol gives up after 40 ms, as Runtime.evaluate gives up after 30 s; the script takes 150 ms
    const evaluate = (expression: string) =>
      Promise.race([
        Promise.resolve((0, eval)(expression)),
        new Promise((_, reject) => setTimeout(() => reject(new Error('CDP Runtime.evaluate timed out')), 40)),
      ]);
    const script = `new Promise((r) => setTimeout(() => r('ran'), 150))`;
    expect(await capture.runRoute(evaluate, script, { every: 10 })).toBe('ran');
    expect(await capture.runRoute(evaluate, `Promise.resolve('no Force box')`, { every: 10 })).toBe('no Force box');
    expect(await capture.runRoute(evaluate, `Promise.reject(new Error('boom'))`, { every: 10 })).toBe('threw boom');
    expect(await capture.runRoute(evaluate, `new Promise(() => {})`, { every: 10, bound: 60 })).toContain('still running');
  });

  it('gives up a wait of a route script on time while the capture holds the page clock still (CLOCK)', async () => {
    const real = globalThis.Date;
    try {
      (0, eval)(capture.CLOCK);
      const script = page(`const found = await until(() => false, 300); return found === null ? 'gave up' : 'found';`);
      const answer = await Promise.race([(0, eval)(script) as Promise<string>, Bun.sleep(3000).then(() => 'never gave up')]);
      expect(answer).toBe('gave up');
    } finally {
      globalThis.Date = real;
    }
  });

  it('at 1024x768 the Plant activity route picks the activity in the compact sidebar, where the lesson is shown first', () => {
    const { script } = LEARN_PLANT.find((entry) => entry.surface === 'activity.plant' && entry.state === 'running')!;
    expect(script).toContain("'shell.primary.secondaryView'");
    expect(script!.indexOf("'shell.primary.secondaryView'")).toBeGreaterThan(script!.indexOf("run('view.showPlant')"));
  });

  it('shows the program of the breakpoint once execution stops: its tab is chosen after the pause, over the plant tab', () => {
    const { script } = route('editor.st', 'breakpoint');
    const paused = script!.lastIndexOf("vmState === 'paused'");
    const tab = script!.lastIndexOf("t.textContent.includes('MotorPlant.st')");
    expect(paused).toBeGreaterThan(0);
    expect(tab).toBeGreaterThan(paused);
  });

  it('finds the Force box of the Watch row by its name in the language of the capture', () => {
    for (const [surface, state] of [
      ['results.watch', 'forced'],
      ['shell.status', 'forced values'],
    ] as const) {
      const { script, marker } = route(surface, state);
      for (const locale of ['en', 'es'] as const) {
        const name = translate(locale, 'workbench.watch.forcePath', { path: 'Setpoint' });
        expect([surface, locale, script!.includes(name), marker!.includes(name)]).toEqual([surface, locale, true, true]);
      }
    }
  });
});
