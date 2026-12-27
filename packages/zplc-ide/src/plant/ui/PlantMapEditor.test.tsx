import { absentFile } from '../../test/absentFile';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import type { ProjectFileWithHandle } from '../../types';
import type { IoMap } from '../../runtime/ioMap';
import { isFocused, setupDom, stubProjectLoader } from '../../test/dom';

const dom = await setupDom();
await stubProjectLoader();
const { registerParts, catalogue } = await import('../core/catalogue');
const { itemParts } = await import('../core/parts/items');
const { conveyorParts } = await import('../core/parts/conveyors');
const { sourceParts } = await import('../core/parts/sources');
const { sensorParts } = await import('../core/parts/sensors');
const { flowParts } = await import('../core/parts/flow');
const { panelParts } = await import('../core/parts/panel');
const { PlantMapEditor } = await import('./PlantMapEditor');
const { SignalTable } = await import('../editor/SignalTable');
const { validateScaling } = await import('../scaling');
const { plantEditorLearnerEn, plantEditorLearnerEs } = await import('../../i18n/catalog/plantEditorLearner');
const { usePlantMapProblems } = await import('./plantMapProblems');
const { createSceneEditor } = await import('../editor/model');
const { parseScene } = await import('../core/scene');
const { useIDEStore } = await import('../../store/useIDEStore');
const { useNotifications } = await import('../../store/notifications');
const { usePlantMapSave } = await import('../../store/saveAll');
const { usePlantEdit } = await import('../editSession');
const { usePlantChoice } = await import('./usePlantChoice');

registerParts(
  [...itemParts, ...conveyorParts, ...sourceParts, ...sensorParts, ...flowParts, ...panelParts].filter((d) => !catalogue.get(d.id)),
);

const SCENES = join(import.meta.dir, '../../../plant-scenes');
const parsed = parseScene(readFileSync(join(SCENES, 'belt-to-sensor', 'scene.json'), 'utf8'));
if ('problems' in parsed) throw new Error('fixture scene');
const scene = parsed.scene;
const signals = createSceneEditor(catalogue, scene).signals();
const first = signals[0]!;
const EMPTY: IoMap = { inputs: [], outputs: [] };

const file = (id: string, language: ProjectFileWithHandle['language'], content: string): ProjectFileWithHandle => ({
  id,
  name: id,
  language,
  content,
  isModified: false,
  path: id,
  parentPath: '',
});
const open = (f: ProjectFileWithHandle) => useIDEStore.setState({ loadedFiles: new Map([[f.id, f]]), activeFileId: f.id });
const content = (id: string) => useIDEStore.getState().loadedFiles.get(id)!.content;

const sceneText = readFileSync(join(SCENES, 'belt-to-sensor', 'scene.json'), 'utf8');
const mapText = JSON.stringify({ schemaVersion: 2, target: { scene: scene.name }, signals: {} });

/** A directory handle that records the files written to it. */
const fakeRoot = () => {
  const written: Record<string, string> = {};
  const root = {
    getFileHandle: async (name: string) => ({
      getFile: absentFile,
      createWritable: async () => ({
        write: async (text: string) => void (written[name] = text),
        close: async () => undefined,
      }),
    }),
  };
  return { root: root as unknown as FileSystemDirectoryHandle, written };
};

// another file of the same process may have left a scene shown by a plant panel: the project's own is what these tests mean
beforeEach(() => usePlantChoice.getState().show(undefined));
afterEach(() => {
  useIDEStore.setState({ directoryHandle: null } as never);
  usePlantMapSave.setState({ offers: {} }); // bindings a test left unsaved are not the next file's
  usePlantEdit.setState({ unsaved: {} });
  usePlantMapProblems.getState().publish([]);
  useIDEStore.setState({ loadedFiles: new Map(), activeFileId: null });
});

