/**
 * No text that a person saved disappears without a question, whatever the order of the actions: a person edits a shipped scene, chooses
 * the saved ones, changes parts and bindings, saves by hand or by autosave, presses Done, and ZPLC crashes and gives the copies back.
 *
 * The rule is checked from outside the code under test. Each unsaved version has the texts it descends from: what was on screen when it
 * began, what it wrote itself, and what the person was asked about and chose to go over. A save may replace a text only with a version
 * that descends from it.
 */
import { afterEach, describe, expect, it, mock } from 'bun:test';
import { memoryFolder } from '../test/memoryFolder';
import { projectLoaderStub } from '../test/projectLoaderStub';

await mock.module('../utils/projectLoader', () => projectLoaderStub());
await import('../plant/core/plantCore'); // the shipped parts register when it loads
const { parseScene } = await import('../plant/core/scene');
const { usePlantEdit } = await import('../plant/editSession');
const { offerPlantMap } = await import('../plant/mapOffer');
const { resolveConflict, useExternalConflicts } = await import('./externalChangeWatch');
const { saveAllDocuments, usePlantMapSave } = await import('./saveAll');
const { autosaveDocuments, restoreUnsaved, unsavedDocuments } = await import('./unsavedDocuments');
const { useIDEStore } = await import('./useIDEStore');
const { sha256Text } = await import('../utils/sha256');
const { addPlant } = await import('../navigator/plantGroup');
const { readFileSync } = await import('node:fs');
const { join } = await import('node:path');

const SHIPPED_ID = 'belt-to-sensor';
const SCENES = join(import.meta.dir, '../../plant-scenes', SHIPPED_ID);
const sceneText = readFileSync(join(SCENES, 'scene.json'), 'utf8');
const mapText = readFileSync(join(SCENES, 'plant-map.json'), 'utf8');
const parsed = parseScene(sceneText);
if (!('scene' in parsed)) throw new Error('the shipped scene does not parse');
const shipped = parsed.scene;
type Scene = typeof shipped;

const { disk, directory } = memoryFolder();

const forget = () => {
  usePlantEdit.setState({ editor: null, mapEditor: null, sceneRef: null, unsaved: {}, running: false });
  usePlantMapSave.setState({ offers: {} });
  useExternalConflicts.setState({ conflicts: [] });
};
afterEach(() => {
  forget();
  useIDEStore.setState({ directoryHandle: null });
});

const pathsOf = (ref: string) =>
  ref === 'project'
    ? { scene: 'scene.json', map: 'plant-map.json' }
    : { scene: `scenes/${ref.slice(5)}.scene.json`, map: `scenes/${ref.slice(5)}.plant-map.json` };
const refOf = (path: string) =>
  path.startsWith('scenes/') ? `file:${path.slice(7).replace(/\.(scene|plant-map)\.json$/, '')}` : 'project';

/** A small generator with a seed, so that a failure is repeated by its number. */
const random = (seed: number) => () => {
  seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
  return seed / 2_147_483_648;
};

/** The same JSON written differently, also with its keys in another order, is the same text. */
const sorted = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(sorted)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([left], [right]) => (left < right ? -1 : 1))
            .map(([key, item]) => [key, sorted(item)]),
        )
      : value;
const same = (text: string) => JSON.stringify(sorted(JSON.parse(text)));
type Texts = Map<string, Set<string>>;
/** The project of a person, driven through the store as the plant document and the plant map editor drive it. */
class Person {
  /** By unsaved version (a scene reference): the texts of each file it descends from. */
  descends = new Map<string, Texts>();
  /** What the plant document shows: read from the disk when the scene was chosen. */
  shown: { ref: string; scene: Scene; map: string | null; read: Map<string, string | null> } | null = null;
  /** The texts the plant document goes on showing of the scene whose editing ended last. */
  edited: { ref: string; text: string; scene: Scene; map: string | null } | null = null;
  log: string[] = [];
  changes = 0;
  /** The scenes in `scenes/` that the last version of the shipped scene made. */
  made = new Set<string>();
  /** The files another program wrote: a question about any other is a false one. */
  foreign = new Set<string>();
  moved = usePlantEdit.getState().movedTo;

