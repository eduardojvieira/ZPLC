import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'bun:test';
import { setupDom, stubProjectLoader } from '../../test/dom';
import type { PlantSceneFile } from '../contracts';

const dom = await setupDom();
await stubProjectLoader();
await import('../core/plantCore');
const { usePlantEdit } = await import('../editSession');
const { plantEditorEn, plantEditorEs } = await import('../../i18n/catalog/plantEditor');
const { plantConfigEn } = await import('../../i18n/catalog/plantConfig');
const { catalogue } = await import('../core/catalogue');
const { PlantPartInspector } = await import('../../components/PlantPartInspector');

const scene = JSON.parse(readFileSync(join(import.meta.dir, '../../../plant-scenes/belt-to-sensor/scene.json'), 'utf8')) as PlantSceneFile;
const belt = scene.parts.find((p) => p.part === 'belt');
if (!belt) throw new Error('the scene has no belt');

afterEach(() => {
  usePlantEdit.getState().setRunning(false);
  usePlantEdit.getState().end();
});

describe('part position and rotation form (SCN-014)', () => {
  it('SCN-014 position X, position Z and rotation are edited by keyboard without pointer events', async () => {
    const pointer: string[] = [];
    const onPointer = (event: Event) => pointer.push(event.type);
    const pointerTypes = ['pointerdown', 'pointerup', 'mousedown', 'mouseup'] as const;
    for (const type of pointerTypes) document.addEventListener(type, onPointer, true);
    try {
      dom.act(() => usePlantEdit.getState().begin({ scene, map: null }, 'belt-to-sensor'));
      dom.act(() => usePlantEdit.getState().editor?.select(belt.id));
      const { user } = dom.render(<PlantPartInspector />);
      const key = async (el: HTMLElement, keys: string) => {
        dom.act(() => el.focus());
        await user.keyboard(keys);
      };
      await key(dom.screen.getByLabelText(dom.t('plantEditor.posX')), '{Control>}a{/Control}1.5{Enter}');
      await key(dom.screen.getByLabelText(dom.t('plantEditor.posZ')), '{Control>}a{/Control}2{Enter}');
      await key(dom.screen.getByLabelText(dom.t('plantEditor.rotation')), '{Control>}a{/Control}90{Enter}');
      const moved = usePlantEdit
        .getState()
        .editor!.state()
        .scene.parts.find((p) => p.id === belt.id)!;
      expect(moved.position).toEqual([1.5, belt.position[1], 2]);
      expect(moved.rotationYDeg).toBe(90);
      expect(pointer).toEqual([]);
    } finally {
      for (const type of pointerTypes) document.removeEventListener(type, onPointer, true);
    }
  });

  it('VIS-011 the editor texts exist in English and Spanish with the same placeholders, and the form shows no raw key', () => {
    const en = Object.keys(plantEditorEn).sort();
    expect(Object.keys(plantEditorEs).sort()).toEqual(en);
    const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
    for (const key of en)
      expect(holes(plantEditorEs[key as keyof typeof plantEditorEs])).toBe(holes(plantEditorEn[key as keyof typeof plantEditorEn]));
    dom.act(() => usePlantEdit.getState().begin({ scene, map: null }, 'belt-to-sensor'));
    dom.act(() => usePlantEdit.getState().editor?.select(belt.id));
    const es = dom.render(<PlantPartInspector />, { locale: 'es' });
    expect(es.container.textContent).not.toContain('plantEditor.');
    expect(es.container.textContent).toContain(plantEditorEs['plantEditor.posX']);
  });

  it('VIS-011 every setting of a part, and every word one is chosen from, has a name in the interface (SU-29)', () => {
    const settings = catalogue.list().flatMap((part) => Object.entries(part.config));
    const names = settings.map(([name]) => `plantConfig.${name}`);
    // a number, a unit or a type of the language is the same in both languages
    const chosen = settings
      .flatMap(([, field]) => (field.values ?? []).map(String))
      .filter((value) => /^[a-z]{2,}$/.test(value) && value !== 'bar');
    const missing = [...names, ...chosen.map((value) => `plantConfig.value.${value}`)].filter((key) => !(key in plantConfigEn));
    expect(missing).toEqual([]);
    dom.act(() => usePlantEdit.getState().begin({ scene, map: null }, 'belt-to-sensor'));
    dom.act(() => usePlantEdit.getState().editor?.select(belt.id));
    const es = dom.render(<PlantPartInspector />, { locale: 'es' });
    expect(es.container.textContent).toContain('Velocidad (m/s)');
    expect(es.container.textContent).not.toContain('speedMps');
  });
});
