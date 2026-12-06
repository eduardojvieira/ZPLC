import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { browserApp, closeBrowserApp, type BrowserApp } from '../test/browser';

// UXV-004: a control of the kit keeps its whole text inside a container narrower than that text (headless Chromium lays out the real
// kit.css). The widths are the narrowest the review measured: the secondary sidebar at its minimum (190 px of content) and the FBD
// palette in the compact density (133 px).
setDefaultTimeout(180_000);
afterAll(closeBrowserApp);

const BLINKY = readFileSync(join(import.meta.dir, '..', '..', 'projects', 'blinky', 'src', 'main.ld.json'), 'utf8');

interface Fit {
  scrolls: boolean;
  spills: string[];
}

/** Puts `html` in a box `width` px wide on the page and says whether the box scrolls sideways and which buttons run out of it. */
async function fit(app: BrowserApp, width: number, html: string): Promise<Fit> {
  return await app.eval<Fit>(
    `(() => { const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:${width}px;` +
      `overflow:auto;z-index:9999'; box.innerHTML = ${JSON.stringify(html)}; document.body.append(box); const edge = ` +
      `box.getBoundingClientRect(); const spills = [...box.querySelectorAll('button')].filter((b) => { const r = ` +
      `b.getBoundingClientRect(); return r.left < edge.left - 0.5 || r.right > edge.right + 0.5 || ` +
      `b.scrollWidth > b.clientWidth + 1; }).map((b) => ` +
      `b.textContent.trim()); const result = { scrolls: box.scrollWidth > box.clientWidth + 1, spills }; box.remove(); return result; })()`,
  );
}

