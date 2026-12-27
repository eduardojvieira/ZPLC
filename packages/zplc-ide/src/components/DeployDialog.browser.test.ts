import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { decodePng } from '../../scripts/ux/compare';
import { browserApp, closeBrowserApp } from '../test/browser';

// The red mismatch rows of the deploy dialog keep an inner left inset of tint before their text, while every row's text, tinted
// or not, still starts on the one left edge of the dialog (UXV F-062). Only a browser paints the tint, so this reads the pixels.
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

const OPEN =
  `import('/src/components/deployConfirm.tsx').then(({ confirmDeploy }) => { const facts = { project: { name: 'Blinky', board: ` +
  `'STM32F746G Discovery', boardProfile: 'stm32f746g_disco/stm32f746xx', abi: { major: 1, minor: 0, draft: 6 }, sha256: ` +
  `'a1b2c3d4e5f6a7b8c9d0', byteLength: 512, taskCount: 1 }, device: { board: 'rpi_pico', boardProfile: 'rpi_pico/rp2040', ` +
  `zplcVersion: '1.0.0', zephyrVersion: '4.0.0', abi: { major: 1, minor: 0 }, draft: 6, maxArtifactBytes: 4096, maxTasks: 4 }, ` +
  `held: null, declaredSafe: [], transfer: 'framed' }; void confirmDeploy({ facts }, false); return true; })`;

/** The text edge and the middle of the first cell of a mismatch row and of an untinted row. */
const ROWS = `(() => {
  const at = (row) => { const cell = row.firstElementChild; const range = document.createRange(); range.selectNodeContents(cell);
    const text = [...range.getClientRects()].filter((r) => r.width > 0)[0]; const r = cell.getBoundingClientRect();
    return { left: text.left, y: (r.top + r.bottom) / 2 }; };
  const plain = document.querySelector('[data-deploy-dialog] thead tr');
  return { tinted: at(document.querySelector('[data-status="mismatch"]')), plain: at(plain) };
})()`;

describe('the deploy dialog in a browser', () => {
  test('a mismatch row is tinted a few pixels before its text, which stays on the edge of the untinted text', async () => {
    const app = await browserApp();
    await app.cdp.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await app.open({ name: 'main.st', language: 'ST', content: 'PROGRAM Main\nEND_PROGRAM\n' }, 'en');
    await app.eval(OPEN);
    await app.until('the deploy dialog', `document.querySelector('[data-status="mismatch"]') !== null`);
    const rows = await app.eval<{ tinted: { left: number; y: number }; plain: { left: number; y: number } }>(ROWS);
    expect(Math.abs(rows.tinted.left - rows.plain.left)).toBeLessThanOrEqual(1);
    const pixel = async (x: number, y: number) => {
      const shot = (await app.cdp.command('Page.captureScreenshot', {
        format: 'png',
        clip: { x: Math.round(x), y: Math.round(y), width: 1, height: 1, scale: 1 },
      })) as { data: string };
      return [...decodePng(Buffer.from(shot.data, 'base64')).data.slice(0, 3)].join(',');
    };
    // 4 px before the text: the tint of the mismatch row, not the dialog background beside the untinted header.
    expect(await pixel(rows.tinted.left - 4, rows.tinted.y)).not.toBe(await pixel(rows.plain.left - 4, rows.plain.y));
  });
});