describe('the plant map editor (PLS-006, SCN-012, SCN-013, LNK-002)', () => {
  it('SCN-012 an unbound signal is a problem that opens its row', async () => {
    const view = dom.render(<PlantMapEditor scene={scene} ioMap={EMPTY} />);
    const published = usePlantMapProblems.getState().problems.find((p) => p.signal === first.name);
    expect(published?.kind).toBe('unbound');
    const button = view.container.querySelector<HTMLButtonElement>(`[data-problem-signal="${first.name}"]`)!;
    await view.user.click(button);
    const row = view.container.querySelector(`tr[data-signal="${first.name}"]`)!;
    expect(isFocused(row.querySelector('input')!)).toBe(true);
  });

  it('SCN-012 a type mismatch is a problem that opens its row', async () => {
    const bool = signals.find((s) => s.type === 'BOOL')!;
    const point = 'Main.Wrong';
    const io = {
      inputs: bool.direction === 'sensor' ? [{ path: point, pou: 'Main', name: 'Wrong', type: 'INT' }] : [],
      outputs:
        bool.direction === 'command' ? [{ path: point, pou: 'Main', name: 'Wrong', type: 'INT', region: 'OPI', address: 0, size: 2 }] : [],
    } as unknown as IoMap;
    const entry = { direction: bool.direction, type: 'BOOL', point };
    const map = { schemaVersion: 2, target: { scene: scene.name }, signals: { [bool.name]: entry } };
    const view = dom.render(<PlantMapEditor scene={scene} map={map as never} ioMap={io} />);
    expect(usePlantMapProblems.getState().problems.find((p) => p.signal === bool.name)?.kind).toBe('mismatch');
    await view.user.click(view.container.querySelector<HTMLButtonElement>(`[data-problem-signal="${bool.name}"]`)!);
    const row = view.container.querySelector(`tr[data-signal="${bool.name}"]`)!;
    expect(isFocused(row.querySelector('input')!)).toBe(true);
  });

  it('SCN-012 a bound signal is accused only of what the build of the current sources shows, in the language of the interface', () => {
    const entry = { direction: first.direction, type: first.type, point: 'Main.Missing' };
    const map = { schemaVersion: 2, target: { scene: scene.name }, signals: { [first.name]: entry } } as never;
    const about = () => usePlantMapProblems.getState().problems.filter((p) => p.signal === first.name);
    const { debug, compilerRunId, builtProgram } = useIDEStore.getState();
    useIDEStore.setState({ sameSourceRuns: undefined, builtProgram: null }); // what an earlier test of the process built
    const built = (debugMapRunId: number | null) =>
      useIDEStore.setState({ debug: { ...debug, debugMap: debugMapRunId === null ? null : ({ pou: {} } as never), debugMapRunId } });
    const messages = () => {
      const view = dom.render(<PlantMapEditor scene={scene} map={map} />, { locale: 'es' });
      const text = view.container.querySelector(`[data-problem-signal="${first.name}"]`)?.textContent;
      const count = about().length;
      view.unmount();
      return { text, count };
    };
    try {
      built(null);
      expect(messages()).toEqual({ text: undefined, count: 0 });
      // the program that is loaded is older than the text: what it lacks may be declared by now
      built(compilerRunId - 1);
      expect(messages()).toEqual({ text: undefined, count: 0 });
      built(compilerRunId);
      // a build with no change starts another run of the same sources: what is known stays known
      useIDEStore.getState().clearCompilerMessages();
      const { text, count } = messages();
      expect(count).toBe(1);
      expect(text).toContain(`${first.name}: el programa no tiene la ${first.direction === 'command' ? 'salida' : 'entrada'} Main.Missing`);
    } finally {
      useIDEStore.setState({ debug, builtProgram });
    }
  });

  it('SCN-012 a wrong point and a wrong scaling are told in the language of the interface, and in English to the tools', async () => {
    const view = dom.render(<PlantMapEditor scene={scene} ioMap={EMPTY} />, { locale: 'es' });
    await view.user.type(dom.screen.getByLabelText(dom.tFor('es')('plantEditor.point', { signal: first.name })), 'x{Enter}');
    expect(view.container.textContent).toContain('el punto debe ser "Programa.Nombre", no "x"');
    const part = { name: 'S.v', direction: 'sensor', type: 'INT', range: { min: 0, max: 2 }, unit: 'm' } as const;
    const range = { raw_min: 0, raw_max: 100, eng_min: 0, eng_max: 3, unit: 'cm' };
    const signal = { name: 'S.v', direction: 'sensor', type: 'INT', point: 'Main.V', range } as const;
    expect(validateScaling(part, signal, dom.tFor('es'))).toEqual([
      'plant map.signals.S.v.range.eng_max: 3 no coincide con el rango 2 de la señal del componente',
      'plant map.signals.S.v.range.unit: cm no coincide con la unidad m de la señal del componente',
    ]);
    expect(validateScaling(part, signal)[0]).toEndWith('3 differs from the range 2 of the part signal');
  });

  it('SCN-013 Create the declarations adds the variables of the scene to the open program without overwriting its text', async () => {
    const original = 'PROGRAM Main\n  VAR\n    Counter : INT;\n  END_VAR\n  Counter := Counter + 1;\nEND_PROGRAM\n';
    open(file('Main.st', 'ST', original));
    const view = dom.render(<PlantMapEditor scene={scene} ioMap={EMPTY} />);
    await view.user.click(dom.screen.getByRole('button', { name: dom.t('plantEditor.declCreate') }));
    const text = content('Main.st');
    // every line of the program is still there, in order, and the block is new text
    let at = 0;
    for (const line of original.split('\n').filter(Boolean)) {
      at = text.indexOf(line, at);
      expect(at).toBeGreaterThanOrEqual(0);
    }
    expect(text).toMatch(/VAR_INPUT|VAR_OUTPUT/);
    view.unmount();

    const ld =
      JSON.stringify({ name: 'Main', variables: { local: [{ name: 'Mine', type: 'INT' }], outputs: [] }, rungs: [] }, null, 2) + '\n';
    open(file('Main.ld.json', 'LD', ld));
    const again = dom.render(<PlantMapEditor scene={scene} ioMap={EMPTY} />);
    await again.user.click(dom.screen.getByRole('button', { name: dom.t('plantEditor.declCreate') }));
    const model = JSON.parse(content('Main.ld.json')) as {
      variables: { local: { name: string }[]; inputs?: unknown[]; outputs: unknown[] };
    };
    expect(model.variables.local.map((v) => v.name)).toEqual(['Mine']);
    expect((model.variables.inputs?.length ?? 0) + model.variables.outputs.length).toBe(signals.length);
  });

  it('LNK-002 no address is chosen', async () => {
    open(file('Main.st', 'ST', 'PROGRAM Main\nEND_PROGRAM\n'));
    const view = dom.render(<PlantMapEditor scene={scene} ioMap={EMPTY} />);
    await view.user.click(dom.screen.getByRole('button', { name: dom.t('plantEditor.declCreate') }));
    expect(content('Main.st')).not.toMatch(/\bAT\b|%[IQM]/);
    // and nothing was bound by the action: every row still says so
    expect(view.container.querySelectorAll('tr[data-signal]').length).toBe(signals.length);
    expect(usePlantMapProblems.getState().problems.filter((p) => p.kind === 'unbound').length).toBe(signals.length);
    view.unmount();
    open(
      file('Main.fbd.json', 'FBD', JSON.stringify({ name: 'Main', variables: { local: [], outputs: [] }, blocks: [], connections: [] })),
    );
    const again = dom.render(<PlantMapEditor scene={scene} ioMap={EMPTY} />);
    await again.user.click(dom.screen.getByRole('button', { name: dom.t('plantEditor.declCreate') }));
    expect(content('Main.fbd.json')).not.toContain('address');
  });

  it('a binding made with the project plant-map.json open stays bound', async () => {
    useIDEStore.setState({
      loadedFiles: new Map([
        ['scene.json', file('scene.json', 'SCENARIO', sceneText)],
        ['plant-map.json', file('plant-map.json', 'SCENARIO', mapText)],
      ]),
      activeFileId: 'scene.json',
    });
    const view = dom.render(<PlantMapEditor ioMap={EMPTY} />);
    const row = () => view.container.querySelector(`tr[data-signal="${first.name}"]`)!;
    await view.user.type(dom.screen.getByRole('textbox', { name: dom.t('plantEditor.point', { signal: first.name }) }), 'Main.X');
    await view.user.click(dom.screen.getByRole('button', { name: dom.t('plantEditor.bind', { signal: first.name }) }));
    expect(row().textContent).toContain(dom.t('plantEditor.bound', { point: 'Main.X' }));
  });

  it('saving the map writes the map file and leaves scene.json as it is', async () => {
    const { root, written } = fakeRoot();
    useIDEStore.setState({
      directoryHandle: root,
      loadedFiles: new Map([
        ['scene.json', file('scene.json', 'SCENARIO', sceneText)],
        ['plant-map.json', file('plant-map.json', 'SCENARIO', mapText)],
      ]),
      activeFileId: 'scene.json',
    } as never);
    const view = dom.render(<PlantMapEditor ioMap={EMPTY} />);
    await view.user.type(dom.screen.getByRole('textbox', { name: dom.t('plantEditor.point', { signal: first.name }) }), 'Main.X');
    await view.user.click(dom.screen.getByRole('button', { name: dom.t('plantEditor.bind', { signal: first.name }) }));
    await view.user.click(dom.screen.getByRole('button', { name: dom.t('plantMap.save') }));
    await dom.waitFor(() => expect(written['plant-map.json']).toContain('Main.X'));
    expect(Object.keys(written)).toEqual(['plant-map.json']);
  });

  it('shows the new name when a rename changes the map while the editor is open, and does not save the old one', async () => {
    const entry = (point: string) => ({ direction: first.direction, type: first.type, point });
    const text = (point: string) =>
      JSON.stringify({ schemaVersion: 2, target: { scene: scene.name }, signals: { [first.name]: entry(point) } });
    const root = {
      getFileHandle: async () => ({ getFile: async () => ({ text: async () => text('Main.Old') }) }),
    } as unknown as FileSystemDirectoryHandle;
    useIDEStore.setState({
      directoryHandle: root,
      loadedFiles: new Map([['scene.json', file('scene.json', 'SCENARIO', sceneText)]]),
      activeFileId: 'scene.json',
    } as never);
    const view = dom.render(<PlantMapEditor ioMap={EMPTY} map={JSON.parse(text('Main.Old'))} />);
    const row = () => view.container.querySelector(`tr[data-signal="${first.name}"]`)!.textContent;
    expect(row()).toContain('Main.Old');
    const { ideBridge } = await import('../../langsvc/ideBridge');
    const { usePlantMapSave } = await import('../../store/saveAll');
    try {
      await dom.act(async () => void (await ideBridge.writeFile('plant-map.json', text('Main.New'), text('Main.Old'))));
      expect(row()).toContain('Main.New');
      expect(row()).not.toContain('Main.Old');
    } finally {
      usePlantMapSave.setState({ offers: {} });
    }
  });

  it('a map that cannot be saved is said, with the reason (RB-11)', async () => {
    const { root } = fakeRoot();
    const full = { ...root, getFileHandle: async () => Promise.reject(new Error('the disk is full')) };
    useIDEStore.setState({
      directoryHandle: full,
      loadedFiles: new Map([['scene.json', file('scene.json', 'SCENARIO', sceneText)]]),
      activeFileId: 'scene.json',
    } as never);
    const view = dom.render(<PlantMapEditor ioMap={EMPTY} />);
    await view.user.type(dom.screen.getByRole('textbox', { name: dom.t('plantEditor.point', { signal: first.name }) }), 'Main.X');
    await view.user.click(dom.screen.getByRole('button', { name: dom.t('plantEditor.bind', { signal: first.name }) }));
    await view.user.click(dom.screen.getByRole('button', { name: dom.t('plantMap.save') }));
    await dom.waitFor(() =>
      expect(useNotifications.getState().items.at(-1)).toMatchObject({ kind: 'save', status: 'error', detail: 'the disk is full' }),
    );
  });

  it('bindings of a scene that Done closed and nobody saved are saved with it, also after the tab was left', async () => {
    const { root, written } = fakeRoot();
    useIDEStore.setState({
      directoryHandle: root,
      loadedFiles: new Map([
        ['scene.json', file('scene.json', 'SCENARIO', sceneText)],
        ['plant-map.json', file('plant-map.json', 'SCENARIO', mapText)],
      ]),
      activeFileId: 'scene.json',
    } as never);
    const closed = { file: { ...scene, name: 'Edited' }, map: mapText, baseline: null, project: root, known: { scene: null, map: null } };
    usePlantEdit.setState({ unsaved: { project: closed } });
    let view = dom.render(<PlantMapEditor ioMap={EMPTY} />);
    const bind = async (signal: string, point: string) => {
      await view.user.type(dom.screen.getByRole('textbox', { name: dom.t('plantEditor.point', { signal }) }), point);
      await view.user.click(dom.screen.getByRole('button', { name: dom.t('plantEditor.bind', { signal }) }));
    };
    await bind(first.name, 'Main.X');
    expect(usePlantMapSave.getState().offers).toEqual({});
    view.unmount();
    view = dom.render(<PlantMapEditor ioMap={EMPTY} />);
    await bind(signals[1]!.name, 'Main.Y');
    await view.user.click(dom.screen.getByRole('button', { name: dom.t('plantMap.save') }));
    await dom.waitFor(() => expect(Object.keys(written).sort()).toEqual(['plant-map.json', 'scene.json']));
    expect(written['plant-map.json']).toContain('Main.X');
    expect(written['plant-map.json']).toContain('Main.Y');
    expect(JSON.parse(written['scene.json']!).name).toBe('Edited');
    expect(usePlantEdit.getState().unsaved).toEqual({});
  });

  it('SCN-014 a signal is bound by keyboard with Enter without pointer events', async () => {
    const pointer: string[] = [];
    const onPointer = (event: Event) => pointer.push(event.type);
    const pointerTypes = ['pointerdown', 'pointerup', 'mousedown', 'mouseup'] as const;
    for (const type of pointerTypes) document.addEventListener(type, onPointer, true);
    try {
      const view = dom.render(<PlantMapEditor scene={scene} ioMap={EMPTY} />);
      const input = dom.screen.getByLabelText(dom.t('plantEditor.point', { signal: first.name }));
      dom.act(() => input.focus());
      await view.user.keyboard('Main.Run{Enter}');
      const row = view.container.querySelector(`tr[data-signal="${first.name}"]`)!;
      expect(row.textContent).toContain(dom.t('plantEditor.bound', { point: 'Main.Run' }));
      expect(pointer).toEqual([]);
    } finally {
      for (const type of pointerTypes) document.removeEventListener(type, onPointer, true);
    }
  });

  it('SCN-013 the button appears only with the prop and calls it with the chosen language', async () => {
    const tableSignals = [{ name: 'Belt1.run', direction: 'command' as const, type: 'BOOL' as const }];
    const props = { signals: tableSignals, bindings: {}, problems: [], disabled: false, onBind() {}, onUnbind() {} };
    const without = dom.render(<SignalTable {...props} />);
    expect(without.container.querySelector('table')).toBeTruthy();
    expect(dom.screen.queryByRole('button', { name: dom.t('plantEditor.declCreate') })).toBeNull();
    without.unmount();
    const chosen: string[] = [];
    const { user } = dom.render(<SignalTable {...props} onCreateDeclarations={(l) => chosen.push(l)} />);
    await user.click(dom.screen.getByRole('button', { name: dom.t('plantEditor.declCreate') }));
    dom.fireEvent.change(dom.screen.getByLabelText(dom.t('plantEditor.declLanguage')), { target: { value: 'IL' } });
    await user.click(dom.screen.getByRole('button', { name: dom.t('plantEditor.declCreate') }));
    expect(chosen).toEqual(['ST', 'IL']);
  });

  it('SCN-013 the declarations text exists in Spanish for every English key', () => {
    expect(Object.keys(plantEditorLearnerEs).sort()).toEqual(Object.keys(plantEditorLearnerEn).sort());
  });
});