describe('the kit in a narrow container (UXV-004)', () => {
  test('a button whose label is wider than its container wraps the label instead of running out', async () => {
    const app = await browserApp();
    await app.open({ name: 'main.ld.json', language: 'LD', content: BLINKY });
    for (const label of ['Set up the provider in the preferences', 'Configurar el proveedor en las preferencias'])
      expect(await fit(app, 190, `<div><button class="ui-button" data-variant="secondary" data-size="sm">${label}</button></div>`)).toEqual(
        { scrolls: false, spills: [] },
      );
    expect(
      await fit(
        app,
        180,
        `<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px"><h2>Declared interlock coverage</h2>` +
          `<button class="ui-button" data-variant="secondary" data-size="sm">Comprobar los enclavamientos declarados</button></div>`,
      ),
    ).toEqual({ scrolls: false, spills: [] });
    expect(
      await fit(
        app,
        133,
        `<div><button class="ui-button w-full justify-start gap-2 px-3 py-1.5 text-left" data-variant="ghost" data-size="sm">` +
          `<span>&gt;</span><span>#</span><span class="text-xs font-medium">Process control</span></button></div>`,
      ),
    ).toEqual({ scrolls: false, spills: [] });
  });

  test('a button keeps its label on one line beside text that could wrap instead (UXV F-057)', async () => {
    const app = await browserApp();
    await app.open({ name: 'main.ld.json', language: 'LD', content: BLINKY });
    // The header row of the project settings at 1024 by 768 in Spanish: the description beside the button wraps, the button does not.
    const lines = await app.eval<{ button: number; plain: number }>(
      `(() => { const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:720px'; ` +
        `box.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between"><div style="display:flex;` +
        `align-items:center;gap:12px"><div style="width:40px;height:40px"></div><div><h1>Configuración</h1><p>Configure el destino ` +
        `de hardware, la red y las opciones de comunicación del proyecto que se guardan en zplc.json</p></div></div>` +
        `<button class="ui-button" data-variant="primary" data-size="sm">Guardar configuración</button></div>` +
        `<button class="ui-button" data-variant="primary" data-size="sm">Guardar</button>'; document.body.append(box); ` +
        `const [a, b] = box.querySelectorAll('.ui-button'); const r = { button: a.offsetHeight, plain: b.offsetHeight }; ` +
        `box.remove(); return r; })()`,
    );
    expect(lines.button).toBe(lines.plain);
    // A dialog footer whose answers do not fit on one row puts them on two, inside the dialog (dialog.unsaved, many files).
    expect(
      await fit(
        app,
        360,
        `<div class="ui-dialog-footer">` +
          ['Continue editing', 'Discard changes and close', 'Save all and close']
            .map((label) => `<button class="ui-button" data-variant="secondary" data-size="md">${label}</button>`)
            .join('') +
          '</div>',
      ),
    ).toEqual({ scrolls: false, spills: [] });
  });

  test('a row of buttons that cannot wrap keeps every button inside it when the row is narrower than the labels (UXV F-060)', async () => {
    const app = await browserApp();
    await app.open({ name: 'main.ld.json', language: 'LD', content: BLINKY });
    // The Ladder editor header group (Fit to view, Add rung) and any other flex row made only of kit buttons, in Spanish.
    const row = (labels: string[]) =>
      `<div style="display:flex;align-items:center;gap:8px">` +
      labels.map((label) => `<button class="ui-button" data-variant="secondary" data-size="sm">${label}</button>`).join('') +
      '</div>';
    expect(await fit(app, 180, row(['Ajustar a la vista', 'Agregar peldaño']))).toEqual({ scrolls: false, spills: [] });
    expect(await fit(app, 240, row(['Continuar editando', 'Descartar los cambios', 'Guardar todo']))).toEqual({
      scrolls: false,
      spills: [],
    });
  });

  test('a toggle group with more options than fit on one line wraps them inside its container', async () => {
    const app = await browserApp();
    await app.open({ name: 'main.ld.json', language: 'LD', content: BLINKY });
    const group = (labels: string[]) =>
      `<div style="padding:6px 12px"><div role="group" class="ui-toggle-group">` +
      labels.map((label) => `<button type="button" class="ui-toggle">${label}</button>`).join('') +
      '</div></div>';
    expect(await fit(app, 190, group(['Lesson', 'Inspector', 'Assistant']))).toEqual({ scrolls: false, spills: [] });
    expect(await fit(app, 190, group(['Lección', 'Inspector', 'Asistente']))).toEqual({ scrolls: false, spills: [] });
    // The Guide's stage row (GuideStages) is the same group made of kit buttons, with Reflect locked; the Guide is 180 px wide there.
    const stages = (locked: string) =>
      `<section><div role="group" class="ui-toggle-group">` +
      ['1', '2', '3', '4', '5', `6 · ${locked}`]
        .map((label) => `<button type="button" class="ui-button" data-variant="secondary" data-size="sm">${label}</button>`)
        .join('') +
      '</div></section>';
    expect(await fit(app, 180, stages('Locked'))).toEqual({ scrolls: false, spills: [] });
    expect(await fit(app, 180, stages('Bloqueada'))).toEqual({ scrolls: false, spills: [] });
  });

  test('a short label stays on one line, and a toggle group that fits stays one row (previous behaviour)', async () => {
    const app = await browserApp();
    await app.open({ name: 'main.ld.json', language: 'LD', content: BLINKY });
    const heights = await app.eval<{ button: number; plain: number; group: number; toggle: number }>(
      `(() => { const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:600px'; ` +
        `box.innerHTML = '<button class="ui-button" data-variant="secondary" data-size="sm">Fit to view</button>` +
        `<button class="ui-button" data-variant="secondary" data-size="sm">Fit</button><div role="group" class="ui-toggle-group">` +
        `<button class="ui-toggle">Lesson</button><button class="ui-toggle">Inspector</button><button class="ui-toggle">Assistant` +
        `</button></div>'; document.body.append(box); const [a, b] = box.querySelectorAll('.ui-button'); const g = ` +
        `box.querySelector('.ui-toggle-group'); const t = g.querySelector('.ui-toggle'); const r = { button: a.offsetHeight, plain: ` +
        `b.offsetHeight, group: g.offsetHeight, toggle: t.offsetHeight }; box.remove(); return r; })()`,
    );
    expect(heights.button).toBe(heights.plain);
    expect(heights.group).toBeLessThanOrEqual(heights.toggle + 2);
  });
});
