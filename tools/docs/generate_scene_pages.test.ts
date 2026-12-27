import { describe, expect, it } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { SCENE_INDEX } from '../../packages/zplc-ide/src/generated/sceneIndex';
import { checkCut } from '../ci/release/check-cut';
import { MANIFEST, sceneFile } from './capture-screenshots';
import { outputsFor, pagesFor, readScenes } from './generate_scene_pages';
import { LANGS, staleOutputs } from './reference-lib';

const { scenes, problems } = readScenes();
const page = (id: string) => pagesFor(scenes).find((entry) => entry.path === `plant/scenes/${id}.md`)!;
const tableShape = (text: string) =>
  text
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) => line.split(' | ').length);
const headings = (text: string) => [...text.matchAll(/^(#{2,6}) /gm)].map((m) => m[1]!.length);

describe('CRS-011 the pages of the shipped scenes are generated from the scene directories', () => {
  it('CRS-011 every scene has a page in English and in Spanish with the same table structure', () => {
    expect(problems).toEqual([]);
    expect(scenes.map((scene) => scene.id)).toEqual(SCENE_INDEX.map((entry) => entry.id));
    for (const { id } of SCENE_INDEX) {
      const en = page(id).body('en');
      const es = page(id).body('es');
      expect(tableShape(es)).toEqual(tableShape(en));
      expect(headings(es)).toEqual(headings(en));
    }
    expect(outputsFor(scenes)).toHaveLength((SCENE_INDEX.length + 1) * LANGS.length);
  });

  it('CRS-011 the page of a scene lists its signals from the plant map', () => {
    const body = page('belt-to-sensor').body('en');
    expect(body).toContain('| `StartButton.pressed` | sensor | BOOL | `BeltToSensor.Start` |');
    expect(body).toContain('| `Belt1.run` | command | BOOL | `BeltToSensor.Run` |');
    expect(body).toContain('(`shortestPulseMs`): 800 ms');
    expect(body).toContain('| Belt conveyor | 1 |');
    const es = page('belt-to-sensor').body('es');
    expect(es).toContain('| Cinta transportadora | 1 |');
    expect(es).toContain('| `Belt1.run` | orden | BOOL | `BeltToSensor.Run` |');
  });

  it('CRS-011 the page names the lessons of the scene and the check lists what the scenario asserts', () => {
    const body = page('belt-to-sensor').body('en');
    expect(body).toContain('(../../learn/lessons/plant-belt-to-sensor.md)');
    expect(body).toContain('| at 100 ms | `BeltToSensor.Run = false` |');
    expect(body).toContain('| from 0 ms, within 8000 ms | `fact:count:EyeFar = true` |');
  });

  it('CRS-011 the page says what the scenario must never see, in each language', () => {
    expect(page('merge-lines').body('en')).toContain('| never, all of them together | `fact:count:EyeB = 2`, ');
    expect(page('merge-lines').body('es')).toContain('| nunca, todas a la vez | `fact:count:EyeB = 2`, ');
    for (const { path, body } of pagesFor(scenes))
      for (const lang of LANGS) expect([path, lang, /^\| undefined \|/m.test(body(lang))]).toEqual([path, lang, false]);
  });

  it('CRS-011 --check fails when a scene changes and its page does not', () => {
    const dir = mkdtempSync(join(tmpdir(), 'scene-pages-'));
    try {
      cpSync(new URL('../../packages/zplc-ide/plant-scenes/belt-to-sensor', import.meta.url).pathname, join(dir, 'belt-to-sensor'), {
        recursive: true,
      });
      const changed = readScenes(dir, ['belt-to-sensor']);
      writeFileSync(
        join(dir, 'belt-to-sensor', 'text.json'),
        JSON.stringify({
          en: { name: 'Belt', goal: 'Another goal.', teaches: 'x' },
          es: { name: 'Cinta', goal: 'Otra meta.', teaches: 'x' },
        }),
      );
      const edited = readScenes(dir, ['belt-to-sensor']);
      const stale = staleOutputs(outputsFor(edited.scenes));
      expect(changed.problems).toEqual([]);
      expect(stale.length).toBeGreaterThan(0);
      expect(stale.some((message) => message.includes('belt-to-sensor.md'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('CRS-011 a scene without text.json is a located problem of the scene index', () => {
    const dir = mkdtempSync(join(tmpdir(), 'scene-pages-'));
    try {
      const found = readScenes(dir, []);
      expect(found.problems).toEqual([]);
      cpSync(new URL('../../packages/zplc-ide/plant-scenes/belt-to-sensor', import.meta.url).pathname, join(dir, 'belt-to-sensor'), {
        recursive: true,
      });
      rmSync(join(dir, 'belt-to-sensor', 'text.json'));
      expect(readScenes(dir, ['belt-to-sensor']).problems).toEqual(['plant-scenes/belt-to-sensor: missing text.json']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('CRS-013 a scene page states no frame rate, latency or board', () => {
    for (const out of outputsFor(scenes)) {
      expect(out.content).not.toMatch(/\b\d+(\.\d+)?\s*(fps|frames per second|cuadros por segundo)\b/i);
      expect(out.content).not.toMatch(/latenc(y|ia)\s*(of|de)\s*\d/i);
      expect(out.content).not.toMatch(/\b(stm32|esp32|nrf\d+|rp2040|frdm|nucleo)\b/i);
    }
  });

  it('SR-07 a scene page shows the sidebar it is not an item of, and is hidden from nobody', () => {
    for (const { file, content } of outputsFor(scenes)) {
      expect({ file, outside: content.includes('\ndisplayed_sidebar: docsSidebar\n') }).toEqual({
        file,
        outside: file.includes('/scenes/'),
      });
      expect(content).not.toContain('unlisted');
    }
  });

  it('CRS-011 the committed pages are in step with the scene files', () => {
    expect(staleOutputs(outputsFor(scenes))).toEqual([]);
  });
});

// SR-18 (spec 014, site-redesign.md): a scene page opens with one picture of its scene, the same file in both languages. The
// generator writes the marker of a capture still to be taken, or the picture once the manifest lists it, so the docs commit D of the
// cut runs the generator and edits neither it nor a page by hand.
describe('SR-18 every scene page opens with the picture of its scene', () => {
  const all = new Set(scenes.map(({ id }) => sceneFile(id)));
  const opening = (id: string, lang: 'en' | 'es', captured: Set<string>) =>
    pagesFor(scenes, captured)
      .find((entry) => entry.path === `plant/scenes/${id}.md`)!
      .body(lang)
      .split('\n\n')[0];

  it('opens with a marker while its capture is pending, and with the picture once the manifest lists it', () => {
    for (const { id } of scenes) {
      for (const lang of LANGS) {
        expect(opening(id, lang, new Set())).toBe(`{/* capture-pending: plant/scenes/${id}.png (SR-18) */}`);
        expect(opening(id, lang, all)).toEqual(expect.stringMatching(new RegExp(`^!\\[[^\\]]+\\]\\(/img/plant/scenes/${id}\\.png\\)$`)));
      }
    }
    // one scene taken changes its two pages and no other
    const one = outputsFor(scenes, new Set([sceneFile('belt-to-sensor')])).map((output) => output.content);
    const none = outputsFor(scenes, new Set()).map((output) => output.content);
    expect(one.filter((content, index) => content !== none[index])).toHaveLength(LANGS.length);
  });

  it('names the scene in the text of the picture, in the language of the page', () => {
    expect(opening('belt-to-sensor', 'en', all)).toContain('Belt to sensor');
    expect(opening('belt-to-sensor', 'es', all)).toContain('Cinta hasta un sensor');
  });

  it('swaps every marker for its picture in a way the guard of the cut accepts (check-cut.ts)', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'scene-cut-'));
    try {
      const git = (...args: string[]) =>
        execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd })
          .toString()
          .trim();
      const write = (file: string, content: string | Uint8Array) => {
        mkdirSync(dirname(join(cwd, file)), { recursive: true });
        writeFileSync(join(cwd, file), content);
      };
      const commit = (captured: Set<string>) => {
        for (const { file, content } of outputsFor(scenes, captured)) write(file, content);
        git('add', '-A');
        git('commit', '-q', '-m', 'c');
        return git('rev-parse', 'HEAD');
      };
      git('init', '-q');
      write('package.json', '{ "version": "2.1.0" }\n');
      const candidate = commit(new Set());
      for (const file of all) write(`docs/static/img/${file}`, new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const images = [...all].map((file) => ({ file, commit: candidate }));
      write(MANIFEST, JSON.stringify({ schemaVersion: 1, commit: candidate, productVersion: '2.1.0', images }));
      expect(checkCut(cwd, candidate, commit(all)).problems).toEqual([]);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