  constructor(readonly next: () => number) {
    forget();
    disk.clear();
    disk.set('scene.json', sceneText);
    disk.set('plant-map.json', mapText);
    useIDEStore.setState({ directoryHandle: directory(), projectConfigDirty: false, consoleEntries: [], loadedFiles: new Map() });
  }
  pick = <T>(items: readonly T[]): T => items[Math.floor(this.next() * items.length)]!;
  texts(ref: string): Texts {
    return this.descends.get(ref) ?? this.descends.set(ref, new Map()).get(ref)!;
  }
  add(ref: string, path: string, text: string | null) {
    const texts = this.texts(ref);
    if (text !== null) texts.set(path, (texts.get(path) ?? new Set()).add(same(text)));
  }

  choose(ref: string) {
    this.done(); // the document of the scene that was shown closes with its session
    const pending = usePlantEdit.getState().unsaved[ref];
    const edited = this.edited?.ref === ref ? this.edited : null;
    if (ref === SHIPPED_ID) this.shown = { ref, scene: edited?.scene ?? shipped, map: edited ? edited.map : mapText, read: new Map() };
    else if (edited) {
      const paths = pathsOf(ref);
      const read = new Map([
        [paths.scene, edited.text],
        [paths.map, edited.map],
      ]);
      this.shown = { ...edited, read };
    } else {
      const paths = pathsOf(ref);
      const scene = disk.get(paths.scene);
      if (scene === undefined && !pending) return;
      const map = disk.get(paths.map) ?? null;
      const read = new Map([
        [paths.scene, scene ?? null],
        [paths.map, map],
      ]);
      this.shown = { ref, scene: pending?.file ?? JSON.parse(scene!), map: pending ? pending.map || null : map, read };
    }
    this.log.push(`choose ${ref}`);
  }
  known() {
    const { ref, read } = this.shown!;
    if (ref === SHIPPED_ID) return { scene: null, map: null };
    const paths = pathsOf(ref);
    return { scene: read.get(paths.scene) ?? null, map: read.get(paths.map) ?? null };
  }
  /** The version of `ref` begins, or goes on when there is one that was not saved. */
  descend() {
    const { ref, read } = this.shown!;
    const { sceneRef, unsaved } = usePlantEdit.getState();
    if (sceneRef === ref) return;
    if (ref in unsaved) return;
    if (ref === SHIPPED_ID) this.made.clear();
    const bindings = ref in usePlantMapSave.getState().offers ? this.texts(ref).get(pathsOf(ref).map) : undefined;
    this.descends.delete(ref);
    for (const [path, text] of read) this.add(ref, path, text);
    if (bindings) this.texts(ref).set(pathsOf(ref).map, bindings); // the bindings that wait to be saved go on, the parts begin
  }
  changeScene() {
    if (!this.shown) return;
    const { ref, scene, map } = this.shown;
    this.descend();
    if (usePlantEdit.getState().sceneRef !== ref)
      usePlantEdit.getState().begin({ scene, map: map ? JSON.parse(map) : null, known: this.known() }, ref);
    const editor = usePlantEdit.getState().editor!;
    const part = editor.toFile().parts[0]!;
    editor.move(part.id, [part.position[0] + 0.25, part.position[1], part.position[2]]);
    this.log.push(`change scene ${ref}`);
  }
  changeMap() {
    if (!this.shown) return;
    const { ref, map } = this.shown;
    const point = `Main.P${(this.changes += 1)}`;
    const session = usePlantEdit.getState();
    if (session.sceneRef === ref) {
      const signals = session.editor!.signals();
      session.mapEditor!.bind(this.pick(signals).name, point);
      this.log.push(`change map ${ref} in the session`);
      return;
    }
    if (ref === SHIPPED_ID || !map) return; // the plant map editor saves only the maps of the project
    this.descend();
    const working = JSON.parse(usePlantMapSave.getState().offers[ref]?.text ?? (session.unsaved[ref]?.map || map));
    this.pick(Object.values<{ point: string }>(working.signals)).point = point;
    offerPlantMap(useIDEStore.getState().directoryHandle!, ref, JSON.stringify(working), this.known().map, () => {
      const path = pathsOf(ref).map;
      if (this.shown?.ref === ref) this.shown.read.set(path, disk.get(path)!);
    });
    this.log.push(`change map ${ref}`);
  }
  done() {
    const { sceneRef } = usePlantEdit.getState();
    if (sceneRef === null) return;
    const texts = usePlantEdit.getState().end();
    if (texts && this.shown) {
      this.edited = { ref: this.shown.ref, text: texts.scene, scene: JSON.parse(texts.scene), map: texts.map || null };
      this.shown = { ...this.shown, ...this.edited };
    }
    this.log.push('Done');
    this.follow();
  }
  /** The version of the shipped scene is a scene of the project from now on, and the plant document goes on with it. */
  follow() {
    const { movedTo } = usePlantEdit.getState();
    if (!movedTo || movedTo === this.moved) return;
    this.moved = movedTo;
    const ref = `file:${movedTo.name}`;
    this.descends.set(ref, this.texts(SHIPPED_ID));
    this.descends.delete(SHIPPED_ID);
    if (this.edited?.ref === SHIPPED_ID) this.edited = null;
    if (this.shown?.ref === SHIPPED_ID) this.choose(ref);
  }

