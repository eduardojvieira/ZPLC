import { describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { plan } from './capture';
import { parseScreens } from './manifest';
import { ROUTES as BASE, SESSION, stateReason as baseReason } from './routes';
import { duplicatePictures, LEARN_PLANT_ROUTES, ROUTES, SAME_PICTURE, stateReason } from './statesLearnPlant';

const surfaces = parseScreens(
  readFileSync(join(import.meta.dir, '..', '..', '..', '..', 'specs', '014-zplc-2-1-release-quality', 'screens.md'), 'utf8'),
);
const { reached } = plan(surfaces);
const routed = (surface: string, state: string) => reached.filter((entry) => entry.surface.id === surface && entry.state === state);
const one = (surface: string, state: string) => {
  const entries = routed(surface, state);
  expect([surface, state, entries.length]).toEqual([surface, state, 1]);
  return entries[0]!;
};

describe('XR-02 the states of the learn-plant share are planned, each with its way in and its marker', () => {
  it.each([
    ['secondary.guide', 'checking', 'lesson'],
    ['secondary.guide', 'failed', 'lesson'],
    ['secondary.guide', 'passed', 'lesson'],
    ['learn.reading', 'quiz answered', 'main'],
    ['learn.reading', 'try-it running', 'main'],
    ['editor.plant', 'running', 'main'],
    ['editor.plant', 'schematic', 'main'],
    ['activity.plant', 'normal', 'main'],
    ['activity.plant', 'running', 'main'],
    ['plant.editor', 'parts', 'main'],
    ['plant.editor', 'a part selected', 'main'],
    ['plant.editor', 'unbound signals', 'main'],
    ['plant.faceplate', 'live', 'lesson'],
    ['plant.faceplate', 'an input set', 'lesson'],
    ['learn.boardTrack', 'no board', 'main'],
    ['learn.boardTrack', 'a board', 'main'],
  ])('%s "%s" in the %s launch', (surface, state, launch) => {
    const entry = one(surface, state);
    expect(String(entry.launch ?? 'main')).toBe(launch);
    expect(entry.marker).toBeDefined();
    expect(surfaces.find((s) => s.id === surface)!.states).toContain(state);
  });

  it('keeps one plan per state where it replaces a route of routes.ts (XR-03), and every other route of routes.ts', () => {
    for (const route of BASE)
      if (!LEARN_PLANT_ROUTES.some((mine) => mine.surface === route.surface && mine.state === route.state)) expect(ROUTES).toContain(route);
    expect(ROUTES.filter((route) => route.surface === 'plant.faceplate').map((route) => route.state)).toEqual(['live', 'an input set']);
  });

  it('shows what each XR-03 state names: the board track in the window, the faceplate with an input, the parts catalogue', () => {
    for (const state of ['no board', 'a board']) {
      const entry = one('learn.boardTrack', state);
      expect(entry.script).toContain('scrollTop');
      expect(entry.marker).toContain('[data-learn-hardware]');
      // journey 62: a choice touches no board, Web Serial is never used
      expect(entry.marker).toContain('__serialUses === 0');
    }
    expect(one('plant.faceplate', 'live').marker).toContain('[data-faceplate] tr[data-input]');
    expect(one('plant.faceplate', 'live').marker).toContain('[data-faceplate] tr[data-output]');
    expect(one('plant.editor', 'parts').script).toContain('view.showPlant');
    expect(one('plant.editor', 'parts').marker).toContain('[data-part]');
  });

  it('runs a program only in the native simulator and stops the one it started outside a launch of its own', () => {
    for (const surface of ['editor.plant', 'activity.plant']) {
      expect(one(surface, 'running').lesson).toEqual({ id: 'plant-belt-to-sensor', stage: 'exercise' });
      expect(one(surface, 'running').script).toContain("run('build.compile')");
      expect(one(surface, 'running').after).toContain("run('debug.stop')");
    }
    for (const state of ['live', 'an input set']) expect(one('plant.faceplate', state).script).toContain(SESSION);
    expect(one('editor.plant', 'schematic').noGl).toBe(true);
    expect(one('activity.plant', 'running').gl).toBe(true);
  });

  it('pictures the Guide while it checks, the page held by the harness once the checking stage is on top', () => {
    const checking = one('secondary.guide', 'checking');
    expect(checking.lesson).toEqual({ id: 'motor-plant-feedback', stage: 'exercise' });
    expect(checking.hold).toBe(true);
    expect(checking.script).toContain('[data-learn-check][aria-disabled=');
    expect(checking.script).toContain('debugger;');
    expect(checking.script).toContain('Loading editor…');
    for (const route of LEARN_PLANT_ROUTES) if (route.script) expect(() => new Function(`return ${route.script}`)).not.toThrow();
    expect(checking.marker).toContain('[data-learn-check][aria-disabled=');
    expect(checking.marker).toContain('elementFromPoint');
    expect(stateReason('learn.boardTrack', 'wiring')).toBe(baseReason('learn.boardTrack', 'wiring'));
  });
});

describe('XR-03 two captures of different names are never the same picture', () => {
  const folder = () => mkdtempSync(join(tmpdir(), 'uxv-same-'));
  const write = (dir: string, files: Record<string, string>) => {
    for (const [name, body] of Object.entries(files)) writeFileSync(join(dir, `${name}.png`), body);
    return dir;
  };

  it('fails on two names with the same bytes in one condition', () => {
    const dir = write(folder(), {
      'plant.faceplate--live--1440x900-light-en': 'A',
      'shell.commandBar--paused--1440x900-light-en': 'A',
      'shell.commandBar--running--1440x900-light-en': 'B',
    });
    const found = duplicatePictures(dir);
    expect(found.map((entry) => entry.surface)).toEqual(['plant.faceplate']);
    expect(found[0]!.reason).toContain('shell.commandBar--paused');
    expect(found[0]!.reason).toContain('1440x900-light-en');
  });

  it('passes a group listed with its reason, the same picture in two conditions, and the parts of one page', () => {
    const dir = write(folder(), {
      'learn.reading--normal--1440x900-light-en': 'A',
      'learn.readingFrame--normal--1440x900-light-en': 'A',
      'learn.reading--normal--1440x900-light-en--part-2': 'P',
      'learn.readingFrame--normal--1440x900-light-en--part-2': 'P',
      'editor.st--normal--1440x900-light-en': 'C',
      'editor.st--normal--1024x768-light-en': 'C',
    });
    expect(duplicatePictures(dir)).toEqual([]);
    for (const group of SAME_PICTURE) expect(group.reason.length).toBeGreaterThan(20);
  });

  const page = (name: string, parts: string[]) =>
    Object.fromEntries(parts.map((body, at) => [`${name}--1440x900-light-en${at === 0 ? '' : `--part-${at + 1}`}`, body]));

  it('compares whole pages: two lessons that share most of their reading are two pages', () => {
    const dir = write(folder(), {
      ...page('lesson.change-scene.reading', ['A', 'the Structured Text program', 'C']),
      ...page('lesson.change-scene-ladder.reading', ['A', 'the Ladder program', 'C']),
    });
    expect(duplicatePictures(dir)).toEqual([]);
  });

  it('fails on two whole pages with the same parts, and on a state that shows a part of its page because it was never reached', () => {
    const twice = write(folder(), {
      ...page('lesson.one.reading', ['A', 'B', 'C']),
      ...page('lesson.two.reading', ['A', 'B', 'C']),
    });
    expect(duplicatePictures(twice).map((entry) => entry.reason)).toEqual([
      '1440x900-light-en: the picture of lesson.one.reading is the same as lesson.two.reading (XR-03: one name, one state on screen)',
    ]);
    // a state of a page has one picture, and the page has all of its parts
    const running = (body: string) =>
      duplicatePictures(
        write(folder(), { ...page('learn.reading--normal', ['A', 'B', 'C']), ...page('learn.reading--try-it-running', [body]) }),
      ).map((entry) => entry.surface);
    expect(running('A')).toEqual(['learn.reading']);
    expect(running('C')).toEqual(['learn.reading']);
    expect(running('the try-it running')).toEqual([]);
  });
});
