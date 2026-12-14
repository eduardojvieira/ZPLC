import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { browserApp, closeBrowserApp } from '../../src/test/browser';
import { clippersOf } from '../textFit';
import { collectMeasurement, type Rgba } from './measurement';

// The detector reads a colour the way Chromium gives it (a translucent colour-mix comes back as `color(srgb r g b / a)`), and
// happy-dom computes no such value: this measures in headless Chromium, through the page script the captures inject.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

/** The text colour and backdrop the detector measures for a text filled `fill` on a parent painted `parent`. */
async function measure(fill: string, parent = 'rgb(0, 0, 255)', color = 'rgb(255, 255, 255)') {
  const app = await browserApp();
  await app.eval(`new Promise((done) => {
    const wait = () => (document.readyState === 'complete' ? done(true) : setTimeout(wait, 50));
    wait();
  })`);
  return app.eval<{ color: Rgba | null; background: Rgba | null }>(`(() => {
    document.getElementById('f068-probe')?.remove();
    const host = document.createElement('div');
    host.id = 'f068-probe';
    host.style.cssText = 'position: fixed; left: 0; top: 0; z-index: 2147483647; padding: 8px; background-color: ${parent}';
    host.innerHTML = '<span style="background-color: ${fill}; color: ${color}">F068probe</span>';
    document.body.appendChild(host);
    const page = (${collectMeasurement.toString()})({ locale: 'en', focus: false }, ${clippersOf.toString()});
    const span = page.elements.find((element) => element.text === 'F068probe');
    return span ? { color: span.color, background: span.background } : { color: null, background: null };
  })()`);
}

describe('the colours the contrast detector reads (UXV-004, F-068)', () => {
  test('a translucent color(srgb ...) backdrop is the colour the rgba() of the same channels names, not white', async () => {
    expect((await measure('color(srgb 1 0 0 / 0.5)')).background).toEqual([128, 0, 128, 1]);
    expect((await measure('rgba(255, 0, 0, 0.5)')).background).toEqual([128, 0, 128, 1]);
    // the info badge of the dark theme on its panel, as painted: cobalt at 14 % over surface-800
    expect((await measure('color-mix(in srgb, #5ba7df 14%, transparent)', 'rgb(20, 30, 35)')).background).toEqual([30, 49, 61, 1]);
  });

  test('an opaque colour and an rgba() colour read as before', async () => {
    expect(await measure('rgb(10, 20, 30)')).toEqual({ color: [255, 255, 255, 1], background: [10, 20, 30, 1] });
    expect(await measure('rgba(0, 0, 0, 0)', 'rgb(1, 2, 3)', 'rgba(255, 255, 255, 0.5)')).toEqual({
      color: [255, 255, 255, 0.5],
      background: [1, 2, 3, 1],
    });
  });
});