  async save(how: 'save' | 'autosave') {
    const before = new Map(disk);
    const refs = [...this.descends.keys()].filter((ref) => ref !== SHIPPED_ID);
    await (how === 'save' ? saveAllDocuments() : autosaveDocuments());
    this.log.push(how);
    for (const { path } of useExternalConflicts.getState().conflicts)
      if (!this.foreign.has(path)) throw new Error(`${how} asks about ${path}, which only ZPLC wrote\n${this.log.join('\n')}`);
    for (const path of disk.keys())
      if (!before.has(path) && path.endsWith('.scene.json') && !refs.includes(refOf(path))) this.made.add(path);
    if (this.made.size > 1) throw new Error(`one edit made ${[...this.made].join(' and ')}\n${this.log.join('\n')}`);
    this.follow();
    for (const [path, text] of new Set([...before, ...disk])) {
      const now = disk.get(path);
      const old = before.get(path);
      if (now === old || text !== now) continue;
      const own = this.descends.get(refOf(path))?.get(path);
      const ofShipped = this.descends.get(SHIPPED_ID)?.get(path);
      if (old !== undefined && !own?.has(same(old)) && !ofShipped?.has(same(old)))
        throw new Error(`${how} replaced a saved ${path} without a question\n${this.log.join('\n')}`);
      const writer =
        old === undefined ? (refOf(path) in this.descendsNow() ? refOf(path) : SHIPPED_ID) : own?.has(same(old)) ? refOf(path) : SHIPPED_ID;
      this.add(writer, path, now!);
      if (this.shown?.ref === writer && writer !== SHIPPED_ID) this.shown.read.set(path, now!);
      const { sceneRef, unsaved } = usePlantEdit.getState();
      if (!path.endsWith('plant-map.json') || this.edited?.ref !== writer || sceneRef === writer || writer in unsaved) continue;
      this.edited = null; // a map written after Done is read again
      if (this.shown?.ref === writer) this.choose(writer);
    }
  }
  descendsNow = () => Object.fromEntries(this.descends);
  answer() {
    const conflict = useExternalConflicts.getState().conflicts[0];
    if (!conflict) return;
    const choice = this.pick(['mine', 'disk'] as const);
    resolveConflict(conflict.path, choice);
    this.log.push(`answer ${choice} about ${conflict.path}`);
    if (conflict.disk === null) return;
    // Mine: the version may go over that text. Disk: the version of the project takes it; that of a shipped scene is another one.
    if (this.descends.has(refOf(conflict.path))) this.add(refOf(conflict.path), conflict.path, conflict.disk);
    if (choice === 'mine' && this.descends.has(SHIPPED_ID)) this.add(SHIPPED_ID, conflict.path, conflict.disk);
    const { scene, map } = pathsOf(refOf(conflict.path));
    if (choice === 'mine' || !this.made.has(scene)) return;
    this.made.delete(scene); // the edit left those files, and takes another name
    for (const path of [scene, map]) this.descends.get(SHIPPED_ID)?.delete(path);
  }
  /** "Add a plant" of the navigator, under a name that is free or that a scene of the project has. */
  async addPlant() {
    const saved = [...disk.keys()].filter((path) => path.startsWith('scenes/')).map((path) => refOf(path).slice(5));
    const name = this.pick([...saved, `line-${(this.changes += 1)}`]);
    const before = new Map(disk);
    const added = await addPlant(useIDEStore.getState().directoryHandle!, SHIPPED_ID, name, {
      shippedScene: async () => ({ scene: sceneText, map: mapText }),
      open: ({ kind }) => void expect(kind).toBe('file'),
    }).then(
      () => true,
      () => false,
    );
    this.log.push(`add a plant as ${name}: ${added ? 'added' : 'refused'}`);
    for (const [path, text] of before) if (disk.get(path) !== text) throw new Error(`Add a plant replaced ${path}`);
    expect(added).toBe(!saved.includes(name));
    if (added) this.choose(`file:${name}`);
  }
  outside() {
    const path = this.pick([...disk.keys()]);
    this.changes += 1;
    this.foreign.add(path);
    const text = disk.get(path)!;
    disk.set(path, JSON.stringify({ ...JSON.parse(text), outside: this.changes }));
    this.log.push(`another program writes ${path}`);
  }
  async crash() {
    await Bun.sleep(1); // the copies are made a moment after the last change
    const copies = [];
    for (const { path, content, disk: base } of unsavedDocuments())
      copies.push({ path, content, mark: typeof base === 'string' ? await sha256Text(base) : base });
    const before = this.descends;
    forget();
    this.shown = null;
    this.edited = null;
    this.descends = new Map();
    this.made.clear();
    useIDEStore.setState({ directoryHandle: directory() });
    this.log.push(`crash with copies of ${copies.map((copy) => copy.path).join(', ') || 'nothing'}`);
    if (this.next() < 0.3) this.outside();
    for (const { path, content, mark } of copies) {
      const ref = refOf(path);
      const texts = before.get(ref)?.get(path) ?? before.get(SHIPPED_ID)?.get(path) ?? [];
      const sibling = path.includes('plant-map') ? pathsOf(ref).scene : pathsOf(ref).map;
      if (!copies.some((copy) => copy.path === sibling)) this.add(ref, sibling, disk.get(sibling) ?? null);
      expect(await restoreUnsaved(path, content, mark)).toBe(true);
      for (const text of texts) this.add(ref, path, text);
      this.texts(ref); // a version of its own, also when it comes from no file
    }
  }
  async step() {
    const saved = [...disk.keys()].filter((path) => path.endsWith('scene.json')).map(refOf);
    const actions: Array<() => unknown> = [
      () => this.choose(SHIPPED_ID),
      () => this.choose(this.pick(saved)),
      () => this.choose(this.pick(saved)),
      () => this.changeScene(),
      () => this.changeScene(),
      () => this.changeMap(),
      () => this.changeMap(),
      () => this.save('save'),
      () => this.save('autosave'),
      () => this.done(),
      () => this.answer(),
      () => this.answer(),
      () => this.addPlant(),
      () => (this.next() < 0.4 ? this.outside() : undefined),
      () => (this.next() < 0.5 ? this.crash() : undefined),
    ];
    await this.pick(actions)();
  }
}

