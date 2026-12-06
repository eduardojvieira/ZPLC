import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { setupDom } from '../../src/test/dom';
import { SCENE_BOUNDS } from './sceneBounds';

await setupDom();

describe('the opening camera of a 3D view, measured in the page (UXV-004)', () => {
  test('UXV-004 a canvas that cannot be measured keeps no bounds of an earlier measure', async () => {
    document.body.innerHTML = `<canvas data-plant-canvas data-plant-scene-bounds='{"x":0,"y":0,"width":10,"height":10}'></canvas>`;
    // the page script imports the product's modules from the development server; here they come from the source tree
    const script = SCENE_BOUNDS.replaceAll("import('/src/", `import('${pathToFileURL(join(import.meta.dir, '..', '..', 'src')).href}/`);
    await ((0, eval)(script) as Promise<string[]>);
    expect(document.querySelector('canvas')!.getAttribute('data-plant-scene-bounds')).toBeNull();
  });
});