describe('no text that a person saved disappears without a question', () => {
  it('in any order of edits, saves, choices, questions and crashes', async () => {
    let replaced = 0;
    for (let seed = 1; seed <= 600; seed += 1) {
      const person = new Person(random(seed));
      try {
        for (let step = 0; step < 40; step += 1) await person.step();
      } catch (error) {
        throw new Error(`seed ${seed}: ${error instanceof Error ? error.message : String(error)}\n${person.log.join('\n')}`);
      }
      replaced += person.log.filter((line) => line.startsWith('answer')).length;
    }
    expect(replaced).toBeGreaterThan(100); // the sequences do reach the questions
  });

  it('a shipped scene edited again after its saved copy got other bindings (the sequence of the review)', async () => {
    for (const save of ['save', 'autosave'] as const) {
      const person = new Person(random(7));
      person.choose(SHIPPED_ID);
      person.changeScene();
      await person.save('save');
      person.done();
      person.choose('file:Belt to sensor');
      person.changeMap();
      await person.save('save');
      const saved = [disk.get('scenes/Belt to sensor.scene.json'), disk.get('scenes/Belt to sensor.plant-map.json')];
      person.choose(SHIPPED_ID);
      person.changeScene();
      await person.save(save);
      expect([disk.get('scenes/Belt to sensor.scene.json'), disk.get('scenes/Belt to sensor.plant-map.json')]).toEqual(saved);
      expect(disk.has('scenes/Belt to sensor 2.scene.json')).toBe(true);
      expect(disk.has('scenes/Belt to sensor 2.plant-map.json')).toBe(true);
    }
  });
});
